import type { VehicleLayout } from '../domain/types';

export function Profile({ layout }: { layout: VehicleLayout }) {
  return <svg aria-hidden="true" viewBox="-.2 -.2 18.4 3.95">
    {layout.sections.map(({ start, end, wheels, doors: positions }) => <g key={start}>
      <rect x={start} y=".2" width={end - start} height="2.88" rx=".23" fill="currentColor"/>
      <rect x={start + .12} y=".57" width={end - start - .24} height="1.39" rx=".11" fill="#182e44"/>
      <rect x={start + .1} y="2.43" width={end - start - .2} height=".39" fill="#167ac7"/>
      {Array.from({ length: Math.floor((end - start) / 1.5) }, (_, i) =>
        <rect key={i} x={start + (i + 1) * 1.45} y=".56" width=".072" height="1.44" fill="currentColor"/>)}
      {wheels.map(x => <g key={x}>
        <circle cx={x} cy="3" r=".59" fill="#09131e" stroke="currentColor" strokeWidth=".075"/>
        <circle cx={x} cy="3" r=".29" fill="currentColor"/>
      </g>)}
      {positions.map(({ number, x }) => <g key={number}>
        <rect x={x - .65} y=".54" width="1.3" height="2.56" fill="#081520"
          stroke="currentColor" strokeWidth=".08" />
        {[-1, 1].map(s => <rect key={s} x={x + s * .29 - .232}
          y=".68" width=".464" height="2.22" fill="#417299"/>)}
      </g>)}
    </g>)}
    {layout.sections[1] && Array.from({ length: 6 }, (_, i) =>
      <rect key={i} x={layout.sections[0].end + .05 + i * .18} y=".31" width=".11" height="2.67" fill="#819ab5"/>)}
  </svg>;
}
