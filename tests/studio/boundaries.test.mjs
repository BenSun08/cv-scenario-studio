import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectSource } from '../../tools/boundaries.mjs';

const player = 'apps/player/src/main.tsx';
const core = 'packages/core/src/clock.ts';
for (const [file, source, dependency] of [
  [core, 'const info = window.navigator.language', 'window'],
  [core, 'export const tick = () => Date.now()', 'Date'],
  [core, 'export const now = globalThis.performance.now()', 'globalThis'],
  [core, 'import {readFile} from "node:fs"', 'node:fs'],
  [player, 'export {load} from "@cv/project"', '@cv/project'],
  [player, 'import("@cv/scenario/record")', '@cv/scenario/record'],
  [player, 'import "../../../packages/project/src/io.ts"', '../../../packages/project/src/io.ts'],
  [player, 'import {invoke} from "@tauri-apps/api/core"', '@tauri-apps/api/core'],
  [player, 'import(x)', 'dynamic'],
  ['packages/scenario/src/index.ts', "export * from './record'", './record'],
]) test(file + ' rejects ' + dependency, () => {
  assert.throws(() => inspectSource(file, source), err => {
    assert.match(err.message, new RegExp(file));
    assert.ok(err.message.includes(dependency), err.message);
    return true;
  });
});

test('ordinary data and comments do not create dependencies', () => {
  inspectSource(core, '/* window */ export const text = "document";');
  inspectSource(player, 'import {run} from "@cv/scenario";');
});
