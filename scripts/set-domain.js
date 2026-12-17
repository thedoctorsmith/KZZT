#!/usr/bin/env node
/**
 * Sets the domain the desktop app opens (and checks for updates on), before `pnpm desktop:build`.
 *
 * Usage: node scripts/set-domain.js chat.your-domain.tld
 *
 * The server itself reads its domain from PUBLIC_DOMAIN in .env: this script only touches the
 * files compiled into the desktop app.
 */
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const newDomain = (process.argv[2] || '').trim().toLowerCase();

if (!/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(newDomain)) {
  console.error('Usage : node scripts/set-domain.js nouveau.domaine.tld');
  process.exit(1);
}

const tauriConfPath = path.join(rootDir, 'apps/web/src-tauri/tauri.conf.json');
const currentDomain = new URL(
  JSON.parse(fs.readFileSync(tauriConfPath, 'utf-8')).app.windows[0].url,
).hostname;

if (currentDomain === newDomain) {
  console.log(`Le domaine est déjà ${newDomain}.`);
  process.exit(0);
}

const files = [
  'apps/web/src-tauri/tauri.conf.json',
  'apps/web/src-tauri/capabilities/default.json',
  'apps/web/src-tauri/src/lib.rs',
  'package.json',
];

let total = 0;
for (const rel of files) {
  const filePath = path.join(rootDir, rel);
  const content = fs.readFileSync(filePath, 'utf-8');
  const count = content.split(currentDomain).length - 1;
  if (count === 0) continue;
  fs.writeFileSync(filePath, content.split(currentDomain).join(newDomain));
  total += count;
  console.log(`  ✔ ${rel} (${count})`);
}

console.log(`\n${total} remplacement(s) : ${currentDomain} → ${newDomain}`);
console.log('Next: pnpm desktop:build');
