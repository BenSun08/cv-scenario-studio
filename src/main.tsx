import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './visual/App';
import './styles/app.css';

const root = document.getElementById('root');

if (!root) {
  throw new Error('CV Scenario Studio cannot start: the root element is missing.');
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
