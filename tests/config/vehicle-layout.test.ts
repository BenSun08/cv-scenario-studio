import { readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import hashes from '../../src/assets/vehicle/hashes.json';
import { layouts } from '../../src/assets/vehicle-layout';

const expected = {
  'solo-2': [[1, 2]],
  'solo-3': [[1, 2, 3]],
  'artic-3': [[1, 2], [3]],
  'artic-4': [[1, 2], [3, 4]],
};

const directory = 'src/assets/vehicle';
it('ships a distinct registered PNG sheet for each body and view', () => {
  const files = readdirSync(directory).filter(f => f.endsWith('.png'));
  expect(files.sort()).toEqual(Object.keys(expected).flatMap(id => [id + '-side.png', id + '-top.png']).sort());
  const actual = Object.fromEntries(files.map(f =>
    [f, createHash('sha256').update(readFileSync(directory + '/' + f)).digest('hex')]));
  expect(new Set(Object.values(actual)).size).toBe(8);
  expect(actual).toEqual(hashes);
});

for (const [layoutId, sections] of Object.entries(expected)) {
  it(layoutId + ' registers the installed doors on both sheets in front-to-back order', () => {
    const layout = layouts.find(x => x.layoutId === layoutId);
    expect(layout).toBeDefined();
    const ids = sections.flat().map(n => 'DOOR_' + n);
    expect(layout!.sections.map(s => s.doors.map(d => d.number))).toEqual(sections);
    expect(layout!.initialDoorStates).toEqual(Object.fromEntries(ids.map(id => [id, 'CLOSED'])));
    const positions = layout!.sections.flatMap(s => s.doors.map(d => d.x));
    for (const view of ['side', 'top'] as const) {
      const sheet = layout!.views[view];
      expect(sheet.file).toBe(layoutId + '-' + view + '.png');
      const bytes = readFileSync(directory + '/' + sheet.file);
      expect(bytes.subarray(1, 4).toString()).toBe('PNG');
      expect(bytes.readUInt32BE(16)).toBe(sheet.width);
      expect(bytes.readUInt32BE(20)).toBe(sheet.height);
      expect(sheet.height).toBe(2 * sheet.cropHeight);
      expect(sheet.doors.map(d => d.id)).toEqual(ids);
      sheet.doors.forEach(({ anchorX, mask }, i) => {
        expect(anchorX).toBeCloseTo((positions[i]! + .5) / (layout!.sections.at(-1)!.end + 1), 4);
        expect(mask.left).toBeGreaterThanOrEqual(i === 0 ? 0 : sheet.doors[i - 1]!.mask.right);
        expect(mask.left).toBeLessThan(anchorX);
        expect(mask.right).toBeGreaterThan(anchorX);
        expect(mask.right).toBeLessThanOrEqual(1);
        expect(mask.top).toBeGreaterThanOrEqual(0);
        expect(mask.bottom).toBeGreaterThan(mask.top);
        expect(mask.bottom).toBeLessThanOrEqual(1);
      });
    }
  });
}
