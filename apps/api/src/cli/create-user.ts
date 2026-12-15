import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { openDatabase } from '../db/index.js';
import { runMigrations } from '../db/migrate.js';
import { loadEnv } from '../env.js';
import {
  createUserAccount,
  getUsersCount,
  MAX_USERS,
  UserLimitReachedError,
} from '../services/users.js';

function parseArgs(argv: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg?.startsWith('--')) {
      const key = arg.slice(2);
      const val = argv[i + 1];
      if (val !== undefined && !val.startsWith('--')) {
        result[key] = val;
        i++;
      }
    }
  }
  return result;
}

async function promptSecret(promptText: string): Promise<string> {
  if (!input.isTTY) {
    const rl = readline.createInterface({ input, output });
    try {
      return (await rl.question(promptText)).trim();
    } finally {
      rl.close();
    }
  }

  return new Promise((resolve, reject) => {
    output.write(promptText);
    const chars: string[] = [];
    input.setRawMode(true);
    input.resume();
    input.setEncoding('utf8');

    const cleanup = () => {
      input.setRawMode(false);
      input.pause();
      input.removeListener('data', onData);
    };

    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          output.write('\n');
          cleanup();
          resolve(chars.join(''));
          return;
        }
        if (ch === '\u0003') {
          output.write('\n');
          cleanup();
          reject(new Error('Отменено пользователем'));
          return;
        }
        if (ch === '\u007f' || ch === '\b') {
          if (chars.length > 0) {
            chars.pop();
          }
          continue;
        }
        chars.push(ch);
      }
    };

    input.on('data', onData);
  });
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const env = loadEnv();
  const ctx = openDatabase(env.DATABASE_PATH);

  try {
    runMigrations(ctx.db);

    const existing = getUsersCount(ctx.db);
    if (existing >= MAX_USERS) {
      throw new UserLimitReachedError();
    }

    console.log(
      `\nСоздание пользователя (${existing + 1} из ${MAX_USERS}) в БД: ${env.DATABASE_PATH}\n`,
    );

    let email = args['email'];
    let name = args['name'];
    let password = args['password'];
    let avatarColor = args['color'];

    if (!email || !name || !password) {
      const rl = readline.createInterface({ input, output });
      try {
        if (!email) email = (await rl.question('Email: ')).trim();
        if (!name) name = (await rl.question('Имя (например, Ваня или Таня): ')).trim();
        if (!avatarColor) {
          const defaultColor = existing === 0 ? '#2563eb' : '#db2777';
          const entered = (await rl.question(`Цвет аватара [${defaultColor}]: `)).trim();
          avatarColor = entered || defaultColor;
        }
      } finally {
        rl.close();
      }

      if (!password) {
        const first = await promptSecret('Пароль (мин. 8 символов): ');
        const confirm = await promptSecret('Повторите пароль: ');
        if (first !== confirm) {
          throw new Error('Пароли не совпадают.');
        }
        password = first;
      }
    }

    const user = await createUserAccount(ctx.db, {
      email,
      name,
      password,
      avatarColor,
    });

    console.log(`\nПользователь создан:`);
    console.log(`  ID:    ${user.id}`);
    console.log(`  Email: ${user.email}`);
    console.log(`  Имя:   ${user.name}`);
    console.log(`  Цвет:  ${user.avatarColor}`);
    console.log(`  Всего пользователей в БД: ${existing + 1}/${MAX_USERS}\n`);
  } finally {
    ctx.close();
  }
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`\n[user:create][ERROR] ${message}\n`);
  process.exit(1);
});
