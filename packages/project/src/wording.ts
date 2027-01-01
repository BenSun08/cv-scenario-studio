import type { Caption, Customer, Words } from '@cv/core';
import type { StudioProject } from './engineering';
import type { EngineeringGraph } from './exchange-map';
import { changedName, storeWords, wordingSchema, wordKey, type Wording } from './wording-contract';

const pair=(zh:string,en:string):Words=>({zh,en});
const both=(n:number)=>pair(String(n),String(n));
const points={
  pole:pair('车内扶手','Interior rail'), wall:pair('车内侧墙','Interior wall'),
  body:pair('车外车身','Exterior body'), leaf:pair('车外门板','Exterior door panel'),
};
const indicators={
  bell:pair('下车请求','Stop request'), chair:pair('轮椅','Wheelchair'),
  stroller:pair('婴儿车','Stroller'), cane:pair('优先区','Priority'), driver:pair('司机区 STOP 灯','Driver’s STOP light'),
};
export const phraseBook=[
  pair('婴儿车','Stroller'),pair('轮椅','Wheelchair'),pair('按下 STOP','Press STOP'),
  pair('请先开启自助开门','Enable passenger door buttons first'),
  pair('第 {door} 号门 · {mount}','Door {door} · {mount}'),
  pair('等待 {delay} 毫秒','Wait {delay} ms'),pair('观察 {within} 毫秒','Observe for {within} ms'),
  pair('实际持续时间与 {ms} 毫秒不符','Duration differs from {ms} ms'),
];
type Params=Record<string,Words>;
type Slot={owner:string;field:Wording['field'];area:string;label:string;template:Words;params:Params;context:unknown;
  flow?:string|undefined;step?:string|undefined;missing?:boolean|undefined};
