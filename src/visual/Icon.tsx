const paths = {
  logo: 'M12 2 2 7l10 5 10-5-10-5ZM2 7v10l10 5 10-5V7M12 12v10M7 9.5 17 4.5',
  bus: 'M5 17h14M4 16V5q0-3 8-3t8 3v11q0 2-2 2H6q-2 0-2-2ZM4 11h16M4 6h16M7 14h1m8 0h1M6 18v3m12-3v3M2 7v4m20-4v4',
  door: 'M3 21V4q0-2 2-2h14q2 0 2 2v17ZM12 2v19M6.5 6v7m11-7v7',
  open: 'M2 21V3h20v18ZM6 3v18M18 3v18M8 12h8m-6-2-2 2 2 2m4-4 2 2-2 2',
  reset: 'M3 4v6h6M3 10a9 9 0 1 1 1 7',
  focus: 'M3 8V4h4m10 0h4v4M3 16v4h4m10 0h4v-4M8 12h8m-4-4v8',
  top: 'M3 9l9-6 9 6-9 6-9-6Zm0 5 9 6 9-6',
  side: 'M2 5h20v13H2zM2 11h20M7 5v13M17 5v13',
  minus: 'M5 12h14',
  plus: 'M5 12h14M12 5v14',
  mouse: 'M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0ZM12 6v4',
  orbit: 'M7 7C-3 9-1 17 12 17s15-8 5-10M8 13l4 4-4 4M12 3v8',
  gauge: 'M3 18a10 10 0 1 1 18 0ZM12 14l5-6M5 12h1m6-7v2m6 5h1M11 15a1 1 0 1 1 2 0',
  person: 'M9 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0ZM5 21v-4a7 7 0 0 1 14 0v4Z',
  chair: 'M9 4a2 2 0 1 0 4 0 2 2 0 1 0-4 0Zm1 4 1 6h6l3 6 2-1M11 10h5m-9 1a6 6 0 1 0 8 6',
  stroller: 'M2 3h3l3 11h10l3-6H7M12 8V2a8 6 0 0 1 8 6M6 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0Zm10 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z',
  priority: 'M5 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0ZM3 21v-5a5 5 0 0 1 10 0v5M18 4l1.5 3 3 .5-2.3 2.3.6 3.2-2.8-1.6-2.8 1.6.6-3.2-2.3-2.3 3-.5Z',
  sound: 'M3 9h4l5-4v14l-5-4H3ZM16 8a5 5 0 0 1 0 8M19 5a9 9 0 0 1 0 14',
  muted: 'M3 9h4l5-4v14l-5-4H3ZM16 9l6 6m0-6-6 6',
  alert: 'M5 17h14l-1-3V9a6 6 0 0 0-12 0v5ZM10 20q2 3 4 0M12 2v1',
  stop: 'M8 2h8l6 6v8l-6 6H8l-6-6V8ZM8 12h8',
  code: 'M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  chevron: 'M6 9l6 6 6-6',
  up: 'M12 20V4m-6 6 6-6 6 6',
  down: 'M12 4v16m-6-6 6 6 6-6',
  right: 'M9 6l6 6-6 6',
  left: 'M15 6l-6 6 6 6',
  info: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0Zm9 4v-5m0-3v.1',
  check: 'M4 12l5 5 11-11',
};

export function Icon({ name, size = 20 }: { name: keyof typeof paths; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>;
}
