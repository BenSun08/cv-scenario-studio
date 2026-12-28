import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { parseCustomer } from '@cv/core';
import { runBatch } from '@cv/scenario';
import { profiles } from '../../tools/scale';
import { customerLoad, profileTemplate, runScale } from '../../tools/customer-load';

it('scales a real order on the five independent axes and exercises every action', () => {
  expect(profiles).toHaveLength(13);
  for (const p of profiles) {
    const order = customerLoad(p);
    expect(order.buttons).toHaveLength(p.devices);
    expect(order.rules).toHaveLength(p.rules);
    expect(order.flows).toHaveLength(p.flows);
    expect(order.flows.every(f => f.steps.length === p.steps)).toBe(true);
    if (p.tier === 'small') {
      const rows = runBatch(parseCustomer(order)).flatMap(run => run.rows);
      expect(rows).toHaveLength(100);
      expect(rows.every(row => row.result === 'pass')).toBe(true);
    }
  }
});

it('starts one bounded process per scale profile and preserves sibling results after a failure', () => {
  const invoked: string[][] = [];
  const failures = runScale(profiles, (args, timeout) => {
    invoked.push(args);
    expect(timeout).toBeGreaterThan(0);
    if (args.at(-1) === 'medium-all') throw new Error('Interrupted measurement');
  });
  expect(failures).toEqual(['medium-all']);
  expect(invoked).toEqual(profiles.map(p => ['tools/measure-m3.mjs', '--scale', p.tier + '-' + p.axis]));
});

it('expands only the approved PCM sample, preserves the header and binds the exact script bytes', () => {
  const source = readFileSync('src/assets/buzzer.wav');
  const script = 'const x="data:audio/wav;base64,' + source.toString('base64') + '"';
  const hash = (s: string) => createHash('sha256').update(s).digest('base64');
  const html = "<meta content=\"script-src 'sha256-" + hash(script) + "'\"><script>" + script + '</script>';
  const expanded = profileTemplate(html, 2_000_000);
  const audio = Buffer.from(expanded.split('base64,')[1]!.split('"')[0]!, 'base64');
  expect(audio.length).toBe(2_000_000);
  expect(audio.readUInt32LE(4)).toBe(1_999_992);
  expect(audio.readUInt32LE(40)).toBe(1_999_956);
  expect(audio.subarray(44, source.length)).toEqual(source.subarray(44));
  expect(expanded).toContain(hash(expanded.split('<script>')[1]!.split('</script>')[0]!));
  expect(() => profileTemplate(html.replace(hash(script), 'wrong'), 2_000_000)).toThrow();
  expect(() => profileTemplate(html.replace('audio/wav', 'audio/webm'), 2_000_000)).toThrow();
  expect(() => profileTemplate(html, 50_000_001)).toThrow();
});
