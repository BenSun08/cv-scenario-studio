import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const path = process.env.PROTOTYPE_HTML || 'deliverables/CV-Scenario-Studio-Offline-Prototype-v3/CV-Scenario-Studio.html';
const html = readFileSync(path, 'utf8');

// Exercise the shipped component's handlers without a browser. This small hook
// harness is not a rendering/layout or React integration test.
function mount() {
  const slots = [];
  let cursor = 0, tree;
  const audio = { started: 0, stopped: 0 };
  const context = {
    window: {},
    i: {
      useState(initial) {
        const index = cursor++;
        if (!(index in slots)) slots[index] = initial;
        return [slots[index], next => { slots[index] = typeof next === 'function' ? next(slots[index]) : next; }];
      },
      useRef(initial) {
        const index = cursor++;
        if (!(index in slots)) slots[index] = { current: initial };
        return slots[index];
      },
      useMemo: fn => fn(), useCallback: fn => fn,
    },
    g: {
      jsx: (type, props) => typeof type === 'function' ? type(props) : { type, props },
      jsxs: (type, props) => typeof type === 'function' ? type(props) : { type, props },
      Fragment: 'fragment',
    },
  };
  for (const icon of ['Q8','n5','k3','u5','V8','B1','Y1','v2','y2','N8','P3','e5','D8','a5','l5','I3','t5']) context[icon] = icon;
  vm.createContext(context);
  const source = 'const ' + html.slice(html.indexOf('G1={'), html.indexOf('V3.createRoot('));
  vm.runInContext(source, context);
  context.U8 = () => {
    audio.started++;
    let cancelled = false;
    return () => { if (!cancelled) audio.stopped++; cancelled = true; };
  };
  const render = () => { cursor = 0; tree = context.f5(); };
  render();
  const all = node => {
    if (Array.isArray(node)) return node.flatMap(value => all(value));
    if (!node || typeof node !== 'object') return [];
    return [node, ...all(node.props?.children)];
  };
  const text = node => {
    if (Array.isArray(node)) return node.map(text).join(' ');
    if (!node || typeof node === 'boolean') return '';
    return typeof node === 'object' ? text(node.props?.children) : String(node);
  };
  const matching = predicate => all(tree).filter(predicate);
  const buttons = () => matching(node => node.type === 'button');
  const click = node => {
    assert.ok(node, 'control exists');
    assert.ok(!node.props.disabled, 'control is enabled');
    node.props.onClick(); render();
  };
  const byLabel = label => buttons().find(node => node.props['aria-label'] === label);
  const request = kind => buttons().find(node => node.props.className?.includes('request-button') && text(node).trim().startsWith(kind));
  const trigger = direction => buttons().find(node => node.props['data-direction'] === direction);
  const outputs = () => matching(node => node.props?.className?.startsWith('output-row')).map(node => text(node));
  return { audio, buttons, click, byLabel, request, trigger, outputs, text: () => text(tree), matching };
}

test('ACTIVE scenario can switch directly; switching clears every output and preserves doors', () => {
  const app = mount();
  app.click(app.request('Normal'));
  assert.match(app.text(), /SELECTED/);
  assert.ok(app.outputs().every(value => value.includes('OFF')));
  assert.ok(app.byLabel('Door 2 OPEN'));
  app.click(app.trigger('alighting'));
  assert.ok(app.outputs().some(value => value.includes('STOP Lamp ON')));
  app.click(app.request('Stroller'));
  assert.ok(app.outputs().every(value => value.includes('OFF')));
});

test('three doors toggle independently and all three logical signals are present', () => {
  const app = mount();
  const doors = app.buttons().filter(node => node.props.className?.split(' ').includes('door-state'));
  assert.equal(doors.length, 3);
  app.click(app.byLabel('Door 1 CLOSED'));
  app.click(app.byLabel('Door 3 CLOSED'));
  assert.ok(app.byLabel('Door 1 OPEN'));
  assert.ok(app.byLabel('Door 2 OPEN'));
  assert.ok(app.byLabel('Door 3 OPEN'));
  for (const door of [1, 2, 3]) assert.ok(app.text().includes(`DOOR_${door}_STATE`));
  assert.ok(app.outputs().some(value => value.includes('Driver Alert ON')));
  app.click(app.byLabel('Door 2 OPEN'));
  assert.ok(app.outputs().some(value => value.includes('Buzzer ON')));
  assert.ok(app.outputs().some(value => value.includes('Driver Alert OFF')));
});

