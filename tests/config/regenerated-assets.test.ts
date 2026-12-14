import { expect, it, vi } from 'vitest';
import { layouts } from '../../src/assets/vehicle-layout';
import { validateVehicleLayout } from '../../src/config/validate-package';

// Simulate re-exporting after a source mistake. The snapshot and the package agree
// with each other, so the independent geometric bounds must still reject them.
const { regenerated } = vi.hoisted(() => ({ regenerated: [] as unknown[] }));
vi.mock('../../src/assets/vehicle/registration.json', () => ({ default: regenerated }));

type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> };
type Draft = Mutable<(typeof layouts)[number]>;
const cases: [string, string, (layout: Draft) => void][] = [
  ['anchor off the frame', 'views.top', l => { l.views.top.doors[0]!.anchorY = 1.91; }],
  ['anchor over another door', 'views.side', l => { l.views.side.doors[2]!.anchorX = l.views.side.doors[0]!.anchorX; }],
  ['mask outside crop', 'views.side', l => { l.views.side.doors[0]!.mask.top = -.1; }],
  ['mask at wrong end of bus', 'views.top', l => { l.views.top.doors[2]!.mask.left = .1; }],
  ['flat mask', 'views.top', l => { l.views.top.doors[1]!.mask.bottom = l.views.top.doors[1]!.mask.top; }],
  ['missing aperture', 'views.top', l => { l.views.top.doors.pop(); }],
  ['duplicate door', 'views.side', l => { l.views.side.doors[2]!.id = 'DOOR_1'; }],
  ['empty source', 'views.side', l => { l.views.side.width = 0; }],
  ['invalid crop', 'views.top', l => { l.views.top.cropHeight = 1.5; }],
  ['one row only', 'views.top', l => { l.views.top.height = l.views.top.cropHeight; }],
  ['wrong file', 'views.top', l => { l.views.top.file = 'solo-2-top.png'; }],
  ['door extends beyond section', 'sections', l => { l.sections[0].doors[0]!.x = .1; }],
  ['duplicate doorway number', 'sections', l => { l.sections[0].doors[1]!.number = 1; }],
  ['overlapping doors', 'sections', l => { l.sections[0].doors[2]!.x = 6.5; }],
  ['missing joint', 'sections', l => { l.sections[1]!.start = 9.5; }],
];

it.each(cases)('rejects %s even if the new manifest matches', (name, path, change) => {
  const draft = structuredClone(layouts[name === 'missing joint' ? 3 : 1]!) as Draft;
  change(draft);
  regenerated.splice(0, regenerated.length, structuredClone(draft));
  expect(validateVehicleLayout(draft)).toContainEqual(expect.objectContaining({ path: 'layout.' + path }));
});
