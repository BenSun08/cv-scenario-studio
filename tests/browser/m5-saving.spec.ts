import { expect, test } from '@playwright/test';
import { openEngineering } from '@cv/project';
import { studioResources } from '../../tools/resource-catalog';
import { button, click, create, label } from './m4-workbench';

// Hold only the desktop storage boundary. The editor still encodes the
// actual order, verifies both readbacks and runs its real recovery timer.
test('a save during automatic recovery keeps its own snapshot, close protection and later edits',async({page})=>{
  const log:string[]=[];
  const guards:boolean[]=[];
  const bytes=new Map<string,string>();
  let recovered!:()=>void, saved!:()=>void;
  const recovery=new Promise<void>(done=>{recovered=done;});
  const manual=new Promise<void>(done=>{saved=done;});
  type Action={kind:string;area:string;payload:string;ticket:string;busy:boolean};
  await page.exposeFunction('storageFixture',async(command:string,{action:a}:{action:Action})=>{
    if(command!=='order_library') throw Error(command);
    switch(a.kind){
      case 'describe':return {id:'synthetic',root:'TEST',settings:{version:1,exports:'exports',archive:'archive'}};
      case 'list':return [];
      case 'guard':guards.push(a.busy);return;
      case 'stage':
        log.push(a.area);
        bytes.set(a.area,a.payload);
        return {ticket:a.area,payload:a.payload};
      case 'commit':
        log.push('commit '+a.ticket);
        await (a.ticket==='recovery'?recovery:manual);
        return bytes.get(a.ticket);
      default:throw Error(a.kind);
    }
  });
  await page.addInitScript(()=>{
    if(window===window.top) Object.assign(window,{
      isTauri:true,__TAURI_INTERNALS__:{invoke:(...args:unknown[])=>Reflect.get(window,'storageFixture')(...args)},
    });
  });
  try {
    await create(page);
    await expect.poll(()=>log).toEqual(['recovery','commit recovery']);
    const enable=label(page,'初态 · 乘客自助开门使能');
    await enable.check();
    await expect(button(page,'保存工程')).toBeEnabled();
    await click(page,'保存工程');
    await expect(button(page,'保存工程')).toBeDisabled();
    await expect(button(page,'返回订单库')).toBeDisabled();
    await enable.uncheck();
    expect(log).toEqual(['recovery','commit recovery']);
    recovered();
    await expect.poll(()=>log).toEqual(['recovery','commit recovery','orders','commit orders']);
    await expect(button(page,'返回订单库')).toBeDisabled();
    expect(guards.slice(guards.indexOf(true))).not.toContain(false);
    expect(guards).toContain(true);
    saved();
    await expect(page.getByText('保存成功 · 已回读验证',{exact:true})).toBeVisible();
    await expect(page.getByText('有未保存修改',{exact:true})).toBeVisible();
    await expect(enable).not.toBeChecked();
    await click(page,'撤销');
    await expect(enable).toBeChecked();
    await expect(page.getByText('已保存副本',{exact:true})).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect.poll(()=>guards.at(-1)).toBe(false);
    for(const area of ['recovery','orders']){
      const file=await openEngineering(Buffer.from(bytes.get(area)!,'base64'),studioResources());
      if(file.status==='protected') throw Error(file.issues.join());
      expect(file.project.order.initial.on.includes('enable')).toBe(area==='orders');
    }
  } finally { recovered();saved(); }
});
