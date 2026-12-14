import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { transform } from 'lightningcss';
import { parse } from 'parse5';
import hashes from '../src/assets/vehicle/hashes.json' with { type: 'json' };

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const sound = readFileSync(new URL('../src/assets/buzzer.wav', import.meta.url));

function checkReference(value) {
  const url = value.trim();
  if (!/^(?:#|data:(?:image|audio|font)\/)/i.test(url)) {
    throw new Error('External resource reference ' + url.slice(0, 150));
  }
}

function checkCSS(text) {
  const { dependencies } = transform({
    filename: 'inline.css', code: Buffer.from(text), analyzeDependencies: true,
  });
  for (const dependency of dependencies) checkReference(dependency.url);
}

const references = new Set(['src', 'href', 'poster', 'background', 'action', 'formaction', 'ping', 'manifest']);
const svgStyles = new Set(['fill', 'stroke', 'clip-path', 'marker-start', 'marker-mid', 'marker-end', 'mask', 'filter', 'cursor']);

function inspectTag(node) {
  const tag = node.tagName;
  if (['base', 'object', 'iframe', 'embed', 'frame'].includes(tag)) throw new Error('Unsupported resource tag ' + tag);
  for (const { name, value } of node.attrs) {
    if (references.has(name)) checkReference(value);
    if (name === 'http-equiv' && value.trim().toLowerCase() === 'refresh') throw new Error('Unsupported resource refresh');
    if (name === 'srcset' || name === 'imagesrcset') {
      // M1 does not ship responsive image candidates. Never silently skip an alternative URL.
      throw new Error('Unsupported resource attribute ' + name);
    }
    if (name === 'style') checkCSS('x{' + value + '}');
    if (svgStyles.has(name)) checkCSS('x{' + name + ':' + value + '}');
  }
}

// Parse references, not arbitrary URL-like strings in documentation or JavaScript.
// Use a separate browser request monitor for assets created dynamically.
export function verifyResources(html) {
  const document = parse(html);
  const body = document.childNodes.find(n => n.tagName === 'html').childNodes.find(n => n.tagName === 'body');
  const entries = [];
  const roots = [];
  let styles = 0;
  function visit(node) {
    if (node.tagName) {
      inspectTag(node);
      if (node.attrs.some(a => a.name === 'id' && a.value === 'root')) roots.push(node);
      if (node.tagName === 'script') entries.push(node);
      if (node.tagName === 'style') {
        const css = node.childNodes.map(n => n.value).join('');
        if (css.trim()) styles++;
        checkCSS(css);
      }
    }
    for (const child of node.childNodes ?? []) visit(child);
    if (node.content) visit(node.content);
  }
  visit(document);
  if (roots.length !== 1 || roots[0].tagName !== 'div' || roots[0].parentNode !== body ||
      entries.length !== 1 || entries[0].parentNode !== body || !entries[0].childNodes[0]?.value ||
      body.childNodes.indexOf(roots[0]) > body.childNodes.indexOf(entries[0])) {
    throw new Error('Expected one application root before one inline entry script');
  }
  if (!styles) throw new Error('Missing embedded style');
  const code = entries[0].childNodes[0].value;
  const images = [...code.matchAll(/data:image\/png;base64,([A-Za-z0-9+/=]+)/g)]
    .map(match => sha256(Buffer.from(match[1], 'base64')));
  if (images.length !== 8 || Object.values(hashes).some(expected => !images.includes(expected))) {
    throw new Error('Missing or altered embedded vehicle image');
  }
  if (!code.includes('data:audio/wav;base64,' + sound.toString('base64'))) {
    throw new Error('Missing or altered embedded buzzer audio');
  }
}
