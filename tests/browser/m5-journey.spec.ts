import { test, expect } from '@playwright/test';
import { configureDoor, configurePower, doorSettings, previewOrder } from '@cv/project';
import { verify } from '../studio/m5-orders';
import { url } from './m4-workbench';
import { alignFront, buildHarbor, rehearseGuide } from '../../tools/harbor-journey';
import { checkHarbor } from '../../tools/m5-order-check';

test('M5-15 builds HARBOR-518 in a blank editor, reopens the downloaded order and compares the M3 operator trajectories',async({page})=>{
  test.setTimeout(100000);
  const {project,bytes}=await buildHarbor(page,url);
  expect(project.scenarios.flows).toHaveLength(0);
  const result=checkHarbor(project,'template');
  expect(result.routes.map(r=>r.current.trace.now)).toEqual([7400,10600,10200,2600]);
  const aligned=await alignFront(page,url,bytes);
  const checked=checkHarbor(aligned.project);
  expect(checked.baseline).toBe('7eb9a9852b8b7102a39370032b3ad2b8661d909f');
  expect(checked.routes.every(r=>r.m3Sha256.length===64)).toBe(true);
  expect(checked.branches.map(b=>b.observed)).toEqual([true,true]);
  expect(checked.routes.reduce((sum,r)=>sum+r.current.trace.events.length,0)).toBe(96);
  // These settings are outside the four original M3 trajectories.
  // Keep the saved order intact while checking each independent omission.
  const p=aligned.project;
  const inside=doorSettings(p,'D3');
  inside.inside.close!.ms=6700;
  const control=doorSettings(p,'D2');
  control.takeover=[];
  for (const [name,changed] of [
    ['power',configurePower(p,[{kind:'waiting',id:'open-out3',clock:'continue',resume:'check'}])],
    ['inside',configureDoor(p,'D3',inside)],
    ['takeover',configureDoor(p,'D2',control)],
  ] as const) {
    const copy=verify(changed);
    expect(()=>previewOrder(copy)).not.toThrow();
    expect(()=>checkHarbor(copy)).toThrow('HARBOR '+name);
  }
  await rehearseGuide(page,url,aligned.bytes,checked);
  expect(aligned.project.scenarios.flows).toHaveLength(0);
});
