import test from 'node:test';
import assert from 'node:assert/strict';
import { auditDocs, documents } from '../../tools/docs.mjs';

const baseline = documents();
const chapter = 'docs/product/customer-demo/requests.md';
const review = 'docs/qa/2026-12-24-studio-review.md';
const plan = 'docs/planning/plan.md';
const tracker = 'docs/planning/todo.md';
const gallery = 'docs/product/studio/sketches/index.html';

test('the repository documentation is consistent', () => assert.deepEqual(auditDocs(baseline), []));
for (const [file, before, after, error] of [
  ['README.md', '](docs/README.md)', '](docs/missing.md)', 'missing.md'],
  ['README.md', '#download-v010', '#missing-heading', 'missing-heading'],
  [chapter, 'Q6、', '', 'Q6'],
  [chapter, 'Q6、', 'Q6、Q6、', 'Q6'],
  [chapter, '普通乘客下车 | STOP', '未知 | STOP', 'S01'],
  [chapter, 'S02 | 下车', 'S02 | 上车', 'S02'],
  [chapter, 'S13 | 上车', 'S14 | 上车', 'S13'],
  [review, '| R3 ·', '| R4 ·', 'R3'],
  [review, '| AR-02 |', '| AR-22 |', 'AR-02'],
  [review, '| P0-01 ', '| P0-99 ', 'P0-01'],
  [review, '| P1-09 ', '| P1-11 ', 'P1-09'],
  [review, '| TEST-014 |', '| TEST-015 |', 'TEST-014'],
  [plan, '| TEST-015 |', '| TEST-014 |', 'TEST-015'],
  [plan, '| G18 |', '| G19 |', 'G18'],
  [tracker, 'M2-02**　01', 'M2-02**　99', 'M2-99'],
  [tracker, 'M2-02**　01', 'M2-02**　03', 'cycle'],
  [tracker, 'M2-03b**', 'M2-03z**', 'M2-03b'],
  [gallery, 'assets/artic-4-side.png', 'assets/gone.png', 'gone.png'],
  ['README.md', 'npm run build', 'npm run missing', 'missing'],
  ['docs/contributing.md', 'node prototype/export-poc/build.mjs', 'node bad.mjs', 'bad.mjs'],
]) test('rejects ' + file + ' / ' + after, () => {
  const text = baseline.get(file);
  assert.ok(text.includes(before));
  const issues = auditDocs(new Map(baseline).set(file, text.replace(before, after)));
  assert.ok(issues.some(issue => issue.includes(file) && issue.includes(error)), issues.join('\n'));
});
