const symbols = {
  brand: 'M12 2 2 7v10l10 5 10-5V7L12 2Zm0 20V12m10-5-10 5L2 7m5 2.5 10-5',
  bell: 'M4 17h16l-2-3v-4a6 6 0 0 0-12 0v4l-2 3Zm6 3q2 3 4 0M12 2v2',
  chair: 'M10 4a1.6 1.6 0 1 0 0-.01M9 8l2 6h6l3 6 2-1M10 10h6M7 10a6 6 0 1 0 8 7',
  stroller: 'M2 4h3l4 12h9l4-8H6m8 0V3a7 7 0 0 1 7 5M10 20a1.25 1.25 0 1 0 0-.01M18 20a1.25 1.25 0 1 0 0-.01',
  cane: 'M13 4a1.5 1.5 0 1 0 0-.01M7 12l3-4 4 1 2 4h3M12 9l-2 6-5 6m5-6 3 1 2 5m3-7 1 7',
  door: 'M3 21V4a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v17H3Zm9-18v18M8 8v5m8-5v5',
  pin: 'M12 22s8-8 8-13a8 8 0 1 0-16 0c0 5 8 13 8 13Zm0-10a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  sound: 'M3 9h4l5-5v16l-5-5H3Zm13-1q4 4 0 8m3-11q7 7 0 14',
  muted: 'M3 9h4l5-5v16l-5-5H3Zm13 0 6 6m-6 0 6-6',
  expand: 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  close: 'M5 5l14 14M5 19 19 5',
  reset: 'M4 10a8 8 0 1 1 2 8M4 4v6h6',
  pulse: 'M2 13h5l3-10 4 18 3-11 2 3h3',
  check: 'M4 12l5 5L20 6',
  play: 'M6 4v16l14-8Z',
  playbook: 'M4 5v14M8 6h12M8 12h9M8 18h7',
  loop: 'M3 11V8q0-3 3-3h13l-3-3m3 3-3 3M21 13v3q0 3-3 3H5l3 3m-3-3 3-3',
  alert: 'M2 20h20L12 3 2 20Zm10-10v4m0 3v.1',
  bus: 'M4 18V6q0-3 8-3t8 3v12H4ZM4 7h16M4 13h16M7 16h1m8 0h1M6 19v2m12-2v2M2 9v3m20-3v3',
  power: 'M12 2v10M7 5a9 9 0 1 0 10 0',
  clock: 'M12 3a9 9 0 1 0 .01 0M12 7v5l4 2',
  guide: 'M7 6h14M7 12h14M7 18h14M2 6h1m-1 6h1m-1 6h1',
  log: 'M4 4h16v16H4ZM8 8h8m-8 4h8m-8 4h5',
};
export type IconName = keyof typeof symbols;

export function Icon({ name }: { name: IconName }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="symbol"><path d={symbols[name]} /></svg>;
}
