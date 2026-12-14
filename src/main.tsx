import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { m1Package } from './config/m1-package';
import { assertValidPackage } from './config/validate-package';
import { loadRasterImages } from './assets/raster-images';
import { App } from './visual/App';
import './styles/app.css';

const root = document.getElementById('root');

if (!root) {
  throw new Error('CV Scenario Studio cannot start: the root element is missing.');
}

const app = createRoot(root);
async function start() {
  try {
    const pkg = assertValidPackage(m1Package);
    const images = await loadRasterImages(pkg.layouts);
    app.render(<StrictMode><App pkg={pkg} images={images} /></StrictMode>);
  } catch (error) {
    app.render(<section className="panel" role="alert">
      <h1>CV Scenario Studio · 无法启动</h1>
      <p>演示配置或图像校验失败。请重新解压完整的演示包。</p>
      <pre>{error instanceof Error ? error.message : String(error)}</pre>
    </section>);
  }
}

void start();
