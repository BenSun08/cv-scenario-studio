import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import JSZip from 'jszip';
import { example, freeze, withDelay } from '@cv/project';
import { sample, report, type Sample } from './measurement';
import { bytesFor, exercise, profiles, workload, type Model } from './scale';

const hash = (value: Buffer | string) => createHash('sha256').update(value).digest('hex');

async function pack(model: Model, resource: Buffer) {
  const data = JSON.stringify(model);
  const manifest = { rows: hash(data), resource: hash(resource) };
  const zip = new JSZip();
  const date = new Date('2026-01-01T00:00:00Z');
  zip.file('workload.json', data, { date });
  zip.file('data.bin', resource, { date });
  zip.file('manifest.json', JSON.stringify(manifest), { date });
  return zip.generateAsync({ type: 'nodebuffer', compression: 'STORE' });
}

// Only called on locally generated, bounded benchmark data. Never use this
// routine on an imported archive. This is not a supported project format.
async function unpack(file: string, expected: string, signal: AbortSignal) {
  const content = await readFile(file, { signal });
  assert.equal(hash(content), expected);
  const zip = await JSZip.loadAsync(content, { checkCRC32: true });
  const manifest = JSON.parse(await zip.file('manifest.json')!.async('string'));
  const rows = await zip.file('workload.json')!.async('string');
  const payload = await zip.file('data.bin')!.async('nodebuffer');
  assert.equal(hash(rows), manifest.rows);
  assert.equal(hash(payload), manifest.resource);
  const model = JSON.parse(rows) as Model;
  assert.equal(payload.length, model.bytes);
  return { model, payload };
}

export async function profile(index: number) {
  const p = profiles[index]!;
  const model = workload(p);
  const resource = bytesFor(p);
  const seed = await pack(model, resource);
  const digest = hash(seed);
  const temp = await mkdtemp(join(tmpdir(), 'm2-'));
  const path = join(temp, '分档.zip');
  const save: Sample[] = [], open: Sample[] = [], batch: Sample[] = [];
  const initial = process.cpuUsage();
  let output: ReturnType<typeof exercise> | undefined;
  try {
    await writeFile(path, seed, { flag: 'wx' });
    for (let i = 0; i < 20; i++) {
      open.push(await sample(signal => unpack(path, digest, signal)));
      if (!open.at(-1)?.ok) break;
      batch.push(await sample(() => {
        const observed = exercise(model);
        assert.equal(observed.decisions, p.flows * p.steps);
        assert.equal(observed.differences, 0);
        if (output) assert.deepEqual(observed, output);
        output = observed;
      }));
      if (!batch.at(-1)?.ok) break;
      save.push(await sample(async signal => {
        const data = await pack(model, resource);
        signal.throwIfAborted();
        await writeFile(path, data, { signal });
        await unpack(path, digest, signal);
      }));
      if (!save.at(-1)?.ok) break;
    }
  } finally {
    await unlink(path);
    await rmdir(temp);
  }
  const { user, system } = process.cpuUsage(initial);
  return {
    input: p, digest, zipBytes: seed.length, factsPerBatch: output?.facts,
    cpuMs: (user + system) / 1000, nodePeakRssBytes: process.resourceUsage().maxRSS * 1024,
    operations: [report('open', open), report('batch', batch), report('save', save)],
  };
}

export async function demo() {
  const template = await readFile('apps/player/dist/template.html', 'utf8');
  const source = await readFile('tests/fixtures/m2/demo-v2-3s.cvproj');
  const project = withDelay(example(), 3000);
  const candidate = await freeze(project, template);
  assert.equal(candidate.source, hash(source));
  assert.equal(candidate.checks[0]!.row.actual, 3000);
  assert.equal(candidate.checks[0]!.row.expected, 5000);
  return {
    order: project.order.id, projectBytes: source.length, projectHash: candidate.source,
    htmlBytes: Buffer.byteLength(candidate.html), htmlHash: candidate.challenge.digest,
  };
}
