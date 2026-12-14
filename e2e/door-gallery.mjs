import { writeFile } from 'node:fs/promises';
import { basename, join, sep } from 'node:path';

// Link to actual Playwright screenshots. Never modify the customer archive.
export async function writeDoorGallery(output, files, sha256) {
  const images = new Map(files.map(item => [basename(item), item.split(sep).map(encodeURIComponent).join('/')]));
  const rows = [];
  for (const id of ['solo-2', 'solo-3', 'artic-3', 'artic-4']) {
    const doors = Array.from({ length: Number(id.at(-1)) }, (_, i) => i + 1);
    for (let mask = 0; mask < 2 ** doors.length; mask++) {
      const open = doors.filter(n => mask & (1 << (n - 1)));
      const cells = ['3d', 'side', 'top'].map(view => {
        const src = images.get(id + '-' + view + '-' + mask + '.png');
        if (!src) return '';
        return '<a href="' + src + '"><img alt="' + id + ' ' + view + ' ' + mask + '" src="' + src + '"></a>';
      });
      if (cells.every(Boolean)) {
        rows.push('<section><h2>' + id + ' · ' + (open.length ? '开门 ' + open.join(', ') : '全部关闭')
          + '</h2>' + cells.join('') + '</section>');
      }
    }
  }
  if (!rows.length) return;
  await writeFile(join(output, 'door-states.html'), `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><title>CV Scenario Studio · 车门画面检查</title>
<style>
body{margin:20px;color:#e9f4ff;background:#090f19;font:14px system-ui;max-width:1920px}
h1{font-size:22px}p{color:#acc5db;overflow-wrap:anywhere}
section{display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin-bottom:12px}
h2{grid-column:1/-1;font-size:14px;margin:0}img{width:100%;display:block}
</style>
<h1>CV Scenario Studio · ${rows.length} / 36 组车门画面</h1>
<p>从左至右为 3D、Side、Top。点击查看原始截图。此页供目视检查，测试结论请查运行记录。</p>
<p>ZIP SHA-256 · ${sha256}</p>
${rows.join('\n')}</html>`);
}
