// Packs the built site into one standalone HTML file.
//
// Why: the defence rules say "prepare offline data in case the network fails".
// dist/index.html loads /assets/... as an ES module, and browsers block module
// scripts opened from file://, so a plain double-click does not work. Inlining
// the CSS and the JS removes every external request, so the result opens by
// double-click with no server, no npm and no internet.
//
//   node scripts/inline-demo.mjs <output-file.html>

import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const out = process.argv[2];
if (!out) {
  console.error('usage: node scripts/inline-demo.mjs <output-file.html>');
  process.exit(1);
}

const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'dist');
const assets = join(dist, 'assets');

// The bundle names carry a content hash, so they are read from dist/index.html
// instead of being hardcoded here.
const index = readFileSync(join(dist, 'index.html'), 'utf8');
const jsName = (index.match(/\/assets\/([\w.-]+\.js)/) || [])[1];
const cssName = (index.match(/\/assets\/([\w.-]+\.css)/) || [])[1];
if (!jsName || !cssName) {
  console.error('dist/index.html does not reference an inlinable js/css asset - run npm run build first');
  process.exit(1);
}

const css = readFileSync(join(assets, cssName), 'utf8');
const js = readFileSync(join(assets, jsName), 'utf8');

if (js.includes('</script')) {
  console.error('bundle contains a literal </script, inlining would break');
  process.exit(1);
}

const favicon = readFileSync(join(dist, 'favicon.svg'), 'utf8')
  .replace(/\s+/g, ' ')
  .replace(/"/g, "'");

const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" href="data:image/svg+xml,${favicon}" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Family Budget Tracker · Team 4</title>
    <style>${css}</style>
  </head>
  <body>
    <div id="root"></div>
    <!-- Built with Vite, packed by scripts/inline-demo.mjs. No external requests. -->
    <script type="module">${js}</script>
  </body>
</html>
`;

writeFileSync(out, html, 'utf8');
console.log(`wrote ${out}  ${(html.length / 1024).toFixed(1)} KB`);
