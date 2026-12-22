import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sdkRoot = path.resolve(__dirname, '..');
const webPublicDir = path.resolve(sdkRoot, '../web/public');
const distDir = path.resolve(sdkRoot, 'dist');

fs.mkdirSync(distDir, { recursive: true });
fs.mkdirSync(webPublicDir, { recursive: true });

// Bundle A: Single-file headless SDK (window.VoiceCall)
await build({
  entryPoints: [path.resolve(sdkRoot, 'src/index.ts')],
  bundle: true,
  minify: true,
  sourcemap: true,
  format: 'iife',
  globalName: 'VoiceCall',
  platform: 'browser',
  target: ['es2020'],
  outfile: path.resolve(distDir, 'voicecall-sdk.js'),
  alias: {
    '@voicecall/protocol': path.resolve(sdkRoot, '../protocol/src/index.ts'),
  },
});

// Bundle B: 1-line floating Shadow DOM widget (window.VoiceCallEmbed)
await build({
  entryPoints: [path.resolve(sdkRoot, 'src/embed.ts')],
  bundle: true,
  minify: true,
  sourcemap: true,
  format: 'iife',
  globalName: 'VoiceCallEmbed',
  platform: 'browser',
  target: ['es2020'],
  outfile: path.resolve(distDir, 'voicecall-embed.js'),
  alias: {
    '@voicecall/protocol': path.resolve(sdkRoot, '../protocol/src/index.ts'),
  },
});

// Copy both distributables to packages/web/public so Vite & Vercel serve them directly
for (const file of ['voicecall-sdk.js', 'voicecall-sdk.js.map', 'voicecall-embed.js', 'voicecall-embed.js.map']) {
  const src = path.resolve(distDir, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.resolve(webPublicDir, file));
  }
}

console.log('[SDK Bundle] Built voicecall-sdk.js & voicecall-embed.js');
console.log(`[SDK Bundle] Copied to ${webPublicDir}`);
