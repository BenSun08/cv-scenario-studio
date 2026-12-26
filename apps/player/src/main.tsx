import { createRoot } from 'react-dom/client';
import { secondsLabel } from '@cv/visuals';
const sample = { id: 'DEMO-ARCH-001', outsideMs: 5000 };

document.addEventListener('DOMContentLoaded', () => {
  createRoot(document.querySelector('#root')!).render(
    <main><h1>Player</h1><p>{sample.id}</p><p>{secondsLabel(sample.outsideMs)}</p></main>
  );
});
