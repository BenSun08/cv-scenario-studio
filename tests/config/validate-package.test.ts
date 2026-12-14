import { expect, it } from 'vitest';
import { m1Package } from '../../src/config/m1-package';
import { assertValidPackage, validatePackage } from '../../src/config/validate-package';

type Editable<T> = { -readonly [K in keyof T]: Editable<T[K]> };
type Draft = Editable<typeof m1Package>;

const mutations: [string, string, (d: Draft) => void][] = [
  ['ORDER_SET', 'orders', d => { d.orders.pop(); }],
  ['ORDER_SET', 'orders', d => { Reflect.deleteProperty(d, 'orders'); }],
  ['BINDING_SET', 'bindings', d => { Reflect.deleteProperty(d, 'bindings'); }],
  ['LAYOUT_SET', 'layouts', d => { Reflect.deleteProperty(d, 'layouts'); }],
  ['DIRECTIONS', 'directions', d => { Object.assign(d.directions, { Custom: ['boarding'] }); }],
  ['LABEL', 'labels', d => { Reflect.deleteProperty(d, 'labels'); }],
  ['DIRECTIONS', 'directions', d => { Reflect.deleteProperty(d, 'directions'); }],
  ['OUTPUT_MAP', 'bindings[0].closedOutputs', d => { Object.assign(d.bindings[0]!.closedOutputs, { driverRelease: 'OFF' }); }],
  ['RASTER', 'layouts[1].views.top', d => { d.layouts[1]!.views.top.doors[2]!.anchorY = Infinity; }],
  ['SECTIONS', 'layouts[0].sections', d => { d.layouts[0]!.sections[0].doors[0]!.number = 2; }],
  ['ORDER_SET', 'orders', d => { d.orders.push(d.orders[0]!); }],
  ['ORDER_SET', 'orders', d => { d.orders[1]!.id = 'order-a'; }],
  ['LABEL', 'orders[1].displayName', d => { d.orders[1]!.displayName = ' '; }],
  ['ORDER_LINKS', 'orders[0].scenarioBindingIds', d => { d.orders[0]!.scenarioBindingIds.pop(); }],
  ['ORDER_LINKS', 'orders[0].scenarioBindingIds', d => { d.orders[0]!.scenarioBindingIds[1] = 'order-c-stroller'; }],
  ['ORDER_LINKS', 'orders[0].scenarioBindingIds', d => { d.orders[0]!.scenarioBindingIds[1] = 'order-a-normal'; }],
  ['BINDING_SET', 'bindings', d => { d.bindings.pop(); }],
  ['BINDING_SET', 'bindings', d => { d.bindings[0] = d.bindings[1]!; }],
  ['BINDING_ID', 'bindings[0].id', d => { d.bindings[0]!.id = 'order-b-normal'; }],
  ['BINDING_ID', 'bindings[0].id', d => { d.bindings[0]!.orderId = 'order-c'; }],
  ['REQUEST_KIND', 'bindings[0].requestKind', d => { Object.assign(d.bindings[0]!, { requestKind: 'Unknown' }); }],
  ['BINDING_ID', 'bindings[0].id', d => { d.bindings[0]!.requestKind = 'Stroller'; }],
  ['TRIGGER', 'bindings[0].triggerSignalId', d => { d.bindings[0]!.triggerSignalId = 'INPUT_WHEELCHAIR_REQUEST'; }],
  ['RELATED_DOOR', 'bindings[0].relatedDoorId', d => { d.bindings[0]!.relatedDoorId = 'DOOR_1'; }],
  ['RELATED_DOOR', 'bindings[0].relatedDoorId', d => { d.bindings[0]!.relatedDoorId = 'DOOR_4'; }],
  ['DIRECTIONS', 'directions.Normal', d => { d.directions.Normal.push('boarding'); }],
  ['DIRECTIONS', 'directions.Stroller', d => { d.directions.Stroller.pop(); }],
  ['DIRECTIONS', 'directions.Wheelchair', d => { d.directions.Wheelchair[0] = 'alighting'; }],
  ['DIRECTIONS', 'directions.PriorityArea', d => { Object.assign(d.directions, { PriorityArea: ['on'] }); }],
  ['LABEL', 'labels.Wheelchair', d => { d.labels.Wheelchair = ''; }],
  ['LABEL', 'labels.Normal', d => { d.labels.Normal = d.labels.Wheelchair; }],
  ['LABEL', 'orders[0].displayName', d => { d.orders[0]!.displayName = 'Order B'; }],
  ['LABEL', 'layouts[2].displayName', d => { d.layouts[2]!.displayName = '单节三门'; }],
  ['LABEL', 'labels.Normal', d => { Reflect.deleteProperty(d.labels, 'Normal'); }],
  ['OUTPUT_MAP', 'bindings[0].closedOutputs', d => { Reflect.deleteProperty(d.bindings[0]!, 'closedOutputs'); }],
  ['OUTPUT_MAP', 'bindings[0].openOutputs', d => { Object.assign(d.bindings[0]!, { openOutputs: null }); }],
  ['OUTPUT_MAP', 'bindings[0].closedOutputs', d => { Object.assign(d.bindings[0]!.closedOutputs, { buzzer: 1 }); }],
  ['OUTPUT_MAP', 'bindings[0].closedOutputs', d => { d.bindings[0]!.closedOutputs.stopLamp = 'OFF'; }],
  ['OUTPUT_MAP', 'bindings[8].openOutputs', d => { d.bindings[8]!.openOutputs.driverAlert = 'NORMAL_REQUEST'; }],
  ['OUTPUT_MAP', 'bindings[8].closedOutputs', d => { d.bindings[8]!.closedOutputs.clusterIndication = 'NONE'; }],
  ['LAYOUT_SET', 'layouts', d => { d.layouts.pop(); }],
  ['LAYOUT_SET', 'layouts', d => { d.layouts[0] = d.layouts[1]!; }],
  ['LAYOUT_SET', 'layouts', d => { d.layouts.push(d.layouts[0]!); }],
  ['LABEL', 'layouts[1].displayName', d => { d.layouts[1]!.displayName = ''; }],
  ['SECTIONS', 'layouts[2].sections', d => { d.layouts[2]!.sections = d.layouts[1]!.sections; }],
  ['SECTIONS', 'layouts[0].sections', d => { d.layouts[0]!.sections[0].doors.pop(); }],
  ['SECTIONS', 'layouts[3].sections', d => { d.layouts[3]!.sections[1]!.doors[1]!.id = 'DOOR_3'; }],
  ['SECTIONS', 'layouts[1].sections', d => { d.layouts[1]!.sections[0].doors.reverse(); }],
  ['SECTIONS', 'layouts[0].sections', d => { d.layouts[0]!.sections[0].doors[0]!.x = -5; }],
  ['SECTIONS', 'layouts[1].sections', d => { d.layouts[1]!.sections[0].doors[1]!.x = 6.8; }],
  ['DOOR_DEFAULTS', 'layouts[0].initialDoorStates', d => { d.layouts[0]!.initialDoorStates.DOOR_2 = 'OPEN'; }],
  ['DOOR_DEFAULTS', 'layouts[0].initialDoorStates', d => { d.layouts[0]!.initialDoorStates.DOOR_3 = 'CLOSED'; }],
  ['DOOR_DEFAULTS', 'layouts[2].initialDoorStates', d => { delete d.layouts[2]!.initialDoorStates.DOOR_3; }],
  ['RASTER', 'layouts[0].views', d => { Object.assign(d.layouts[0]!.views, { other: d.layouts[0]!.views.top }); }],
  ['RASTER', 'layouts[1].views.side', d => { d.layouts[1]!.views.side.width = 0; }],
  ['RASTER', 'layouts[1].views.side', d => { d.layouts[1]!.views.side.cropHeight = 700; }],
  ['RASTER', 'layouts[2].views.top', d => { Reflect.deleteProperty(d.layouts[2]!.views, 'top'); }],
  ['RASTER', 'layouts[3].views.top', d => { d.layouts[3]!.views.top.file = 'solo-3-top.png'; }],
  ['RASTER', 'layouts[0].views.top', d => { d.layouts[0]!.views.top.doors[1]!.id = 'DOOR_1'; }],
  ['RASTER', 'layouts[1].views.top', d => { d.layouts[1]!.views.top.doors.pop(); }],
  ['RASTER', 'layouts[0].views.side', d => { d.layouts[0]!.views.side.doors[0]!.anchorX = NaN; }],
  ['RASTER', 'layouts[0].views.side', d => { d.layouts[0]!.views.side.doors[0]!.mask.right = 1.1; }],
  ['RASTER', 'layouts[0].views.top', d => { d.layouts[0]!.views.top.doors[0]!.mask.top = .88; }],
];
for (const value of [-1, 0, NaN, Infinity, 3.5, 1499]) {
  mutations.push(['DURATION', 'bindings[0].buzzerDurationMs', d => { d.bindings[0]!.buzzerDurationMs = value; }]);
}

mutations.forEach(([code, path, change], index) => {
  it(`rejects ${code} at ${path} (#${index + 1}) before interaction`, () => {
    const draft = structuredClone(m1Package) as Draft;
    change(draft);
    const issues = validatePackage(draft);
    expect(issues).toContainEqual({ code, path, message: expect.stringMatching(/\S/) });
    expect(() => assertValidPackage(draft)).toThrow(path);
  });
});