export type WordRow=Slot & {key:string;words:Words;resolved:Words;source:string;issues:string[];tips:string[];custom:boolean};
const tokens=(s:string)=>[...s.matchAll(/\{([a-zA-Z]+)\}/g)].map(m=>m[1]!).sort();
const stamp=(slot:Slot,words:Words)=>JSON.stringify([slot.owner,slot.field,slot.template,slot.params,slot.context,words],
  (_,v:unknown)=>v && typeof v==='object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0)):v);

function checkPair(slot:Slot,words:Words) {
  const {params,template}=slot;
  const issues:string[]=[], tips:string[]=[];
  if (!words.zh.trim()) issues.push('缺中文');
  if (!words.en.trim()) issues.push('缺英文');
  if (slot.missing) issues.push('引用失效');
  const left=tokens(words.zh),right=tokens(words.en);
  const expand=(lang:keyof Words)=>words[lang].replace(/\{([a-zA-Z]+)\}/g,(match,k:string)=>
    Object.hasOwn(params,k)?params[k]![lang]:match).trim();
  const resolved={en:expand('en'),zh:expand('zh')};
  const numbers=(s:string)=>(s.normalize('NFKC').match(/\d+(?:\.\d+)?/g)??[]).map(Number).sort().join();
  if(words!==template && words.zh && words.en && numbers(words.zh)!==numbers(words.en))
    issues.push('两侧数值不同，请使用共同参数');
  if(left.join()!==right.join() || tokens(template.zh).some(k=>!left.includes(k)) ||
      /[{}]/.test(resolved.en+resolved.zh)) issues.push('动态参数不一致或缺少引用');
  if(resolved.en.length>512 || resolved.zh.length>512) issues.push('参数展开后超过 512 字');
  // Physical markings are shared across languages. A translated action
  // can refer to a stop request without quoting a literal marking.
  const stop=(s:string)=>/\bSTOP\b/.test(s);
  const marked=stop(template.en)&&stop(template.zh);
  if((marked || (slot.area==='设备'||slot.area==='反馈') &&
    [template.en,template.zh,words.en,words.zh].some(stop)) &&
    ![words.zh,words.en].every(stop)) issues.push('印字不符 · 两侧均须保留 STOP');
  if(/婴儿车/.test(words.zh) && !/\bstroller\b/i.test(words.en)) tips.push('术语建议 · Stroller');
  if(/轮椅/.test(words.zh) && !/\bwheelchair\b/i.test(words.en)) tips.push('术语建议 · Wheelchair');
  return {resolved,issues,tips};
}

// A caption may instruct the user to enable *or* disable a switch. Bind
// its approval to the predicates that actually render that reason, not
// unrelated timing controls on the same door.
function switchUses({groups,policies}:EngineeringGraph['rules']) {
  const uses=new Map<string,string[]>();
  const add=(id:string,role:string)=>{
    const list=uses.get(id)??[];
    list.push(role);
    uses.set(id,list);
  };
  for(const g of groups) for(const r of g.requires) add(r.id,'request:'+g.id+':'+r.on);
  for(const p of policies) {
    for(const id of p.holds) add(id,'hold:'+p.door);
    for(const source of ['manual','inside','outside'] as const) {
      const policy=p[source];
      for(const r of policy.requires) add(r.id,p.door+':'+source+':open:'+r.on);
      for(const r of policy.close?.requires??[]) add(r.id,p.door+':'+source+':close:'+r.on);
    }
  }
  return uses;
}

function slots(p:EngineeringGraph,add:(slot:Slot)=>void) {
  const {order,vehicle,devices,scenarios,rules}=p;
  const {jointMm,sections}=vehicle.body;
  const length=both((jointMm+sections.reduce((a,s)=>a+s.lengthMm,0))/1000);
  const labels=new Map(p.translations.entries.map(t=>[t.owner,t]));
  const source=(owner:string,fallback:Words)=>labels.get(owner)?.override??fallback;
  add({owner:order.id,area:'车型',field:'name',label:'车型说明',template:source(order.id,order.model),
    params:{length},context:vehicle.layout});
  add({owner:order.id,area:'条件',field:'permission',label:'规则拒绝原因',
    template:pair('当前条件下不可用','Unavailable in these conditions'),params:{},context:rules.logic});
  const mounts=new Map(vehicle.mounts.map(m=>[m.id,m]));
  const doors=new Map(vehicle.doors.map((d,i)=>[d.id,{number:i+1,...d}]));
  const context=new Map<string,unknown>();
  for(const b of devices.buttons) {
    const m=mounts.get(b.mountId);
    const d=m && doors.get(m.door);
    const description=[b.name,b.symbol,b.service,b.type,b.material,m,d];
    context.set(b.id,description);
    const common={owner:b.id,label:b.name.zh,context:description,missing:!d || !!m?.leaf && !d.leaves.some(l=>l.id===m.leaf)};
    const params:Params=m && d?{door:both(d.number),mount:points[m.mount],height:both(m.height)}:{};
    add({...common,area:'设备',field:'name',template:source(b.id,b.name),params});
    const side=!vehicle.layout.startsWith('artic')?pair('',''):d?.section==='rear'?pair('后厢 · ','Rear · '):pair('前厢 · ','Front · ');
    add({...common,area:'位置',field:'location',template:pair(side.zh+'{door} 号门 · {mount}',side.en+'Door {door} · {mount}'),params});
  }
  const uses=switchUses(rules);
  for(const s of devices.switches) {
    const row={owner:s.id,area:'条件',label:s.name.zh,context:s,params:{},template:source(s.id,s.name)};
    add({...row,field:'name'});
    add({...row,field:'permission',label:s.name.zh+' · 许可原因',context:[s,uses.get(s.id)?.sort()??[]]});
    context.set(s.id,s);
  }
  for(const c of devices.channels)
    add({owner:c.id,area:'反馈',field:'feedback',label:indicators[c.icon].zh,template:indicators[c.icon],context:c,params:{}});
  for(const s of scenarios.scenes)
    add({owner:s.id,area:'场景',field:'name',label:s.name.zh,template:source(s.id,s.name),params:{},
      context:[s.name,s.buttons.map(id=>[id,context.get(id)])],missing:s.buttons.some(id=>!context.has(id))});
  for(const g of rules.groups)
    add({owner:g.id,area:'请求',field:'name',label:g.name.zh,template:source(g.id,g.name),
      context:[g.name,g.requires,g.operate],params:g.whenOpenMs?{ms:both(g.whenOpenMs)}:{}});
  for(const f of scenarios.flows) {
    const base={owner:f.id,flow:f.id,label:f.name.zh,area:'流程',params:{interval:both(f.intervalMs)},context:[f.name,f.related]};
    add({...base,field:'name',template:source(f.id,f.name)});
    add({...base,field:'initial',label:f.name.zh+' · 初态',template:pair('起始条件','Initial conditions'),context:f.initial,params:{}});
    for(const [i,s] of f.steps.entries()) {
      const a=s.command,t=s.timing;
      const target=a && 'id' in a?a.id:'';
      const ref=context.get(target)??doors.get(target);
      const parent={flow:f.id,step:s.id,label:f.name.zh+' · '+(i+1)+' · '};
      const row={...parent,owner:s.id,label:parent.label+s.name.zh,area:'步骤',context:[s.name,t,a,ref],missing:!!target&&!ref};
      const params:Params=t.kind==='delay'?{delay:both(t.ms)}:{stable:both(t.stableMs),limit:both(t.limitMs)};
      add({...row,field:'name',template:source(s.id,s.name),params});
      if(t.kind==='wait') add({...row,field:'timeout',area:'超时',template:pair('等待 {limit} 毫秒后超时','Timed out after {limit} ms'),params});
      for(const c of s.checks) {
        const e=c.expect;
        const params:Params={within:both(e.within)};
        if(e.kind==='duration') Object.assign(params,{ms:both(e.ms),tolerance:both(e.tolerance)});
        if(e.kind==='count') params.count=both(e.count);
        const entry={...parent,owner:c.id,label:parent.label+c.name.zh,params,context:[c.name,e,a,ref]};
        add({...entry,area:'预期',field:'name',template:source(c.id,c.name)});
        add({...entry,area:'差异',field:'difference',template:pair('与预期不符','Response differs')});
      }
    }
  }
}

export function wordCatalog(p:EngineeringGraph) {
  const changes=new Map((p.studio?.wording??[]).map(r=>[wordKey(r),r]));
  const legacy=new Map(p.translations.entries.map(r=>[r.owner,r]));
  const rows:WordRow[]=[];
  const pending=new Set(p.sources.records.filter(r=>r.state==='pending').map(r=>r.owner));
  function visit(slot:Slot) {
    const key=wordKey(slot);
    const item=changes.get(key);
    changes.delete(key);
    const words=item?.words??slot.template;
    const checked=checkPair(slot,words);
    if (pending.has(slot.owner)) checked.issues.push('关联来源待核对');
    if(item && !item.basis) checked.issues.push('双语待核对');
    else if(item && item.basis!==stamp(slot,words)) checked.issues.push('引用已变更，待核对');
    const base=slot.field==='name' && legacy.get(slot.owner)?.override?'原工程覆盖':'离线模板';
    const source=item?({manual:'人工覆盖',phrase:'离线短语',editor:'原对象编辑'})[item.source]:base;
    rows.push({...slot,key,words,...checked,source,custom:!!item});
  }
  slots(p,visit);
  // Disabled scenes keep their original wording and review basis. Recheck
  // that basis against the actual representatives when enabled again.
  for(const {id} of p.studio?.inactiveScenes??[]) changes.delete(wordKey({owner:id,field:'name'}));
  // A delay has no waiting limit. Keep the text on the step just like
  // a disabled scene, without suppressing errors for deleted owners.
  if(changes.size) for(const f of p.scenarios.flows) for(const s of f.steps)
    if(s.timing.kind==='delay') changes.delete(wordKey({owner:s.id,field:'timeout'}));
  for(const [key,r] of changes) {
    rows.push({...r,key,area:'失效引用',label:r.owner,template:r.words,params:{},context:null,missing:true,
      resolved:r.words,issues:['引用失效'],tips:[],source:'保留原文',custom:true});
  }
  return rows;
}

export function editWording(p:StudioProject,key:string,input:Words,mode:'draft'|'confirm'|'phrase') {
  const slot=wordCatalog(p).find(r=>r.key===key);
  if(!slot || slot.missing) throw Error('先修复文案引用');
  const words={zh:input.zh.trim(),en:input.en.trim()};
  const {issues}=checkPair(slot,words);
  if(mode==='confirm' && issues.length) throw Error(issues.join(' · '));
  const old=p.studio.wording?.find(r=>wordKey(r)===key);
  const phrase=mode==='phrase' || old?.source==='phrase' && old.words.zh===words.zh && old.words.en===words.en;
  const row=wordingSchema.parse({owner:slot.owner,field:slot.field,words,source:phrase?'phrase':'manual',
    basis:mode==='confirm'?stamp(slot,words):null});
  const q=structuredClone(p);
  storeWords(q,row);
  return q;
}

export function resetWording(p:StudioProject,key:string) {
  const q=structuredClone(p);
  q.studio.wording=q.studio.wording?.filter(r=>wordKey(r)!==key);
  if(!q.studio.wording?.length) delete q.studio.wording;
  return q;
}

// Called after the legacy project has passed its original bilingual checks.
// Neither engineering notes nor unselected text may enter the player.
export function applyWording(p:EngineeringGraph,customer:Customer,rows:WordRow[]) {
  const visible=new Set(customer.flows.map(f=>f.id));
  const names=new Map<string,{name:Words}>();
  for(const o of [...customer.buttons,...customer.switches,...customer.groups,...customer.scenes,...customer.flows]) names.set(o.id,o);
  for(const f of customer.flows) for(const s of f.steps) {
    names.set(s.id,s);
    for(const c of s.checks) names.set(c.id,c);
  }
  const captions:Caption[]=[];
  for(const row of rows) {
    if(row.flow && !visible.has(row.flow)) continue;
    if(row.issues.length) throw Error(row.label+' · '+row.issues.join(' · '));
    if(!row.custom) continue;
    if(row.field!=='name') captions.push({owner:row.owner,field:row.field,words:row.resolved});
    else if(row.owner===p.order.id) customer.model=row.resolved;
    else {
      const owner=names.get(row.owner);
      if(!owner) throw Error('文案引用失效 · '+row.label);
      owner.name=row.resolved;
    }
  }
  if(captions.length) customer.captions=captions;
}

export function trackSequenceWords(q:StudioProject,old:Map<string,Words>,current:Map<string,Words>) {
  for(const [owner,before] of old) {
    const next=current.get(owner);
    if(next) changedName(q,owner,before,next);
  }
  if(q.studio.wording) q.studio.wording=q.studio.wording.filter(r=>!old.has(r.owner)||current.has(r.owner));
}
