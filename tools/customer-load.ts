import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Customer, DemoStep } from '@cv/core';
import { customerOrder } from './customer-orders';
import { words } from './fleet';
import type { profiles } from './scale';

export type Load = (typeof profiles)[number];

// process.resourceUsage().maxRSS is a process lifetime high-water mark.
// Give each workload a fresh process and retain completed sibling runs.
export function runScale(inputs: Load[], launch: (args: string[], timeout: number) => void) {
  const failures: string[] = [];
  for (const p of inputs) {
    const tag = p.tier + '-' + p.axis;
    try { launch(['tools/measure-m3.mjs', '--scale', tag], 75 * 60 * 1000); }
    catch { failures.push(tag); }
  }
  return failures;
}

// This workload drives the production parser, renderer, rule evaluator,
// observation windows and batch runner. Equipment count means installed
// passenger inputs, in addition to the fixed bus and output channels.
export function customerLoad(p: Load): Customer {
  const order = customerOrder();
  order.id = 'SCALE-' + p.tier + '-' + p.axis;
  const available = [order.buttons[0]!];
  const base = order.buttons.find(b => b.id === 'priority')!;
  for (let i = order.buttons.length; i < p.devices; i++) {
    const id = 'unit-' + i;
    const button = { ...base, id, quantity: 1, u: (i % 10) / 10, height: 620 + (i % 14) * 90,
      name: words('Priority ' + i, '优先区 ' + i) };
    available.push(button);
    order.buttons.push(button);
    order.scenes.find(s => s.id === 'S04')!.buttons.push(id);
  }
  order.rules = Array.from({ length: p.rules }, (_, i) => {
    const b = order.buttons[i % p.devices]!;
    return { id: 'rule-' + i, mode: 'match', priority: i % 20, trigger: 'press', scope: [b.id],
      when: { kind: 'switch', id: 'stroller', on: true },
      hit: [{ kind: 'reject', id: b.group }], miss: [{ kind: 'request', id: b.group }] };
  });
  order.flows = Array.from({ length: p.flows }, (_, f) => ({
    id: 'run-' + f, name: words('Test route ' + f, '测试线路 ' + f), intervalMs: 1500,
    initial: order.initial, related: ['S01', 'S04'],
    steps: Array.from({ length: p.steps }, (_, i): DemoStep => {
      const on = i % 2 === 0;
      const id = 'step-' + f + '-' + i;
      const b = available[Math.floor((f * p.steps + i) / 2) % available.length]!;
      return {
        id, timing: { kind: 'delay', ms: 600 },
        name: on ? b.name : words('Clear requests', '清除请求'),
        command: on ? { kind: 'press', id: b.id } : { kind: 'clear' },
        checks: [{ id: 'goal-' + id, name: on ? words('STOP on', 'STOP 亮') : words('STOP off', 'STOP 灭'),
          expect: { kind: 'state', within: 200, test: { kind: 'light', id: 'driver', on } } }],
      };
    }),
  }));
  return order;
}

// Only for pressure tests. Repeat the repository's own PCM data in the
// original audio slot and update just its exact script digest. No extra
// code, user-controlled input, remote request or permissive CSP is added.
export function profileTemplate(html: string, bytes: number) {
  assert.ok([2_000_000, 10_000_000, 50_000_000].includes(bytes));
  const wav = readFileSync('src/assets/buzzer.wav');
  assert.equal(wav.subarray(36, 40).toString(), 'data');
  assert.equal(wav.readUInt32LE(40), wav.length - 44);
  const uri = 'data:audio/wav;base64,' + wav.toString('base64');
  const script = html.match(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/i)?.[1];
  assert.ok(script && script.split(uri).length === 2);
  const digest = (content: string) => "'sha256-" + createHash('sha256').update(content).digest('base64') + "'";
  const before = digest(script);
  assert.equal(html.split(before).length, 2);
  const wave = Buffer.alloc(bytes);
  wav.copy(wave, 0, 0, 44);
  wave.fill(wav.subarray(44), 44);
  wave.writeUInt32LE(bytes - 8, 4);
  wave.writeUInt32LE(bytes - 44, 40);
  const after = script.replace(uri, 'data:audio/wav;base64,' + wave.toString('base64'));
  return html.replace(script, () => after).replace(before, digest(after));
}
