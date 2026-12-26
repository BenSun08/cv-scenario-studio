import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { posix as path } from 'node:path';
import { pathToFileURL } from 'node:url';

const tracker = 'docs/planning/todo.md';
const plan = 'docs/planning/plan.md';
const review = 'docs/qa/2026-12-24-studio-review.md';
const interview = 'docs/research/2026-12-22-customer-demo.md';
const chapter = 'docs/product/customer-demo/requests.md';
const sketches = 'docs/product/studio/sketches/';
const series = (prefix, count, width = 2, start = 1) =>
  Array.from({ length: count }, (_, i) => prefix + String(i + start).padStart(width, '0'));

export function documents() {
  const files = ['README.md', 'CHANGELOG.md', 'AGENTS.md', 'package.json'];
  for (const dir of ['docs', 'prototype', 'deliverables/m1', 'src/assets']) {
    for (const file of readdirSync(dir, { recursive: true })) {
      const key = path.join(dir, file.replaceAll('\\', '/'));
      if (key.endsWith('.md') || (key.startsWith(sketches) && key.endsWith('.html'))) files.push(key);
    }
  }
  return new Map(files.map(file => [file, readFileSync(file, 'utf8')]));
}

function headings(text) {
  const ids = new Set();
  for (const [, title] of text.matchAll(/^#{1,6} +(.+)$/gm)) {
    const base = title.trim().toLowerCase().replace(/[^\p{L}\p{N}_\p{M} -]/gu, '').replaceAll(' ', '-');
    let id = base;
    for (let i = 1; ids.has(id); i++) id = base + '-' + i;
    ids.add(id);
  }
  return ids;
}

function checkTasks(source, errors) {
  const counts = [16, 26, 18, 15, 15, 15, 18];
  const children = {
    'M2-03': 3, 'M2-08': 3, 'M2-10': 3, 'M2-11': 3, 'M3-10': 2,
    'M3-16': 3, 'M3-19': 3, 'M3-25': 3, 'M4-09': 3, 'M5-07': 3,
    'M6-12': 3, 'M7-08': 3, 'M7-09': 2, 'M7-13': 5, 'M7-15': 3, 'M8-03': 2,
  };
  const tasks = new Map();
  const actual = [];
  const report = issue => errors.push(tracker + ': ' + issue);
  for (const [, indent, id, prereq] of source.matchAll(/^( *)- \[[x ]\] \*\*(M\d-\d{2}[a-z]?)\*\*　([^·\n]*)/gm)) {
    actual.push(id);
    if (indent) continue;
    const start = id.endsWith('-01');
    const expected = id === 'M2-01' ? '计划获准实施' : 'M' + (Number(id[1]) - 1) + ' 交接';
    if (start && prereq.trim() !== expected) report(id + ' missing handoff ' + expected);
    tasks.set(id, start ? [] : prereq.trim().split(',').map(n => id.slice(0, 3) + n));
  }
  const expected = counts.flatMap((count, i) => series('M' + (i + 2) + '-', count))
    .flatMap(id => [id, ...Array.from({ length: children[id] ?? 0 }, (_, j) => id + String.fromCharCode(97 + j))]);
  expected.forEach((id, index) => { if (actual[index] !== id) report('expected ' + id + ', found ' + actual[index]); });
  if (actual.length !== expected.length || tasks.size !== 123) report('task count');
  if (!/^### M4-00 /m.test(source) || !source.includes('**最终交接**')) report('handoff');
  const done = new Set();
  function visit(id, seen) {
    if (done.has(id)) return;
    if (seen.includes(id)) return report('cycle ' + [...seen, id].join(' -> '));
    if (!tasks.has(id)) return report('unknown prerequisite ' + id);
    for (const previous of tasks.get(id)) visit(previous, [...seen, id]);
    done.add(id);
  }
  for (const id of tasks.keys()) visit(id, []);
  return new Set([...expected, 'M4-00']);
}

export function auditDocs(files) {
  const errors = [];
  const scripts = JSON.parse(files.get('package.json')).scripts;
  const anchors = new Map();
  const tasks = checkTasks(files.get(tracker), errors);
  const verifySet = (file, actual, expected) => {
    for (const id of new Set([...expected, ...actual])) {
      const count = actual.filter(value => value === id).length;
      if (count !== 1 || !expected.includes(id)) errors.push(file + ': ' + id + ' count ' + count);
    }
  };
  const questions = [];
  const ids = new Set();
  for (const [file, expected] of [
    [review, [...series('R', 3, 1), ...series('AR-', 8), ...series('P0-', 8), 'P1-09', ...series('TEST-', 14, 3)]],
    [plan, [...series('TEST-', 6, 3, 15), ...series('G', 18)]],
  ]) {
    const definitions = file === plan ? files.get(file).split('### 补充回归用例').at(-1) : files.get(file);
    const rows = [...definitions.matchAll(/^\| ((?:R|AR-|P\d-|TEST-|G)\d+) /gm)].map(m => m[1]);
    verifySet(file, rows, expected);
    for (const id of expected) ids.add(id);
  }
  for (const [file, text] of files) {
    const isSketch = file.startsWith(sketches);
    if (!isSketch && !file.endsWith('.md')) continue;
    const check = (ref, index, from = path.dirname(file)) => {
      if (/^(?:https?:|mailto:|data:)/.test(ref)) return;
      const [relative, anchor] = decodeURIComponent(ref).split('#');
      const target = relative ? path.join(from, relative.split('?')[0]) : file;
      const fail = () => errors.push(file + ':' + (text.slice(0, index).split('\n').length) + ' invalid ' + ref);
      if (target.startsWith('../') || (!files.has(target) && !existsSync(target))) return fail();
      if (anchor && target.endsWith('.md')) {
        if (!anchors.has(target)) anchors.set(target, headings(files.get(target) ?? readFileSync(target, 'utf8')));
        if (!anchors.get(target).has(anchor)) fail();
      }
    };
    if (isSketch) {
      for (const match of text.matchAll(/(?:src|href)=["']([^"']+)["']|(?:url\(["']?|["'])(assets\/[\w.-]+)/g))
        if (!match[1]?.startsWith('${img[')) check(match[1] ?? match[2], match.index);
      continue;
    }
    for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) check(m[1], m.index);
    for (const m of text.matchAll(/\bnpm(?:\.cmd)? run ([\w:-]+)/g))
      if (!Object.hasOwn(scripts, m[1])) errors.push(file + ': unknown npm run ' + m[1]);
    for (const m of text.matchAll(/\bnode (?:--test )?((?:[\w./-]+\.[cm]?js *)+)/g))
      for (const script of m[1].trim().split(/ +/)) check(script, m.index, '.');
    if (file.startsWith('docs/product/customer-demo/') && !file.endsWith('PRD.md')) {
      for (const [line] of text.matchAll(/^##+ .+$/gm))
        questions.push(...(line.match(/Q\d+/g) ?? []).map(id => ({ id, file })));
    }
    if (/^docs\/(?:architecture|planning|product|qa)\//.test(file)) {
      for (const [id] of text.matchAll(/(?<![\w-])(?:AR-\d+|P[01]-\d+|TEST-\d+|G\d{2}|M[2-8]-\d{2}[a-z]?)(?!\w)/g)) {
        if (!ids.has(id) && !tasks.has(id)) errors.push(file + ': unknown ' + id);
      }
    }
  }
  const expectedQuestions = series('Q', 72, 1);
  verifySet(interview, [...files.get(interview).matchAll(/^\| (?:\*\*)?(Q\d+)\b/gm)].map(m => m[1]), expectedQuestions);
  verifySet([...new Set(questions.map(q => q.file))].join(', '), questions.map(q => q.id), expectedQuestions);
  const rows = file => files.get(file).split('\n').filter(line => /^\| S\d+ /.test(line))
    .map(line => line.split('|').slice(1, -1).map(cell => cell.trim()));
  const scenarios = series('S', 13);
  const groups = new Map();
  for (const [, group, members] of files.get(interview).matchAll(/^\| (下车|上车|自助开门) \| (S\d+.*) \|$/gm))
    for (const id of members.split('、')) groups.set(id, group);
  const baseline = rows(interview);
  const requests = rows(chapter);
  for (const [file, data] of [[interview, baseline], [chapter, requests]]) verifySet(file, data.map(r => r[0]), scenarios);
  for (const [id, group, ...cells] of requests) {
    const source = baseline.find(r => r[0] === id)?.slice(1).map(value =>
      value.replace('或轮椅与婴儿车组合', '或组合').replace('可按订单配置', '按订单可配'));
    if (group !== groups.get(id) || JSON.stringify(cells) !== JSON.stringify(source))
      errors.push(chapter + ': ' + id + ' differs from ' + interview);
  }
  return errors;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = documents();
  const errors = auditDocs(files);
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  } else {
    console.log(files.size + ' inputs checked including Q1–72, S01–13, review and plan IDs, tasks, links, commands and sketches');
  }
}
