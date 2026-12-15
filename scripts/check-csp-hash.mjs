import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const indexPath = path.resolve('apps/web/dist/index.html');
const caddyPath = path.resolve('infra/Caddyfile');

const html = fs.readFileSync(indexPath, 'utf8');
const caddy = fs.readFileSync(caddyPath, 'utf8');

const inlineScripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];

if (inlineScripts.length !== 1) {
  console.error(
    `[csp-check] Expected exactly 1 inline <script> in apps/web/dist/index.html, found ${inlineScripts.length}`,
  );
  process.exit(1);
}

const scriptContent = inlineScripts[0][1];
const hash = `sha256-${crypto.createHash('sha256').update(scriptContent, 'utf8').digest('base64')}`;

if (!caddy.includes(`'${hash}'`)) {
  console.error(`[csp-check] CSP hash mismatch!`);
  console.error(`  dist/index.html inline script hash: ${hash}`);
  console.error(`  infra/Caddyfile does not contain '${hash}'`);
  process.exit(1);
}

console.log(`[csp-check] OK — inline theme script matches Caddyfile CSP (${hash})`);
