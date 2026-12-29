import { useId } from 'react';
import type { Order, ServiceDoor } from '@cv/core';
import { leaves, shape, type VehicleShape } from './vehicle';
import type { Bus } from './body';
import type { Camera } from './camera';

type Section = VehicleShape['sections'][number];

function Side({ section: s, uid }: { section: Section; uid: string }) {
  const span = s.end - s.start;
  const panes = Math.ceil(span / 1.53);
  return <g>
    <rect x={s.start} y={-3.07} width={span} height={2.78} rx=".15" fill={'url(#' + uid + 'body)'} />
    <rect x={s.start + span * .31} y="-3.23" width={span * .32} height=".2" rx=".08" fill="#bbcbdb" />
    <rect x={s.start} y="-2.84" width={span} height="1.54" rx=".09" fill="#0f2235" />
    {Array.from({ length: panes }, (_, i) => <g key={i} transform={'translate(' + (s.start + i * span / panes) + ' 0)'}>
      <rect x=".04" width={span / panes - .08} y="-2.77" height="1.37" fill={'url(#' + uid + 'glass)'} />
      <path d="M .22 -1.66 L .62 -2.71 h .12 l -.4 1.05 z" fill="#8caac1" opacity=".24" />
      <rect x=".04" y="-2.52" width={span / panes - .08} height=".035" fill="#172d44" />
    </g>)}
    <rect x={s.start} y="-.74" width={span} height=".44" rx=".07" fill="#0867bb" />
    <rect x={s.start + .02} y="-2.9" width={span - .04} height=".055" fill="#249de4" />
    {s.start === 0 && <g>
      <path d="M .3 -2.78 H -.19 v .36" fill="none" stroke="#142b3c" strokeWidth=".07" />
      <rect x="-.255" y="-2.6" width=".18" height=".53" rx=".06" fill="#263d55" />
      <rect x="-.025" y="-.96" width=".17" height=".12" rx=".04" fill="#ffbf3b" />
    </g>}
    {s.wheels.map(x => <g key={x} transform={'translate(' + x + ' -.54)'}>
      <path d="M -.46 -.23 l .56 -.47 h 1.9 l -.55 .47 z" fill="#1078cc" />
      <path d="M 1.67 -.22 l .56 -.47 h .15 l -.55 .47 z" fill="#47d7ff" />
      <circle r=".57" fill="#101c2c" stroke="#90a7bb" strokeWidth=".04" />
      <circle r=".36" fill="#d8e2eb" />
      <circle r=".29" fill="#879fb7" />
      <circle r=".24" fill="none" stroke="#1d3144" strokeDasharray=".08 .07" strokeWidth=".085" />
      <circle r=".14" fill="#29435d" stroke="#e2edf6" strokeWidth=".045" />
    </g>)}
  </g>;
}

function Top({ section: s }: { section: Section }) {
  const span = s.end - s.start;
  return <g>
    <rect x={s.start} y="-1.27" width={span} height="2.54" rx=".18" fill="#b4c7d7" stroke="#264561" strokeWidth=".08" />
    <rect x={s.start + .2} y="-.37" width={span - .4} height=".74" fill="#7c94aa" />
    {[-1, 1].map(side => <g key={side}>
      {Array.from({ length: Math.floor((span - .4) / .8) }, (_, i) => {
        const x = s.start + .66 + i * .8;
        if (side === 1 && s.doors.some(d => Math.abs(x - d.x) < 1.03)) return null;
        return <g key={i} transform={'translate(' + x + ' ' + side * .8 + ')'}>
          <rect x="-.31" y="-.29" width=".6" height=".58" rx=".1" fill="#265e95" />
          <rect x=".15" y="-.29" width=".16" height=".58" rx=".045" fill="#12375b" />
          <rect x="-.28" y="-.2" width=".31" height=".4" rx=".08" fill="#4b94c9" />
        </g>;
      })}
      {s.wheels.map(x => <rect key={x} x={x - .49} y={side * 1.34 - .06} width=".98" height=".12" rx=".048" fill="#162b42" />)}
    </g>)}
  </g>;
}

export function Flat({ order, box, positions, body }: {
  order: { layout: Order['layout']; doors: Pick<ServiceDoor,'kind' | 'direction'>[] };
  box: Camera; positions: number[]; body?: Bus;
}) {
  const uid = useId();
  const bus = body ?? shape(order.layout);
  return <svg aria-hidden="true" viewBox={'0 0 ' + box.width + ' ' + box.height} className="cv-plane">
    <defs>
      <linearGradient id={uid + 'glass'} x2="0" y2="1">
        <stop stopColor="#537490" /><stop offset="1" stopColor="#13273b" />
      </linearGradient>
      <linearGradient id={uid + 'body'} x2="0" y2="1">
        <stop stopColor="#edf6fc" /><stop offset="1" stopColor="#9db1c5" />
      </linearGradient>
    </defs>
    <g transform={'translate(' + (box.width / 2 - box.x) + ' ' + (box.height / 2 + (box.top ? 0 : 1.72)) + ')'}>
      {bus.sections.map(s => box.top ? <Top key={s.start} section={s} /> : <Side section={s} key={s.start} uid={uid} />)}
      {bus.sections.length > 1 && <rect x={bus.sections[0].end} width={bus.sections[1]!.start - bus.sections[0].end} y={box.top ? -1.23 : -2.94} height={box.top ? 2.46 : 2.61}
        fill="#485867" stroke="#a0b3c3" strokeWidth=".09" strokeDasharray=".07 .04" />}
      {bus.openings.map(({ x }, i) => <g key={i} transform={'translate(' + x + ' 0)'}>
        <rect x="-.67" y={box.top ? .48 : -2.79} width="1.34" height={box.top ? .83 : 2.49} fill={box.top ? '#8aa3b8' : '#0a1d30'} />
        <rect x="-.64" y={box.top ? 1.07 : -.48} width="1.28" height=".07" fill="#f5ae30" />
        {!box.top && <path d="M -.5 -.53 V -2.56 H .5 V -.53 M -.51 -.7 H .51" fill="none" stroke="#f6b952" strokeWidth=".036" />}
        {leaves(order.doors[i]!.kind, positions[i]!,
          order.doors[i]!.direction ? order.doors[i]!.direction === 'front' ? -1 : 1 :
            body && order.doors[i]!.kind === 'slide-1' ? body.openings[i]!.side : 1).map(({ x: dx, z, width, angle }, j) => {
          if (box.top) return <g key={j} transform={'translate(' + dx + ' ' + z + ') rotate(' + (-angle * 180 / Math.PI) + ')'}>
            <rect x={-width / 2} y="-.074" width={width} height=".148" fill="#123552" rx=".024" />
            <rect x={-width / 2 + .04} y="-.031" width={width - .08} height=".062" fill="#68d4fe" />
          </g>;
          const w = width * Math.cos(angle) + .071 * Math.abs(Math.sin(angle));
          return <g key={j}>
            <rect x={dx - w / 2} width={w} y="-2.68" height="2.19" fill="#14283c" stroke="#091c2b" strokeWidth=".018" />
            {w > .1 && <rect x={dx - w * .414} width={w * .828} y="-2.6" height="1.92" fill={'url(#' + uid + 'glass)'} />}
            <rect x={dx - w * .42} width={w * .84} y="-1.58" height=".064" fill="#152639" />
            <rect x={dx - .019} y="-1.51" width=".038" height=".32" fill="#e0eaf2" />
          </g>;
        })}
      </g>)}
    </g>
  </svg>;
}
