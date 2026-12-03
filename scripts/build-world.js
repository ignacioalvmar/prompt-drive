/**
 * Bundles src/world into a browser-global WorldRoads facade.
 * Mirrors build-traffic.js: strip ES module syntax, concatenate the source
 * files in dependency order inside one IIFE, expose window.WorldRoads.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dir = path.join(root, 'src/world');

// Dependency order: a file may reference only symbols defined above it.
// A missing file is a build error, not a silently smaller bundle.
const files = ['registry.js', 'store.js', 'WorldRoads.js'];
for (const f of files) {
  if (!fs.existsSync(path.join(dir, f))) throw new Error(`build-world: missing src/world/${f}`);
}

function stripModuleSyntax(src) {
  return src
    .replace(/import\s+[^;]*?from\s*['"][^'"]+['"];?/g, '')
    .replace(/import\s+['"][^'"]+['"];?/g, '')
    .replace(/^\s*export\s+default\s+[A-Za-z_$][\w$]*;?\s*$/gm, '')
    .replace(/^\s*export\s+/gm, '');
}

const parts = files.map((f) => {
  const p = path.join(dir, f);
  // Normalize to LF so a CRLF checkout can't leak CRs into the bundle.
  const src = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
  return `/* --- ${f} --- */\n${stripModuleSyntax(src)}`;
});

const bundle = `/* Guided worlds (WorldRoads) — built from src/world/ */
(function () {
${parts.join('\n\n')}
})();
`;

const outPath = path.join(root, 'static/js/world.js');
fs.writeFileSync(outPath, bundle);
console.log('Wrote', outPath);
