#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');

// Read the current version from package.json
const rootPkgPath = path.join(rootDir, 'package.json');
const rootPkg = JSON.parse(fs.readFileSync(rootPkgPath, 'utf-8'));
const currentVersion = rootPkg.version || '0.1.0';

const arg = process.argv[2] || 'patch';

let newVersion;
const semverRegex = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

if (semverRegex.test(arg)) {
  newVersion = arg;
} else {
  const [major = 0, minor = 1, patch = 0] = currentVersion
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  if (arg === 'major') {
    newVersion = `${major + 1}.0.0`;
  } else if (arg === 'minor') {
    newVersion = `${major}.${minor + 1}.0`;
  } else {
    // Default: patch
    newVersion = `${major}.${minor}.${patch + 1}`;
  }
}

// Update the JSON files
const jsonFiles = [
  'package.json',
  'packages/shared/package.json',
  'apps/web/package.json',
  'apps/api/package.json',
  'apps/web/src-tauri/tauri.conf.json',
];

for (const relPath of jsonFiles) {
  const fullPath = path.join(rootDir, relPath);
  if (fs.existsSync(fullPath)) {
    try {
      const data = JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
      data.version = newVersion;
      fs.writeFileSync(fullPath, JSON.stringify(data, null, 2) + '\n', 'utf-8');
      process.stderr.write(`[BUMP] Modifié : ${relPath} -> ${newVersion}\n`);
    } catch (err) {
      process.stderr.write(`[BUMP] Erreur sur ${relPath} : ${err.message}\n`);
    }
  }
}

// Update Cargo.toml
const cargoPath = path.join(rootDir, 'apps/web/src-tauri/Cargo.toml');
if (fs.existsSync(cargoPath)) {
  try {
    let content = fs.readFileSync(cargoPath, 'utf-8');
    content = content.replace(/^version = "[^"]+"/m, `version = "${newVersion}"`);
    fs.writeFileSync(cargoPath, content, 'utf-8');
    process.stderr.write(`[BUMP] Modifié : apps/web/src-tauri/Cargo.toml -> ${newVersion}\n`);
  } catch (err) {
    process.stderr.write(`[BUMP] Erreur Cargo.toml : ${err.message}\n`);
  }
}

// Update the app's own entry in Cargo.lock (otherwise every local Tauri build rewrites it)
const cargoLockPath = path.join(rootDir, 'apps/web/src-tauri/Cargo.lock');
if (fs.existsSync(cargoLockPath) && fs.existsSync(cargoPath)) {
  try {
    const crateName = fs.readFileSync(cargoPath, 'utf-8').match(/^name = "([^"]+)"/m)[1];
    const content = fs
      .readFileSync(cargoLockPath, 'utf-8')
      .replace(
        new RegExp(`(\\[\\[package\\]\\]\\nname = "${crateName}"\\nversion = )"[^"]+"`),
        `$1"${newVersion}"`,
      );
    fs.writeFileSync(cargoLockPath, content, 'utf-8');
    process.stderr.write(`[BUMP] Modifié : apps/web/src-tauri/Cargo.lock -> ${newVersion}\n`);
  } catch (err) {
    process.stderr.write(`[BUMP] Erreur Cargo.lock : ${err.message}\n`);
  }
}

// Update UpdateContext.tsx
const updateContextPath = path.join(rootDir, 'apps/web/src/context/UpdateContext.tsx');
if (fs.existsSync(updateContextPath)) {
  try {
    let content = fs.readFileSync(updateContextPath, 'utf-8');
    content = content.replace(
      /export const CURRENT_APP_VERSION = '[^']+';/,
      `export const CURRENT_APP_VERSION = '${newVersion}';`,
    );
    fs.writeFileSync(updateContextPath, content, 'utf-8');
    process.stderr.write(`[BUMP] Modifié : UpdateContext.tsx -> ${newVersion}\n`);
  } catch (err) {
    process.stderr.write(`[BUMP] Erreur UpdateContext.tsx : ${err.message}\n`);
  }
}

// Print the bare version on stdout (captured by bash)
process.stdout.write(newVersion);
