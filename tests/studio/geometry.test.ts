import { expect, test } from 'vitest';
import type { Door, Order } from '@cv/core';
import { example } from '@cv/project';
import { shape, leaves, anchor } from '@cv/visuals';

for (const layout of ['solo-2', 'solo-3', 'artic-3', 'artic-4'] as Order['layout'][]) {
  test(layout + ' keeps one opening per door and separate local positions per section', () => {
    const bus = shape(layout);
    expect(bus.openings).toHaveLength(Number(layout.at(-1)));
    expect(bus.sections.length).toBe(layout.startsWith('artic') ? 2 : 1);
    for (const door of bus.openings) {
      const section = bus.sections[door.section]!;
      expect(section.start + door.localX).toBeCloseTo(door.x);
      expect(door.x - .68).toBeGreaterThan(section.start);
      expect(door.x + .68).toBeLessThan(section.end);
    }
  });
}

for (const kind of ['swing-1', 'swing-2', 'slide-1', 'slide-2'] as Door['kind'][]) {
  test(kind + ' uses a rigid leaf pose, a moving button and a fixed body point', () => {
    const order = example().order;
    const door = { ...order.doors[1]!, kind };
    const start = leaves(kind, 0);
    const end = leaves(kind, 1);
    expect(start.length).toBe(Number(kind.at(-1)));
    expect(start.reduce((width, leaf) => width + leaf.width, 0)).toBeCloseTo(1.22);
    expect(start[0]!.width).toBe(end[0]!.width);
    expect(Math.abs(end[0]!.x)).toBeGreaterThan(.55);
    for (const amount of [0, .1, .5, 1]) {
      const leaf = leaves(kind, amount)[0]!;
      const point = anchor(door, order.buttons[0]!, amount);
      expect(Math.hypot(point.x - leaf.x, point.z - leaf.z)).toBeCloseTo(.09);
      expect(anchor(door, order.buttons[1]!, amount)).toEqual(anchor(door, order.buttons[1]!, 0));
    }
    if (kind.startsWith('swing')) {
      expect(end[0]!.z).toBeLessThan(start[0]!.z);
      expect(Math.abs(end[0]!.angle)).toBeCloseTo(Math.PI / 2);
    } else {
      expect(end[0]!.z).toBeGreaterThan(start[0]!.z);
      expect(leaves(kind, .1)[0]!.x).toBe(start[0]!.x);
      expect(end[0]!.angle).toBe(0);
    }
  });
}
