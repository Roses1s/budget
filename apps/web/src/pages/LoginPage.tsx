import { Lock } from 'lucide-react';
import { useState } from 'react';
import { useLoginMutation } from '../hooks/useAuth';
import { triggerHaptic } from '../lib/haptics';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const loginMut = useLoginMutation();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    triggerHaptic(10);
    loginMut.mutate({ email: email.trim(), password });
  };

  return (
    <div className="safe-pt safe-pb safe-px flex h-[100dvh] w-full items-center justify-center bg-bg px-4 text-text">
      <div className="w-full max-w-[380px]">
        <div className="mb-6 flex flex-col items-center text-center">
          <img
            src="/icons/icon-192.png"
            alt="Таня и Ваня"
            width={64}
            height={64}
            className="h-16 w-16 rounded-2xl shadow-sm"
          />
          <h1 className="mt-4 text-xl font-semibold tracking-tight text-text">Таня и Ваня</h1>
          <p className="mt-1 text-sm text-text-muted">Приватный бюджет и мини-игры</p>
        </div>

        <form
          onSubmit={handleSubmit}
          method="post"
          className="space-y-4 rounded-card border border-border bg-surface p-5"
        >
          <div>
            <label htmlFor="login-email" className="block text-xs font-medium text-text-secondary">
              Email
            </label>
            <input
              id="login-email"
              name="username"
              type="email"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@tanyavanya.ru"
              className="mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-text outline-none focus:border-accent"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-medium text-text-secondary"
            >
              Пароль
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Введите пароль"
              className="mt-1.5 w-full rounded-xl border border-border bg-bg px-3.5 py-2.5 text-text outline-none focus:border-accent"
            />
          </div>

          {loginMut.isError ? (
            <div
              role="alert"
              className="rounded-xl bg-expense-soft p-3 text-xs font-medium text-expense"
            >
              {loginMut.error instanceof Error ? loginMut.error.message : 'Ошибка входа'}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={loginMut.isPending || !email.trim() || !password}
            className="no-select flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[15px] font-medium text-accent-fg active:opacity-90 disabled:opacity-45"
          >
            <Lock className="h-4 w-4" />
            {loginMut.isPending ? 'Вход...' : 'Войти'}
          </button>
        </form>
      </div>
    </div>
  );
}
