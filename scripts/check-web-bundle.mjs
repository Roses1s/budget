import fs from 'node:fs';
import path from 'node:path';

const assetDir = path.resolve('apps/web/dist/assets');
const zodRuntimeMarkers = [/\bZod(?:Error|Object|Type)\b/, /\binvalid_type\b/, /Unrecognized key:/];

if (!fs.existsSync(assetDir)) {
  console.error('[web-bundle-check] Missing apps/web/dist/assets; build the web app first.');
  process.exit(1);
}

function collectJavaScriptFiles(directory) {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...collectJavaScriptFiles(filePath));
    else if (entry.isFile() && filePath.endsWith('.js')) files.push(filePath);
  }
  return files;
}

const jsFiles = collectJavaScriptFiles(assetDir);
if (jsFiles.length === 0) {
  console.error('[web-bundle-check] No JavaScript assets found in apps/web/dist/assets.');
  process.exit(1);
}

const zodMatches = [];
for (const filePath of jsFiles) {
  const contents = fs.readFileSync(filePath, 'utf8');
  for (const marker of zodRuntimeMarkers) {
    if (marker.test(contents)) {
      zodMatches.push(path.relative(process.cwd(), filePath));
      break;
    }
  }
}

if (zodMatches.length > 0) {
  console.error('[web-bundle-check] Zod runtime markers found in web assets:');
  for (const filePath of zodMatches) console.error(`  ${filePath}`);
  process.exit(1);
}

console.log(
  `[web-bundle-check] OK — ${jsFiles.length} JavaScript assets contain no Zod runtime markers.`,
);
