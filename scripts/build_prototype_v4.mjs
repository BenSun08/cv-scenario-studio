import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
// v3 is intentionally not rebuilt or modified: it remains a reviewable baseline.
let html = readFileSync(join(root, 'deliverables/CV-Scenario-Studio-Offline-Prototype-v3/CV-Scenario-Studio.html'), 'utf8');
function replaceOnce(before, after) {
  if (html.split(before).length !== 2) throw new Error('Expected one source match: ' + before.slice(0,100));
  html = html.replace(before, () => after);
}
function replaceBetween(start, end, replacement) {
  const from = html.indexOf(start), to = html.indexOf(end, from);
  if (from < 0 || to < from) throw new Error('Missing component boundary: ' + start);
  replaceOnce(html.slice(from, to), replacement);
}

const manifest = JSON.parse(readFileSync(join(root, 'prototype/assets/v4-vehicle-art.json'), 'utf8'));
const art = {};
for (const view of ['side','top']) {
  const config = manifest[view];
  if (config.doors.length !== 3 || new Set(config.doors.map(door=>door.number)).size !== 3) throw new Error('Three independent door regions required');
  const png = readFileSync(join(root, 'prototype/assets', config.file));
  if (png.readUInt32BE(16) !== config.width || png.readUInt32BE(20) !== config.height) throw new Error('Image geometry drift: '+view);
  art[view] = {...config, src: 'data:image/png;base64,' + png.toString('base64')};
}
replaceOnce('function f5(){', 'const V4_ART = ' + JSON.stringify(art) + ';\n' + readFileSync(join(root,'prototype/v4-vehicle-view.js'),'utf8') + '\nfunction f5(){');
replaceOnce('!["boarding","alighting"].includes(nextDirection)', '!allowedPassengerDirections(S).includes(nextDirection)');
replaceOnce('className:"passenger-trigger-grid",children:["boarding","alighting"].map(action=>{', 'className:"passenger-trigger-grid"+(allowedPassengerDirections(S).length===1?" single":""),children:allowedPassengerDirections(S).map(action=>{');
replaceOnce('press boarding/alighting to activate', 'press the passenger button to activate');
html = html.replaceAll('上客', '上车').replaceAll('下客','下车');

replaceBetween('g.jsxs("button",{className:`side-view', ',g.jsxs("div",{className:"view-previews"', `g.jsxs("div",{className:"side-view v4-side-view",children:[
  g.jsx(VehicleView,{view:"side",doors:doorStates}),
  pl&&g.jsxs("span",{className:"active-request-tag",children:[fl?.code,direction==="boarding"?" · BOARDING":" · ALIGHTING"," REQUEST"]})
]})`);
replaceBetween('g.jsxs("button",{className:"preview-card",type:"button",onClick:kl', ',g.jsxs("div",{className:"preview-card dashboard-card"', `g.jsxs("div",{className:"preview-card v4-top-view",children:[
  g.jsx("h3",{children:"TOP VIEW"}),
  g.jsx("div",{className:"preview-image",children:g.jsx(VehicleView,{view:"top",doors:doorStates})})
]})`);
replaceOnce('</style>', '\n' + readFileSync(join(root,'prototype/v4-vehicle-view.css'),'utf8') + '\n</style>');
const output = join(root,'deliverables/CV-Scenario-Studio-Offline-Prototype-v4');
mkdirSync(output,{recursive:true});
writeFileSync(join(output,'CV-Scenario-Studio.html'), html);
console.log('Generated v4: three registered door regions per view; scenario-specific allowed directions.');
