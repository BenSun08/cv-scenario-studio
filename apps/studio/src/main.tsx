import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { secondsLabel } from '@cv/visuals';
import { sample } from '@cv/project';
import { desktop, probeWorkspace } from './native';

function Studio() {
  const [result, setResult] = useState('');
  return <main>
    <h1>CV Scenario Studio</h1>
    <p>{sample.id}</p>
    <p>2 号门 · 车外延时 {secondsLabel(sample.outsideMs)}</p>
    {desktop && <button onClick={() => probeWorkspace().then(setResult, e => setResult(String(e)))}>
      检查工作区
    </button>}
    <output>{result}</output>
  </main>;
}

document.addEventListener('DOMContentLoaded', () => {
  createRoot(document.querySelector('#root')!).render(<Studio />);
});
