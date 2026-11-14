import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {fileURLToPath, pathToFileURL} from 'node:url';
import path from 'node:path';
import {icon} from './extension-binary.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export async function buildExtension(outDir = path.join(root, 'dist', 'biliBetWeb-extension'), publicKey) {
  const source = await readFile(path.join(root, 'bilibili-live-prophecy-official.user.js'), 'utf8');
  const start = source.indexOf('  function desktopDialogs() {');
  const installer = source.indexOf('  function installDesktopDialogs(doc) {', start);
  const end = source.indexOf('  function ensureFrame() {', installer);
  if ([start, installer, end].some(n => n < 0)) throw new Error('Official source changed: update extension build');
  const dialogFunction = source.slice(start, installer);
  // The packaged MAIN-world script adapts the SDK inside the actual official frame.
  // No inline script injection, eval, remote extension code, or web-accessible bridge.
  const adapted = source.replace(/^\/\/ ==UserScript==[\s\S]*?\/\/ ==\/UserScript==\s*/, '')
    .replace(source.slice(start, end), '  function installDesktopDialogs() { /* Installed by the MAIN-world content script. */ }\n')
    .replace('请更新脚本后重试', '请更新扩展后重试');
  const bridge = await readFile(path.join(root, 'extension', 'bridge.js'), 'utf8');
  const content = bridge.replace('  /* OFFICIAL_CORE */', adapted);
  const adapter = `// Generated from the official userscript's desktop adapter.\n(() => {\n'use strict';\nif (window.top === window.self) return;\n${dialogFunction}\nlet timer; const started = performance.now();\nconst attempt = () => {\n  const marker = document.documentElement;\n  if (marker.dataset.prophecyDesktopDialogs === 'ready') return;\n  if (window.webpackChunkguessing_game && document.getElementById('main') && document.body?.innerText.trim()) desktopDialogs();\n  if (marker.dataset.prophecyDesktopDialogs === 'ready') return;\n  if (performance.now() - started >= 20000) { marker.dataset.prophecyDesktopDialogs = 'error'; return; }\n  marker.dataset.prophecyDesktopDialogs = 'pending'; timer = setTimeout(attempt, 250);\n};\nwindow.addEventListener('pagehide', () => clearTimeout(timer), {once: true});\nattempt();\n})();\n`;
  const manifest = JSON.parse(await readFile(path.join(root, 'extension', 'manifest.json'), 'utf8'));
  if (publicKey) manifest.key = publicKey.toString('base64');
  const files = [['manifest.json', Buffer.from(JSON.stringify(manifest, null, 2) + '\n')], ['content.js', Buffer.from(content)], ['official-adapter.js', Buffer.from(adapter)]];
  for (const name of ['background.js', 'popup.html', 'popup.css', 'popup.js', 'README.md']) files.push([name, await readFile(path.join(root, 'extension', name))]);
  files.push(['LICENSE', await readFile(path.join(root, 'LICENSE'))]);
  for (const size of [16, 32, 48, 128]) files.push([`icons/${size}.png`, icon(size)]);
  await mkdir(outDir, {recursive: true});
  for (const [name, bytes] of files) { await mkdir(path.dirname(path.join(outDir, name)), {recursive: true}); await writeFile(path.join(outDir, name), bytes); }
  return {files, manifest, outDir};
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const built = await buildExtension(process.argv[2] && path.resolve(process.argv[2]));
  console.log(`Built extension v${built.manifest.version}: ${built.outDir}`);
}
