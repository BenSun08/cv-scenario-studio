import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { test } from 'node:test';
import { mount } from './prototype-harness.mjs';

const html = readFileSync(process.env.PROTOTYPE_HTML || 'deliverables/CV-Scenario-Studio-Offline-Prototype-v4/CV-Scenario-Studio.html', 'utf8');
const reset = app => app.click(app.buttons().find(node => node.props.children?.includes('Demo Reset')));

test('only Wheelchair and Stroller provide boarding; all four provide alighting', () => {
  const app = mount(html);
  const styles = new Set();
  for (const [kind, count] of [['Normal',1],['Wheelchair',2],['Stroller',2],['Priority Area',1]]) {
    reset(app); app.click(app.request(kind));
    const buttons = app.buttons().filter(node => node.props['data-direction']);
    assert.equal(buttons.length, count, kind);
    assert.equal(Boolean(app.trigger('boarding')), count === 2, kind);
    assert.ok(app.trigger('alighting'));
    styles.add(app.trigger('alighting').props.className);
    app.click(app.trigger('alighting'));
    assert.ok(app.outputs().some(value => value.includes('STOP Lamp ON')));
  }
  assert.equal(styles.size, 4);
});

test('both views independently expose each real door image in all eight combinations', () => {
  const app = mount(html);
  for (let mask = 0; mask < 8; mask++) {
    reset(app);
    for (const door of [1,2,3]) if (mask & (1 << (door-1))) app.click(app.byLabel(`Door ${door} CLOSED`));
    for (const view of ['side','top']) {
      const imageRegions = app.matching(node => node.props?.['data-view'] === view && node.props?.['data-door']);
      assert.equal(imageRegions.length, 3, `${view} has 3 separately rendered doors`);
      for (const region of imageRegions) {
        const door = region.props['data-door'];
        const open = Boolean(mask & (1 << (door-1)));
        assert.equal(region.props['data-state'], open ? 'open' : 'closed');
        assert.equal(region.props.hidden, !open);
        assert.ok(region.props.style.clipPath.includes('inset('));
        assert.match(region.props.children.props.src, /^data:image\//);
      }
      const labels = app.matching(node => node.props?.['data-door-label'] && node.props['data-view'] === view);
      assert.equal(labels.length, 3);
      assert.equal(new Set(labels.map(node => node.props.style.left)).size, 3, 'labels at different door positions');
    }
  }
});

test('vehicle images no longer behave as a giant Door 2 toggle', () => {
  const app = mount(html);
  assert.ok(!app.buttons().some(node => /from (side|top) view/.test(node.props['aria-label'] || '')));
  const images = app.matching(node => node.props?.className?.includes('vehicle-art'));
  assert.equal(images.length, 2);
  assert.ok(images.every(node => !node.props.onClick && node.type !== 'button'));
});

test('allowed directions, all doors, selection, resets and output rules remain consistent (48 combinations)', () => {
  for (const [kind,directions] of [['Normal',['alighting']],['Wheelchair',['boarding','alighting']],['Stroller',['boarding','alighting']],['Priority Area',['alighting']]]) {
    for (const direction of directions) for (let mask=0; mask<8; mask++) {
      const app = mount(html); reset(app);
      for (const door of [1,2,3]) if (mask & (1 << (door-1))) app.click(app.byLabel(`Door ${door} CLOSED`));
      app.click(app.request(kind));
      assert.ok(app.outputs().every(value => value.includes('OFF')));
      app.click(app.trigger(direction));
      const values = app.outputs();
      assert.ok(values[0].includes('STOP Lamp ON'));
      assert.ok(values[1].includes(`Buzzer ${mask & 2 ? 'OFF' : 'ON'}`));
      assert.ok(values[2].includes(`Cluster Indication ${kind !== 'Normal' ? 'ON' : 'OFF'}`));
      assert.ok(values[3].includes(`Driver Alert ${kind !== 'Normal' && (mask & 2) ? 'ON' : 'OFF'}`));
      app.click(app.request(kind === 'Normal' ? 'Stroller' : 'Normal'));
      assert.ok(app.outputs().every(value => value.includes('OFF')));
      for (const door of [1,2,3]) assert.ok(app.byLabel(`Door ${door} ${mask & (1 << (door-1)) ? 'OPEN' : 'CLOSED'}`));
    }
  }
});

test('v4 remains self-contained with valid script syntax and embedded raster layers', () => {
  for (const script of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) new vm.Script(script[1]);
  assert.ok(html.indexOf('id="root"') < html.indexOf('V3.createRoot('));
  assert.ok(!/<(?:script|link)[^>]+(?:src|href)=["'](?:https?:|\/)/i.test(html));
  const app=mount(html);
  const images=app.matching(node=>node.type==='img');
  assert.ok(images.length >= 8);
  assert.ok(images.every(node=>/^data:image\/png;base64,/.test(node.props.src)));
});

test('input handler rejects boarding for Normal/Priority even if invoked without the UI', () => {
  for (const kind of ['Normal','Priority Area']) {
    const app=mount(html,{captureCommand:true}); reset(app); app.click(app.request(kind));
    app.pressUnchecked('boarding');
    assert.ok(app.outputs().every(value=>value.includes('OFF')));
    assert.ok(!app.trigger('alighting').props.disabled);
    assert.equal(app.audio.started,0);
    app.pressUnchecked('alighting');
    assert.ok(app.outputs().some(value=>value.includes('STOP Lamp ON')));
  }
});

test('switch and reset still cancel the old sound while preserving door environment', () => {
  const app=mount(html); reset(app); app.click(app.request('Wheelchair'));
  app.click(app.trigger('boarding'));
  assert.equal(app.audio.started,1);
  app.click(app.request('Normal'));
  assert.equal(app.audio.stopped,1);
  assert.ok(app.outputs().every(value=>value.includes('OFF')));
  app.click(app.trigger('alighting'));
  app.click(app.buttons().find(node=>node.props.className==='action-button reset'));
  assert.equal(app.audio.stopped,2);
  for (const door of [1,2,3]) assert.ok(app.byLabel(`Door ${door} CLOSED`));
});
