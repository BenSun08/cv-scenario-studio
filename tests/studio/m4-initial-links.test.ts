import { it, expect } from 'vitest';
import { checkEngineering, encodeEngineering, initialChange, openEngineering, reconnect, setInstallation, type StudioProject } from '@cv/project';
import { sampleResources } from '../../tools/resource-catalog';
import { fields, pendingInitial } from './pending-input';

async function checkMoved(p: StudioProject,list:keyof typeof fields) {
  const [first,target] = fields[list];
  const field = '/initial/'+list+'/0';
  const q = await openEngineering(await encodeEngineering(p,sampleResources()),sampleResources());
  if (q.status!=='pending') throw Error('Pending draft should survive');
  const {project} = q;
  expect(project.order.initial[list]).toEqual([target]);
  expect(project.sources.pending).toEqual([expect.objectContaining({field,target})]);
  expect(project.sources.records.find(r=>r.id==='source-'+target)).toMatchObject({
    field,current:'order.json#'+field,checkedValue:target,state:'pending',overridden:true,note:'basis-'+target,reference:'reference-'+target,
  });
  expect(project.studio.previousFields).toContainEqual(expect.objectContaining({id:'source-'+first,checkedValue:first}));
  expect(project.sources.overrides).toContain('source-'+target);
  expect(project.sources.overrides).not.toContain('source-'+first);
  const repair = reconnect(project,project.sources.pending[0]!,list==='on'?'stroller':'D3');
  expect(repair.sources.pending).toEqual([]);
  expect(repair.order.initial[list]).toEqual([list==='on'?'stroller':'D3']);
}

for (const list of ['on','open','obstructed'] as const) {
  it('keeps a pending '+list+' target while editing a different initial input',async()=>{
    const p = pendingInitial(list);
    checkEngineering(p);
    const q = initialChange(p,{...p.order.initial,power:false});
    const [first,target] = fields[list];
    expect(q.sources.pending).toEqual(p.sources.pending);
    expect(()=>initialChange(q,{...q.order.initial,[list]:[first]})).toThrow();
    expect(()=>initialChange(q,{...q.order.initial,[list]:[target,'invented']})).toThrow();
    const off = initialChange(q,{...q.order.initial,[list]:[target]});
    await checkMoved(off,list);
    expect(p.order.initial.power).toBe(true);
    expect(p.order.initial[list]).toEqual([first,target]);
    expect(p.sources.pending[0]!.field).toBe('/initial/'+list+'/1');
  });
  if (list==='open') continue;
  for (const status of ['absent','unknown'] as const) it('moves the '+list+' review when earlier equipment becomes '+status, async()=>{
    const p = pendingInitial(list);
    checkEngineering(p);
    const after = setInstallation(p,list==='on'?'enable':'beam-D2',status);
    await checkMoved(after,list);
    expect(p.order.initial[list]).toHaveLength(2);
  });
}

it('moves an ordinary reviewed input by identity when an earlier switch is disabled',()=>{
  const p = pendingInitial('on');
  const q = reconnect(p,p.sources.pending[0]!,'stroller');
  const after = setInstallation(q,'enable','absent');
  expect(after.sources.records.find(r=>r.field==='/initial/on/0')?.id).toBe('source-former-switch');
  expect(after.studio.previousFields?.[0]?.id).toBe('source-enable');
});
