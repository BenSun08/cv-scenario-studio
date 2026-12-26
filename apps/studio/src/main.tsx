import { createRoot } from 'react-dom/client';
import { secondsLabel } from '@cv/visuals';
import { sample } from '@cv/project';

document.addEventListener('DOMContentLoaded', () => {
  createRoot(document.querySelector('#root')!).render(
    <main><h1>Studio</h1><p>{sample.id}</p><p>{secondsLabel(sample.outsideMs)}</p></main>
  );
});
