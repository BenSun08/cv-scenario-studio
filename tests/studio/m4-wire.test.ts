import { afterEach, expect, it, vi } from 'vitest';
import { binary, base64 } from '../../apps/studio/src/workspace';

vi.mock('../../apps/studio/src/native',()=>({desktop:false}));
afterEach(()=>{ vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('limits temporary strings when carrying desktop projects through older webviews',()=>{
  const encode = globalThis.btoa;
  const decode = globalThis.atob;
  let largest = 0;
  vi.stubGlobal('btoa',(value:string)=>{largest=Math.max(largest,value.length);return encode(value);});
  vi.stubGlobal('atob',(value:string)=>{largest=Math.max(largest,value.length);return decode(value);});
  const bytes = Uint8Array.from({length:1_000_003},(_,i)=>i%256);
  for (const n of [0,1,2,3,6143,6144,6145,24575,24576,24577,999999,1000000,1000001]) {
    const view = bytes.subarray(1,n+1);
    const text = base64(view);
    expect(text).toBe(Buffer.from(view).toString('base64'));
    expect(Buffer.compare(binary(text),view)).toBe(0);
  }
  expect(largest).toBeLessThanOrEqual(32768);
});

it('rejects corrupt desktop payloads even at chunk boundaries',()=>{
  for (const data of ['A','/===','!!AA','TQ==TQ==','TQ=='.padStart(32768,'A')+'QUJD'])
    expect(()=>binary(data)).toThrow();
});
