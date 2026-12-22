import React from 'react'
import {Icon} from '../../src/visual/Icon.tsx'
const icons={
 bell:'M18.3 9a6.3 6.3 0 0 0-12.6 0c0 6-2.6 6-2.6 8h17.8c0-2-2.6-2-2.6-8M10 20q2 2.6 4 0M12 1v1',
 cane:'M14 4a1.8 1.8 0 1 1-3.6 0A1.8 1.8 0 1 1 14 4ZM5 12l3-4 3-1.2 3.2 5 3.6-.3M11 7l-2.1 6.1 4.1 2.6 1 5M9 13l-1.6 4L4 21m12-8q0-2 1.7-2t1.6 2v8',
 expand:'M8 3H3v5m13-5h5v5M8 21H3v-5m13 5h5v-5',
 compact:'M3 8h5V3m8 0v5h5M3 16h5v5m13-5h-5v5',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 pin:'M19 10c0 5-7 12-7 12s-7-7-7-12a7 7 0 0 1 14 0Zm-4 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
 hand:'M8 12V4a1.5 1.5 0 0 1 3 0v7-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7q0 7-7 7-4 0-6-3L2 12q1-3 3-1l3 3Z',
 cursor:'M4 3 20 11 13 13 11 20 4 3Zm9 10 7 7',
 pulse:'M2 12h5l3-9 4 18 3-9h5',
 play:'M6 4 20 12 6 20Z',pause:'M7 4h3v16H7zM15 4h3v16h-3z',
 list:'M4 5h.1M4 12h.1M4 19h.1M9 5h12M9 12h12M9 19h12',
 loop:'M18 2l3 3-3 3m3-3H7a4 4 0 0 0-4 4v2m3 11-3-3 3-3m-3 3h14a4 4 0 0 0 4-4v-2',
 close:'M6 6l12 12M6 18 18 6',signal:'M3 6v12M21 6v12M9 3v18m6-18v18',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v6l3 2',
 arrow:'M3 12h18m-6-6 6 6-6 6',
 error:'M12 3 2 21h20L12 3ZM12 9v5m0 3v.1'
}
export function I({n,s=17}){
 return icons[n]?<svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[n]}/></svg>:<Icon name={n} size={s}/>
}
export function Keycap({pic,mount='rail',light}){
 return <div className={'photo '+mount+' '+light}>
  <div className="shell"><span className="bezel"><span className="cap">
   {pic==='stop'?<b>STOP</b>:pic==='combo'?<span className="combo"><I n="chair"/><I n="stroller"/></span>:<I n={pic}/>}
  </span></span></div>
 </div>
}
