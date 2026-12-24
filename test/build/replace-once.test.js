/**
 * The engine patch helper must refuse anchors that are missing or repeated,
 * and insert replacements literally (worlds-plan.md, WP1).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { replaceOnce } = require('../../scripts/lib/replace-once');

test('a unique anchor is replaced once', () => {
  assert.equal(replaceOnce('a-b-c', '-b-', '+B+', 'unique'), 'a+B+c');
});

test('a missing anchor fails the build', () => {
  assert.throws(() => replaceOnce('abc', 'x', 'y', 'missing'), /could not find anchor for "missing"/);
});

test('a repeated anchor fails the build', () => {
  assert.throws(() => replaceOnce('ab ab ab', 'ab', 'X', 'twice'), /anchor for "twice" matched 3 times/);
});

test('an empty anchor fails the build', () => {
  assert.throws(() => replaceOnce('abc', '', 'X', 'empty'), /empty anchor/);
});

test('dollar sequences in the replacement are inserted literally', () => {
  assert.equal(replaceOnce('<x>', 'x', "$& $1 $$ $'", 'dollars'), "<$& $1 $$ $'>");
});

test('every patch in build-main.js applies to the current engine source', () => {
  // Building is the real check; this keeps it in the test run too.
  const { execFileSync } = require('node:child_process');
  const path = require('node:path');
  const fs = require('node:fs');
  const out = path.join(__dirname, '..', '..', 'static', 'js', 'main.ca6b3355.chunk.js');
  const before = fs.readFileSync(out, 'utf8');
  execFileSync(process.execPath, [path.join(__dirname, '..', '..', 'scripts', 'build-main.js')], { stdio: 'pipe' });
  assert.equal(fs.readFileSync(out, 'utf8'), before, 'rebuilding changed the committed bundle: run npm run build');
});
