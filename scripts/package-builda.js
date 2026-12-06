import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = process.cwd();
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const OUTPUT_ZIP = path.join(ROOT_DIR, 'builda-web.zip');

console.log('[1/4] Building production web app...');
execSync('npm run build', { stdio: 'inherit', cwd: ROOT_DIR });

console.log('[2/4] Packaging H5 bundle for Builda...');
if (fs.existsSync(OUTPUT_ZIP)) {
  fs.unlinkSync(OUTPUT_ZIP);
}

execSync('python3 scripts/zip-dist.py dist builda-web.zip', {
  stdio: 'inherit',
  cwd: ROOT_DIR,
});

console.log('[3/4] Running Builda bundle-check...');
try {
  const buildaBin = path.join(ROOT_DIR, '.builda-agent', 'builda');
  if (process.platform !== 'win32' && fs.existsSync(buildaBin)) {
    fs.chmodSync(buildaBin, 0o755);
  }
  execSync('./.builda-agent/builda bundle-check builda-web.zip', {
    stdio: 'inherit',
    cwd: ROOT_DIR,
  });
  console.log('[4/4] Builda bundle-check PASSED! Bundle is ready for publishing.');
  console.log('To publish draft: ./.builda-agent/builda publish builda-web.zip');
} catch (err) {
  console.error('Builda bundle-check failed:', err.message);
  process.exit(1);
}
