import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// This checkout contains a self-contained v2 build, not its original source.
// Preserve that immutable baseline (React, icons, and raster assets) and apply
// asserted, narrowly scoped transformations. Never manually edit generated v3.
const root = fileURLToPath(new URL('../', import.meta.url));
let html = readFileSync(join(root, 'deliverables/CV-Scenario-Studio-Offline-Prototype-v2/CV-Scenario-Studio.html'), 'utf8');
function replaceOnce(before, after) {
  if (html.split(before).length !== 2) throw new Error(`Expected one source match: ${before.slice(0, 100)}`);
  html = html.replace(before, () => after);
}
function replaceBetween(start, end, replacement) {
  const from = html.indexOf(start), to = html.indexOf(end, from);
  if (from < 0 || to < from) throw new Error(`Missing component boundary: ${start}`);
  replaceOnce(html.slice(from, to), replacement);
}

replaceOnce('const K=r==="ACTIVE"&&!U,al=H.Icon;', 'const K=!1,al=H.Icon;');
replaceOnce('U?r:r==="ACTIVE"?"Disabled while ACTIVE":"Ready to select"', 'U?r:"Click to switch scenario"');

replaceBetween('function U8(){', 'function c5(', `function U8(){
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  let context;
  try {
    context = new Audio();
    const oscillator = context.createOscillator(), gain = context.createGain();
    let closed = false;
    const stop = () => {
      if (closed) return;
      closed = true;
      gain.gain.cancelScheduledValues(context.currentTime);
      gain.gain.setValueAtTime(0, context.currentTime);
      context.close().catch(() => {});
    };
    oscillator.type = "square";
    oscillator.frequency.value = 720;
    gain.gain.setValueAtTime(.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(.08, context.currentTime + .02);
    gain.gain.exponentialRampToValueAtTime(.0001, context.currentTime + .45);
    oscillator.connect(gain); gain.connect(context.destination);
    oscillator.addEventListener("ended", stop, {once:true});
    oscillator.start(); oscillator.stop(context.currentTime + .46);
    return stop;
  } catch {
    if (context && context.state !== "closed") context.close().catch(() => {});
  }
}
`);

replaceOnce('function f5(){const[S,H]', `function f5(){
  const [door1,setDoor1] = i.useState(false);
  const [door3,setDoor3] = i.useState(false);
  const [direction,setDirection] = i.useState("alighting");
  const audioStop = i.useRef(null);
  const stopSound = () => { if(audioStop.current) audioStop.current(); audioStop.current = null; };
  const playSound = () => { stopSound(); audioStop.current = U8(); };
  const[S,H]`);

replaceBetween('Nl=L=>{', ',Ql=[', `Nl=L=>{
  if(!G1[L] || L===S) return;
  stopSound(); H(L); r("SELECTED"); setDirection(null);
  $l(G1[L].label + " selected → previous outputs cleared; press boarding/alighting to activate", "outputs cleared");
},Wl=(nextDirection)=>{
  if(!S || U!=="SELECTED" || !["boarding","alighting"].includes(nextDirection)) return;
  setDirection(nextDirection); r("ACTIVE");
  $l(G1[S].label + " / " + (nextDirection==="boarding"?"Boarding":"Alighting") + " request ACTIVE", "ACTIVE");
  if(al && !V) playSound();
},kl=()=>{
  const next = !V; K(next);
  if(pl){
    $l(next ? "Door 2 opened → Buzzer OFF, Driver Alert " + (S!=="normal"?"ON":"OFF")
            : "Door 2 closed → Buzzer ON, Driver Alert OFF", next?"Buzzer OFF":"Buzzer ON");
    if(next) stopSound(); else if(al) playSound();
  } else $l("Door 2 " + (next?"OPEN":"CLOSED"));
},Gl=()=>{
  if(S){ stopSound(); r("SELECTED"); setDirection(null); $l("Functional Reset → outputs cleared","outputs cleared"); }
},J=()=>{
  stopSound(); H(null); r("READY"); K(false); setDoor1(false); setDoor3(false); setDirection(null);
  el.current=0; _l([{time:"+00:00.0",seq:"000",text:"Demo Reset → READY; all doors CLOSED",accent:"READY"}]);
}`);

replaceOnce('onClick:()=>Ol(!al)', 'onClick:()=>{if(al)stopSound();Ol(!al)}');
replaceOnce('description:`${(fl==null?void 0:fl.label)||"Passenger"} Request Input`', 'description:`${(fl==null?void 0:fl.label)||"Passenger"} ${direction || "Request"} Input`');
replaceOnce('{Icon:N8,signal:"DOOR_2_STATE",id:"S-010",description:"Door 2 State",value:V?"OPEN":"CLOSED",tone:"cyan"}', `...[1,2,3].map(number=>({Icon:N8,signal:"DOOR_"+number+"_STATE",id:"S-01"+(number-1),description:"Door "+number+" State",value:({1:door1,2:V,3:door3})[number]?"OPEN":"CLOSED",tone:({1:door1,2:V,3:door3})[number]?"amber":"cyan"}))`);
// Keep the original Door 2 logical ID stable.
replaceOnce('id:"S-01"+(number-1)', 'id:({1:"S-011",2:"S-010",3:"S-012"})[number]');

