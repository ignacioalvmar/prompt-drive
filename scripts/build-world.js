/**
 * Bundles src/world into a browser-global WorldRoads facade.
 * Mirrors build-traffic.js: strip ES module syntax, concatenate the source
 * files in dependency order inside one IIFE, expose window.WorldRoads.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

// Dependency order: a file may reference only symbols defined above it.
// Shared pure modules from packages/world-plan come first (they must have no
// imports). A missing file is a build error, not a silently smaller bundle.
const files = [
  'packages/world-plan/src/terrain.js',
  'packages/world-plan/src/stamps.js',
  'packages/world-plan/src/deco.js',
  'packages/world-plan/src/kits.js',
  'packages/world-plan/src/hwkit.js',
  'packages/world-plan/src/synth/rng.js',
  'packages/world-plan/src/synth/profile.js',
  'packages/world-plan/src/synth/highway.js',
  'packages/world-plan/src/synth/suburban.js',
  'packages/world-plan/src/synth/urban.js',
  'packages/world-plan/src/corridor/steer.js',
  'packages/world-plan/src/pack/hash.js',
  'packages/world-plan/src/pack/pack.js',
  'packages/world-plan/src/chain/draft.js',
  'packages/world-plan/src/projection.js',
  'packages/world-plan/src/constants.js',
  'packages/world-plan/src/route/graph.js',
  'packages/world-plan/src/route/router.js',
  'packages/world-plan/src/mapkit/plan.js',
  'packages/world-plan/src/mapkit/mesh.js',
  'packages/world-plan/src/suburb/plan.js',
  'packages/world-plan/src/urban/plan.js',
  'packages/world-plan/src/open/tiles.js',
  'packages/world-plan/src/open/drive.js',
  'packages/world-plan/src/open/places.js',
  'packages/world-plan/src/open/traffic.js',
  'packages/world-plan/src/water/carve.js',
  'src/world/registry.js',
  'src/world/store.js',
  'src/world/loader.js',
  'src/world/WorldPanel.js',
  'src/world/scenery/three.js',
  'src/world/scenery/env.js',
  'src/world/scenery/build-highway.js',
  'src/world/scenery/atlas.js',
  'src/world/scenery/source-osm.js',
  'src/world/scenery/source-suburb.js',
  'src/world/scenery/source-urban.js',
  'src/world/scenery/source-open.js',
  'src/world/scenery/water.js',
  'src/world/scenery/build-buildings.js',
  'src/world/scenery/Scenery.js',
  'src/world/WorldRoads.js',
];
for (const f of files) {
  if (!fs.existsSync(path.join(root, f))) throw new Error(`build-world: missing ${f}`);
}

function stripModuleSyntax(src) {
  return src
    .replace(/import\s+[^;]*?from\s*['"][^'"]+['"];?/g, '')
    .replace(/import\s+['"][^'"]+['"];?/g, '')
    .replace(/^\s*export\s+default\s+[A-Za-z_$][\w$]*;?\s*$/gm, '')
    .replace(/^\s*export\s+/gm, '');
}

const parts = files.map((f) => {
  const p = path.join(root, f);
  // Normalize to LF so a CRLF checkout can't leak CRs into the bundle.
  const src = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
  return `/* --- ${path.basename(f)} --- */\n${stripModuleSyntax(src)}`;
});

const bundle = `/* Guided worlds (WorldRoads) — built from src/world/ and packages/world-plan/ */
(function () {
${parts.join('\n\n')}
})();
`;

const outPath = path.join(root, 'static/js/world.js');
fs.writeFileSync(outPath, bundle);
console.log('Wrote', outPath);
