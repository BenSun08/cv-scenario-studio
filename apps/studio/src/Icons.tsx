const paths = {
  file: 'M5 3h9l5 5v13H5z M14 3v6h5 M8 13h7m-7 4h7',
  save: 'M4 3h13l4 4v14H3V3h1 M8 3v6h8V3 M7 21v-8h10v8',
  open: 'M4 20H2V5h7l2 3h9v3M4 20l3-9h15l-3 9z',
  close: 'M6 6l12 12M6 18L18 6',
  redo: 'M15 5l5 5-5 5M20 10H9c-4 0-6 3-6 8',
  undo: 'M9 5l-5 5 5 5M4 10h11c4 0 6 3 6 8',
  play: 'M6 4L20 12 6 20Z',
  pause: 'M7 4v16M17 4v16',
  fast: 'M2 5l9 7-9 7z M12 5l9 7-9 7z',
  retry: 'M4 11a8 8 0 1 1 1 6M4 5v6h6',
  door: 'M4 21V3h16v18M12 3v18M2 21h20M9 11v3m6-3v3',
  bus: 'M4 18V6q0-3 8-3t8 3v12H4zM4 12h16M7 15h1m8 0h1M6 18v3m12-3v3M4 6h16',
  dot: 'M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0 M9 12a3 3 0 1 1 6 0 3 3 0 1 1-6 0',
  view: 'M2 12Q12 -3 22 12 12 27 2 12Z M9 12a3 3 0 1 1 6 0 3 3 0 1 1-6 0',
  clock: 'M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0M12 6v6l4 2',
  check: 'M4 12l5 5L20 6',
  signal: 'M2 12h4l3-7 5 14 3-7h5',
  arrow: 'M3 12h17m-7-7 7 7-7 7',
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
};

export function Icon({ name, size = 17 }: { name: keyof typeof paths; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"
    fill={name === 'play' ? 'currentColor' : 'none'} stroke="currentColor"
    strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}
