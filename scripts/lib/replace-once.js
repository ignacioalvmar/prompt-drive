/**
 * Anchored string replacement for the build-time engine patches
 * (scripts/build-main.js).
 *
 * The anchor must occur exactly once. A missing anchor means the engine source
 * drifted; a repeated anchor means the patch could land in the wrong place.
 * Both fail the build instead of producing a silently wrong bundle.
 *
 * The replacement is inserted literally: `$&`, `$1` and similar sequences are
 * not special, unlike String.prototype.replace with a string argument.
 */
function replaceOnce(haystack, needle, replacement, label) {
  if (typeof needle !== 'string' || needle.length === 0) {
    throw new Error(`Patch failed: empty anchor for "${label}"`);
  }
  const at = haystack.indexOf(needle);
  if (at < 0) {
    throw new Error(`Patch failed: could not find anchor for "${label}"`);
  }
  if (haystack.indexOf(needle, at + needle.length) >= 0) {
    const count = haystack.split(needle).length - 1;
    throw new Error(`Patch failed: anchor for "${label}" matched ${count} times (expected exactly 1)`);
  }
  return haystack.slice(0, at) + replacement + haystack.slice(at + needle.length);
}

module.exports = { replaceOnce };
