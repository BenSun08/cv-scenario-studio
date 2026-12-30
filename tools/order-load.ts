import assert from 'node:assert/strict';
import { createOrder } from '../packages/project/src/orders';
import { syncRecords } from '../packages/project/src/order-records';
import { makeIcon, profileCapability } from '../packages/project/src/profile-contract';
import { openEngineering, type StudioProject } from '../packages/project/src/engineering';
import { studioResources } from './resource-catalog';
import { customerLoad, type Load } from './customer-load';

// Scale uses the same invented inputs, rules and expectations as M3.
// Only the M4 engineering model is serialized. Each 100 kB of pixels is
// a distinct, validated graphic. Unused assets model swap alternatives.
export async function orderLoad(size: Load, ruleProfile=false) {
  const source = customerLoad(size);
  const p = createOrder({ number:source.id, layout:source.layout, language:'zh' },studioResources());
  p.manifest.id = 'load-project';
  p.manifest.snapshot = 'load-original';
  p.manifest.required.push(profileCapability);
  const model = p.translations.entries.find(t=>t.owner===p.order.id)!;
  p.translations.entries = [model];
  p.sources.records = [];
  for (const b of source.buttons.slice(p.devices.buttons.length)) {
    const {id, name, quantity, symbol, service, backlight, mount, door, u, height, group} = b;
    const mountId = 'mount-' + id;
    p.devices.buttons.push({id,name,quantity,symbol,service,backlight,type:'type-button',material:'LOAD',mountId});
    p.vehicle.mounts.push({id:mountId,door,mount,u,height,leaf:null});
    p.rules.inputs.push({id:'input-' + id,button:id,group});
  }
  p.rules.logic = source.rules;
  p.scenarios.scenes = source.scenes;
  p.scenarios.flows = source.flows;
  p.scenarios.selected = source.flows.map(f=>f.id);
  p.assets.icons = [];
  p.studio.profiles = [];
  assert.equal(size.bytes % 100000,0);
  for (let i=0; i<size.bytes/100000; i++) {
    const data = Uint8Array.from({ length:100000 },(_,n)=> (n*37+(n>>>7)+i)%256);
    new DataView(data.buffer).setUint32(0,i);
    const icon = await makeIcon(250,100,data);
    p.assets.icons.push(icon);
    const b = p.devices.buttons[i];
    if (b) p.studio.profiles.push({
      id:'profile-' + i,owner:b.id,model:'P1-09',material:b.material,note:'',
      face:{shape:'round',color:'#194576',finish:'matte',pattern:'custom',asset:icon.id},
    });
  }
  // The unchanged M4 large-all file exercises BOTH production size limits
  // in the pressure test. Use the same pixel and graph counts, with 100
  // fitted icons and 400 alternates, for the separate playable M5 profile.
  const alternates = ruleProfile && size.tier==='large' && size.axis==='all';
  if (alternates) for (const row of p.studio.profiles.slice(100)) row.face=null;
  // Short, repeatable IDs and locators keep a large fixture inside the
  // production size ceiling without changing any object or payload counts.
  syncRecords(p,'template');
  p.translations.entries.forEach((e,i)=>{e.id='T'+i.toString(36);});
  p.sources.records = [];
  syncRecords(p,'template');
  p.sources.records.forEach((r,i)=>{
    r.id='R'+i.toString(36);
    r.locator=(alternates?'S':'scale/')+i.toString(36);
    r.note='P1-09';
  });
  return p;
}

export function measuredMembers(p: StudioProject) {
  const flows = p.scenarios.flows;
  const steps = flows[0]?.steps.length;
  assert.ok(steps && flows.every(f=>f.steps.length===steps && f.steps.every(s=>s.checks.length===1)));
  const bytes = (p.assets.icons ?? []).reduce((sum,i)=>sum + i.width*i.height*4,0);
  return {devices:p.devices.buttons.length,rules:p.rules.logic.length,flows:flows.length,steps,bytes};
}

// A successful dialog or a well-formed but stale project is not a timing
// sample. Check the file written by the editor from an independent reader.
export async function verifyMeasuredSave(size: Load, bytes: Uint8Array, catalog: ReturnType<typeof studioResources>) {
  const result = await openEngineering(bytes,catalog);
  assert.ok(result.status==='ready');
  const p = result.project;
  const { tier,axis,...counts } = size;
  assert.equal(result.sourceFormat,4);
  assert.equal(p.manifest.id,'load-project');
  assert.equal(p.order.id,'SCALE-'+tier+'-'+axis);
  assert.equal(p.manifest.workingSave,1);
  assert.deepEqual(p.studio.history,['load-original']);
  const initial = {power:true,on:['enable'],open:[],obstructed:[]};
  assert.deepEqual(p.order.initial,initial);
  assert.deepEqual(p.studio.initialSource,{before:{...initial,on:[]},after:initial,origin:'manual'});
  assert.deepEqual(measuredMembers(p),counts);
}
