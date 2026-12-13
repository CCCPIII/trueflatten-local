import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const ssrOut = path.join(root, '.ssr-tmp');

execFileSync('npx', ['vite', 'build', '--ssr', 'src/entry-server.tsx', '--outDir', '.ssr-tmp'], {
  cwd: root,
  stdio: 'inherit',
  shell: true,
});

const entryPath = path.join(ssrOut, 'entry-server.js');
const { renderPageHtml } = await import(pathToFileURL(entryPath).href);

const PAGES = [
  { file: 'dist/index.html', route: 'home' },
  { file: 'dist/redact-pdf-offline/index.html', route: 'redact' },
  { file: 'dist/remove-exif-gps-photos/index.html', route: 'exif' },
  { file: 'dist/combine-id-front-back-pdf/index.html', route: 'id-pdf' },
  { file: 'dist/compress-image-to-exact-kb/index.html', route: 'compress' },
  { file: 'dist/faq/index.html', route: 'faq' },
  { file: 'dist/about/index.html', route: 'about' },
  { file: 'dist/privacy/index.html', route: 'privacy' },
  { file: 'dist/404.html', route: 'not-found' },
];

for (const p of PAGES) {
  const full = path.join(root, p.file);
  if (!fs.existsSync(full)) {
    throw new Error(`Missing built HTML file: ${full}`);
  }
  const html = fs.readFileSync(full, 'utf8');
  const rendered = renderPageHtml(p.route);
  const updated = html.replace('<div id="root"></div>', `<div id="root">${rendered}</div>`);
  if (updated === html) {
    throw new Error(`Failed to inject SSR HTML into ${p.file}`);
  }
  fs.writeFileSync(full, updated, 'utf8');
}

fs.rmSync(ssrOut, { recursive: true, force: true });
console.log(`Pre-rendered ${PAGES.length} HTML pages cleanly.`);