test('each scenario provides two explicitly named, visually distinct boarding/alighting controls', () => {
  const app = mount();
  const styles = new Set();
  for (const kind of ['Normal', 'Wheelchair', 'Stroller', 'Priority Area']) {
    app.click(app.request(kind));
    const boarding = app.trigger('boarding');
    const alighting = app.trigger('alighting');
    assert.ok(boarding && alighting);
    assert.match(boarding.props['aria-label'], new RegExp(kind));
    assert.match(alighting.props['aria-label'], new RegExp(kind));
    styles.add(boarding.props.className);
    assert.notEqual(boarding.props.className, alighting.props.className);
    app.click(boarding);
    assert.match(app.text(), /Boarding request\s+ACTIVE/);
    assert.ok(app.trigger('boarding').props.disabled);
    app.click(app.buttons().find(node => node.props.className === 'action-button reset'));
    app.click(app.trigger('alighting'));
    assert.match(app.text(), /Alighting request\s+ACTIVE/);
  }
  assert.equal(styles.size, 4);
});

test('scenario switch cancels prior sound; selection and non-reactive doors never trigger sound', () => {
  const app = mount();
  app.click(app.byLabel('Door 2 OPEN'));
  assert.equal(app.audio.started, 1);
  app.click(app.request('Stroller'));
  assert.equal(app.audio.stopped, 1);
  assert.equal(app.audio.started, 1);
  app.click(app.byLabel('Door 1 CLOSED'));
  app.click(app.byLabel('Door 3 CLOSED'));
  assert.equal(app.audio.started, 1);
});

test('Demo Reset clears selection and every door, and requires selection before either trigger', () => {
  const app = mount();
  app.click(app.buttons().find(node => node.props.children?.includes('Demo Reset')));
  for (const door of [1, 2, 3]) assert.ok(app.byLabel(`Door ${door} CLOSED`));
  assert.ok(app.trigger('boarding').props.disabled);
  assert.ok(app.trigger('alighting').props.disabled);
  assert.ok(app.outputs().every(value => value.includes('OFF')));
  app.click(app.request('Wheelchair'));
  assert.ok(!app.trigger('boarding').props.disabled);
});

test('all 64 scenario/direction/door combinations retain the Door 2 output rules', () => {
  for (const kind of ['Normal', 'Wheelchair', 'Stroller', 'Priority Area']) {
    for (const direction of ['boarding', 'alighting']) {
      for (let mask = 0; mask < 8; mask++) {
        const app = mount();
        app.click(app.buttons().find(node => node.props.children?.includes('Demo Reset')));
        for (const door of [1, 2, 3]) if (mask & (1 << (door - 1))) app.click(app.byLabel(`Door ${door} CLOSED`));
        app.click(app.request(kind));
        assert.ok(app.outputs().every(value => value.includes('OFF')), 'selection must not activate');
        app.click(app.trigger(direction));
        const values = app.outputs().map(value => value.trim());
        const door2Open = Boolean(mask & 2), special = kind !== 'Normal';
        assert.ok(values[0].includes('STOP Lamp ON'));
        assert.ok(values[1].includes(`Buzzer ${door2Open ? 'OFF' : 'ON'}`));
        assert.ok(values[2].includes(`Cluster Indication ${special ? 'ON' : 'OFF'}`));
        assert.ok(values[3].includes(`Driver Alert ${special && door2Open ? 'ON' : 'OFF'}`));
      }
    }
  }
});

test('reselecting the active scenario is a no-op; Functional Reset preserves all doors', () => {
  const app = mount();
  app.click(app.byLabel('Door 1 CLOSED'));
  app.click(app.byLabel('Door 3 CLOSED'));
  app.click(app.request('Wheelchair'));
  assert.ok(app.outputs().some(value => value.includes('STOP Lamp ON')));
  app.click(app.buttons().find(node => node.props.className === 'action-button reset'));
  assert.ok(app.outputs().every(value => value.includes('OFF')));
  for (const door of [1, 2, 3]) assert.ok(app.byLabel(`Door ${door} OPEN`));
});

test('muting cancels sound without modifying logical outputs and keeps later triggers silent', () => {
  const app = mount();
  app.click(app.byLabel('Door 2 OPEN'));
  const outputs = app.outputs();
  app.click(app.buttons().find(node => node.props.children?.includes('Sound ON')));
  assert.equal(app.audio.stopped, 1);
  assert.deepEqual(app.outputs(), outputs);
  app.click(app.request('Normal'));
  app.click(app.trigger('boarding'));
  assert.equal(app.audio.started, 1);
});

test('offline package executes after root and keeps all images/scripts/styles embedded', () => {
  assert.ok(html.indexOf('id="root"') < html.indexOf('V3.createRoot('));
  assert.equal(/<(?:script|link)[^>]+(?:src|href)=["'](?:https?:|\/)/i.test(html), false);
  const images = [...html.matchAll(/src:["']([^"']+)["']/g)].map(match => match[1]);
  assert.ok([...html.matchAll(/data:image\/[^;]+;base64,/g)].length >= 4);
  assert.ok(images.every(source => source.startsWith('data:image/')));
  for (const script of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) new vm.Script(script[1]);
});
