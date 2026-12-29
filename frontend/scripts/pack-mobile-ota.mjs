#!/usr/bin/env node
/**
 * Đóng gói thư mục `dist/` thành gói OTA tự host cho Mobile App Capacitor:
 * - dist/mobile-ota/bundle-<shortSha>.zip
 * - dist/mobile-ota/latest.json
 *
 * Chạy tự động trong `frontend/Dockerfile` ngay sau `npm run build` để mỗi lần push
 * lên web là Mobile App nhận bản mới đồng bộ, $0 chi phí hạ tầng.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, '..');
const distDir = path.join(frontendDir, 'dist');
const otaDir = path.join(distDir, 'mobile-ota');

const rawSha = String(process.argv[2] || process.env.BUILD_SHA || 'dev').trim();
const shortSha = rawSha.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'dev';
const pkg = JSON.parse(fs.readFileSync(path.join(frontendDir, 'package.json'), 'utf8'));
const version = `${pkg.version || '1.0.0'}-${shortSha}`;
const appOrigin = String(process.env.VITE_APP_ORIGIN || 'https://app.founderai.biz').replace(/\/+$/, '');
const zipFileName = `bundle-${shortSha}.zip`;
const zipPath = path.join(otaDir, zipFileName);

if (!fs.existsSync(distDir)) {
  console.error('[pack-mobile-ota] dist/ không tồn tại — hãy chạy npm run build trước.');
  process.exit(1);
}

fs.rmSync(otaDir, { recursive: true, force: true });
fs.mkdirSync(otaDir, { recursive: true });

// Nén toàn bộ nội dung dist/ (trừ chính thư mục mobile-ota/)
if (process.platform === 'win32') {
  const entries = fs.readdirSync(distDir)
    .filter((name) => name !== 'mobile-ota')
    .map((name) => path.join(distDir, name));
  const psPaths = entries.map((p) => `'${p.replace(/'/g, "''")}'`).join(', ');
  execFileSync('powershell.exe', [
    '-NoProfile',
    '-Command',
    `Compress-Archive -Path ${psPaths} -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force`,
  ], { stdio: 'inherit' });
} else {
  execFileSync('zip', ['-r', '-q', zipPath, '.', '-x', 'mobile-ota/*'], {
    cwd: distDir,
    stdio: 'inherit',
  });
}

const zipBuffer = fs.readFileSync(zipPath);
const checksum = crypto.createHash('sha256').update(zipBuffer).digest('hex');

const manifest = {
  version,
  sha: rawSha,
  url: `${appOrigin}/mobile-ota/${zipFileName}`,
  checksum,
  size: zipBuffer.length,
  builtAt: new Date().toISOString(),
};

fs.writeFileSync(path.join(otaDir, 'latest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(`[pack-mobile-ota] Đã tạo ${zipFileName} (${(zipBuffer.length / 1024 / 1024).toFixed(2)} MB) + latest.json (version=${version})`);
