import { studioResources } from './resource-catalog.ts';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Both apps build with their own workspace as cwd. Only the allowlisted
// static resources and notices below are incorporated at build time.
const root = resolve('../..');
const file = (name: string) => readFileSync(resolve(root, name));
const text = (name: string) => file(name).toString('utf8').replace(/\r\n/g, '\n');
const image = 'data:image/png;base64,' + file('apps/studio/src-tauri/icons/icon.png').toString('base64');
const sound = 'data:audio/wav;base64,' + file('src/assets/buzzer.wav').toString('base64');

function notices(engineering: boolean) {
  const dependencies = ['react', 'react-dom', 'scheduler', 'three', 'zod'];
  if (engineering) dependencies.push('jszip', '@tauri-apps/api');
  return [
    'CV Scenario Studio · 车辆几何、示意图标与提示音 / Vehicle geometry, icon & buzzer',
    text('LICENSE'),
    ...dependencies.map(name => {
      const dir = 'node_modules/' + name + '/';
      const license = name === 'jszip' ? 'LICENSE.markdown' : name === '@tauri-apps/api' ? 'LICENSE-MIT' : 'LICENSE';
      return name + ' ' + JSON.parse(text(dir + 'package.json')).version + '\n' + text(dir + license);
    }),
  ].join('\n\n');
}

export const playerAssets = {
  __CV_IMAGE__: JSON.stringify(image), __CV_SOUND__: JSON.stringify(sound),
  __CV_NOTICES__: JSON.stringify(notices(false)),
};

const marker = 'name="cv-order" content="CV_ORDER_ENCODED"';

export function hashes(html: string) {
  function hash(pattern: RegExp) {
    const matches = [...html.matchAll(pattern)];
    if (matches.length !== 1 || !matches[0]?.[1]) throw new Error('Expected exactly one inline script and style');
    return 'sha256-' + createHash('sha256').update(matches[0][1]).digest('base64');
  }
  return {
    script: hash(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi),
    style: hash(/<style(?:\s[^>]*)?>([\s\S]*?)<\/style>/gi),
  };
}

export function secureTemplate(input: string) {
  const html = input.replace(/\r\n/g, '\n');
  const { script, style } = hashes(html);
  const policy = "default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'; " +
    "img-src data:; media-src data:; script-src '" + script + "'; style-src '" + style + "'";
  return html.replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="' + policy + '">');
}

export function buildTemplate() {
  const template = secureTemplate(readFileSync('dist/index.html', 'utf8'));
  if (template.split(marker).length !== 2) throw new Error('Player order slot missing');
  writeFileSync('dist/template.html', template);
  const standalone = encodeURIComponent(JSON.stringify(JSON.parse(text('tests/fixtures/m2/customer.json'))));
  writeFileSync('dist/index.html', template.replace(marker, 'name="cv-order" content="' + standalone + '"'));
}

export function studioAssets() {
  const diagnostic = text('tools/guest-check.js');
  const probeHash = 'sha256-' + createHash('sha256').update(diagnostic).digest('base64');
  const customer = file('apps/player/dist/customer/template.html');
  const source = customer.toString('utf8');
  const formal = hashes(source);
  if (source.split('name="cv-order" content="CV_CUSTOMER_DATA"').length !== 2 ||
    !source.includes(formal.script) || !source.includes(formal.style))
    throw new Error('Build the formal offline player before Studio');
  const template = file('apps/player/dist/template.html');
  const html = template.toString('utf8');
  const { script, style } = hashes(html);
  if (!html.includes(marker) || !html.includes(script) || !html.includes(style))
    throw new Error('Build the standalone player before building Studio');
  return {
    define: {
      __CV_STANDARD_RESOURCES__: JSON.stringify(studioResources(root)),
      __CV_GUEST_DIAGNOSTIC__: JSON.stringify(Buffer.from(diagnostic).toString('base64')),
      __CV_CUSTOMER_TEMPLATE__: JSON.stringify(customer.toString('base64')),
      __CV_TEMPLATE__: JSON.stringify(template.toString('base64')),
      __CV_NOTICES__: JSON.stringify(notices(true)),
    },
    closeBundle() {
      // Normalize HTML inherited from a CRLF checkout just as for the player.
      const studio = readFileSync('dist/index.html', 'utf8').replace(/\r\n/g, '\n');
      writeFileSync('dist/index.html', studio);
      // srcdoc inherits the desktop policy. Allow the exact player bytes in
      // the editor policy, including the stylesheet. No script wildcard.
      writeFileSync('dist/preview-csp.txt', [script, style, probeHash, formal.script, formal.style].join('\n'));
    },
  };
}
