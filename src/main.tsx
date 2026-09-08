import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/app.css';

const root = document.getElementById('root');

if (!root) {
  throw new Error('CV Scenario Studio cannot start: the root element is missing.');
}

createRoot(root).render(
  <StrictMode>
    <main>
      <p className="eyebrow">Customer Demo · M1</p>
      <h1>CV Scenario Studio</h1>
      <p className="intro">A place to explore passenger requests and vehicle responses.</p>
      <section aria-labelledby="status-heading">
        <h2 id="status-heading">Project foundation</h2>
        <p>The application shell is running. Scenario controls will arrive in a later step.</p>
        <p>Next: define and validate the twelve order and passenger bindings.</p>
      </section>
    </main>
  </StrictMode>,
);
