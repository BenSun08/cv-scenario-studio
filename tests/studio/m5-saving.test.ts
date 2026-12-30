import { expect, it } from 'vitest';
import { openEngineering } from '@cv/project';
import { OrderDraft, type WriteOrder } from '../../apps/studio/src/orders/draft';
import { makeSample, sampleResources } from '../../tools/m3-sample';
import { packageSample } from '../../tools/m3-sample-archive';

const original = { name:'original.cvproj', digest:'before' };
const receipt = { name:'saved.cvproj', digest:'after' };

async function order() {
  const doc = await openEngineering(await packageSample(makeSample()),sampleResources());
  if (doc.status !== 'ready') throw Error('Expected a readable sample');
  const d = new OrderDraft(doc.project,original);
  const edit = (note:string)=>d.edit({ ...d.project, order:{ ...d.project.order, note } });
  edit('auto');
  return {d,edit};
}

it.each(['orders','copy','exchange'] as const)('queues one %s write behind recovery using the snapshot at the click',async mode=>{
  const {d,edit} = await order();
  let release!:()=>void;
  const gate = new Promise<void>(done=>{release=done;});
  const calls:string[]=[];
  const write:WriteOrder=async (snapshot,target,area)=>{
    calls.push(area+' '+snapshot.order.note);
    expect(target).toBe(area==='orders' && mode==='orders'?original:null);
    if (area==='recovery') {
      await gate;
      return {name:'auto.cvproj',digest:'automatic'};
    }
    return receipt;
  };
  const recovery=d.save(write,'recovery');
  edit('clicked');
  const manual=d.save(write,mode);
  edit('later');
  // A timer and a double click can both arrive before the disabled state paints.
  const racing=[d.save(write,'recovery'),d.save(write)];
  const observed=Promise.allSettled([recovery,manual,...racing]);
  expect(calls).toEqual(['recovery auto']);
  expect(d.original).toBe(original);
  release();
  const results=await observed;
  expect(results.map(r=>r.status)).toEqual(['fulfilled','fulfilled','rejected','rejected']);
  expect(calls).toEqual(['recovery auto',(mode==='exchange'?'exchange':'orders')+' clicked']);
  expect(d.project.order.note).toBe('later');
  expect(d.dirty).toBe(true);
  const exchanged=mode==='exchange';
  expect(d.original).toBe(exchanged?original:receipt);
  expect(d.project.manifest.workingSave).toBe(exchanged?9:10);
  d.undo();
  expect(d.dirty).toBe(exchanged);
  expect(d.project.order.note).toBe('clicked');
  d.redo();
  expect(d.dirty).toBe(true);
});

it('preserves independent failures, never promotes recovery and permits retry after the queued save',async()=>{
  const {d}=await order();
  const auto=d.save(async()=>{throw Error('recovery failed');},'recovery');
  const save=d.save(async()=>{throw Error('manual failed');});
  await expect(auto).rejects.toThrow('recovery failed');
  await expect(save).rejects.toThrow('manual failed');
  expect(d.dirty).toBe(true);
  expect(d.original).toBe(original);
  expect(d.project.manifest.workingSave).toBe(9);
  await d.save(async()=>receipt);
  expect(d.dirty).toBe(false);
  expect(d.original).toBe(receipt);
});

it('still saves when the earlier recovery fails, without starting recovery during a manual write',async()=>{
  const {d}=await order();
  const auto=d.save(async()=>{throw Error('no recovery');},'recovery');
  const save=d.save(async(_,target)=>{expect(target).toBe(original); return receipt;});
  const [a,b]=await Promise.allSettled([auto,save]);
  expect(a.status).toBe('rejected');
  expect(b).toEqual({status:'fulfilled',value:receipt});
  expect(d.dirty).toBe(false);
  const manual=d.save(async()=>receipt);
  await expect(d.save(async()=>receipt,'recovery')).rejects.toThrow('正在写入');
  await manual;
});