replaceOnce('return g.jsxs("main",{className:"studio-shell"', `const doorStates = [door1,V,door3];
  const toggleDoor = number => {
    if(number===2) { kl(); return; }
    const next = !doorStates[number-1];
    (number===1?setDoor1:setDoor3)(next);
    $l("Door "+number+" "+(next?"OPEN":"CLOSED")+" → environment updated (outputs use Door 2)");
  };
  const kindNames = {normal:"普通乘客",wheelchair:"轮椅",stroller:"婴儿车",priority:"优先区"};
  const triggerControls = g.jsxs("div",{className:"passenger-controls",children:[
    g.jsx("p",{className:"trigger-caption",children:S?kindNames[S]+" · "+fl.label:"请选择左侧场景 / Select scenario"}),
    g.jsx("div",{className:"passenger-trigger-grid",children:["boarding","alighting"].map(action=>{
      const isBoarding = action==="boarding";
      return g.jsxs("button",{
        type:"button", className:"passenger-trigger kind-"+(S||"none")+" "+action,
        "data-direction":action,"aria-label":(fl?.label||"Passenger")+" "+(isBoarding?"Boarding":"Alighting")+" request",
        "aria-pressed":pl&&direction===action, disabled:U!=="SELECTED", onClick:()=>Wl(action),
        children:[g.jsx(fl?.Icon||l5,{size:29,weight:"duotone"}),
          g.jsx("strong",{children:isBoarding?"上客":"下客"}),
          g.jsx("small",{children:isBoarding?"BOARD":"ALIGHT"})]
      },action);
    })}),
    g.jsx("p",{className:"trigger-help",role:"status","aria-live":"polite",children:pl?
      (direction==="boarding"?"上客请求已激活":"下客请求已激活")+" · 可直接切换场景":S?"按下按钮激活 · Press to activate":"选择场景不会触发输出"})
  ]});
  return g.jsxs("main",{className:"studio-shell"`);

replaceBetween('g.jsxs("button",{className:"door-state"', ',g.jsxs("button",{className:"action-button reset"', `g.jsxs("div",{className:"door-controls",children:[
  g.jsx("div",{className:"door-state-grid",children:doorStates.map((open,index)=>g.jsxs("button",{
    className:"door-state "+(open?"is-open":"is-closed"),type:"button",onClick:()=>toggleDoor(index+1),
    "aria-label":"Door "+(index+1)+" "+(open?"OPEN":"CLOSED"),"aria-pressed":open,
    children:[g.jsx(N8,{size:26,weight:"duotone"}),g.jsxs("span",{children:[
      g.jsx("small",{children:(index+1)+" 门 / Door "+(index+1)}),
      g.jsx("strong",{children:open?"OPEN":"CLOSED"})]})]
  },index+1))}),
  g.jsx("p",{className:"door-help",children:"独立开关 · 当前输出规则关联 2 门"})
]}),g.jsx("div",{className:"section-divider"}),g.jsx("h2",{children:"PASSENGER BUTTONS"}),triggerControls`);

// Retain original Door 2 raster animation; expose all doors as synchronized,
// explicitly labelled state badges rather than drawing fictitious vehicle doors.
replaceOnce('pl&&g.jsxs("span",{className:"active-request-tag"', `g.jsx("span",{className:"all-door-summary",children:doorStates.map((open,index)=>g.jsx("span",{className:open?"amber":"cyan",children:"D"+(index+1)+" "+(open?"OPEN":"CLOSED")},index))}),pl&&g.jsxs("span",{className:"active-request-tag"`);
replaceOnce('children:[fl==null?void 0:fl.code," REQUEST"]', 'children:[fl==null?void 0:fl.code,direction==="boarding"?" · BOARDING":" · ALIGHTING"," REQUEST"]');
replaceOnce('children:["DOOR 2 ",V?"OPEN":"CLOSED"]', 'children:doorStates.map((open,index)=>"D"+(index+1)+" "+(open?"OPEN":"CLOSED")).join(" · ")');
replaceOnce('</style>', '\n'+readFileSync(join(root,'prototype/v3-controls.css'),'utf8')+'\n</style>');

const output = join(root, 'deliverables/CV-Scenario-Studio-Offline-Prototype-v3');
mkdirSync(output, {recursive:true});
writeFileSync(join(output,'CV-Scenario-Studio.html'),html);
console.log('Generated v3 with original embedded React, icons, and vehicle images.');
