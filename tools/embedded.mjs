import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { parse, serialize } from 'parse5';
import { sha } from './portable.mjs';

function inputs() {
  return {
    html: readFileSync('apps/studio/dist/index.html', 'utf8'),
    csp: readFileSync('apps/studio/dist/preview-csp.txt'),
    customer: readFileSync('apps/player/dist/customer/template.html'),
    template: readFileSync('apps/player/dist/template.html'),
  };
}

// Read back the bytes from the executable. Tauri serializes the HTML and
// adds a style nonce slot. Keep script and style content byte-sensitive.
export function verifyEmbedded(binary, positions, expected = inputs()) {
  function extract([offset, length]) {
    assert.ok(Number.isSafeInteger(offset) && offset >= 0 && Number.isSafeInteger(length) &&
      length > 0 && offset + length <= binary.length, 'asset out of bounds');
    return brotliDecompressSync(binary.subarray(offset, offset + length), { maxOutputLength: 16 * 1024 * 1024 });
  }
  const editor = extract(positions.html);
  const policy = extract(positions.txt);
  const normalized = serialize(parse(editor.toString('utf8'))).replace(' nonce="__TAURI_STYLE_NONCE__"', '');
  assert.ok(normalized === serialize(parse(expected.html)), 'stale embedded editor');
  assert.ok(editor.includes(expected.template.toString('base64')), 'stale embedded player');
  assert.ok(editor.includes(expected.customer.toString('base64')), 'stale embedded customer player');
  assert.ok(policy.equals(expected.csp), 'stale preview policy');
  return { editor: sha(editor), playerTemplate: sha(expected.template), customerTemplate: sha(expected.customer), previewPolicy: sha(policy) };
}

// Cached builds may have several generations. Locate actual content in
// this binary, never select an asset by mtime or print any local paths.
export function locateEmbedded(release, binary) {
  const dir = join(release, 'build');
  const positions = {};
  for (const path of readdirSync(dir, { recursive: true })) {
    const parts = path.split(sep);
    if (parts.at(-2) !== 'tauri-codegen-assets') continue;
    const type = parts.at(-1).match(/^[0-9a-f]{64}\.(html|txt)$/)?.[1];
    if (!type) continue;
    const compressed = readFileSync(join(dir, path));
    const offset = binary.indexOf(compressed);
    if (offset === -1) continue;
    const pair = [offset, compressed.length];
    if (positions[type]) assert.deepEqual(positions[type], pair, 'ambiguous embedded asset');
    positions[type] = pair;
  }
  assert.ok(positions.html && positions.txt, 'Build the matching compressed Tauri release before packaging');
  return { positions, hashes: verifyEmbedded(binary, positions) };
}
