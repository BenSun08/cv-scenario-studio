import type { RasterSheet, View } from '../assets/vehicle-layout.ts';
import registeredLayouts from '../assets/vehicle/registration.json' with { type: 'json' };
import type { DoorId, LayoutId, Indication, M1Package, Order, OrderScenarioBinding, OutputState, RequestKind, VehicleLayout } from '../domain/types.ts';

export interface ValidationIssue {
  readonly code: string;
  readonly path: string;
  readonly message: string;
}

const installed: Record<LayoutId, DoorId[][]> = {
  'solo-2': [['DOOR_1', 'DOOR_2']],
  'solo-3': [['DOOR_1', 'DOOR_2', 'DOOR_3']],
  'artic-3': [['DOOR_1', 'DOOR_2'], ['DOOR_3']],
  'artic-4': [['DOOR_1', 'DOOR_2'], ['DOOR_3', 'DOOR_4']],
};

const orderIds = ['order-a', 'order-b', 'order-c'];
const codes: Record<RequestKind, Indication> = {
  Normal: 'NORMAL', Wheelchair: 'WHEELCHAIR', Stroller: 'STROLLER', PriorityArea: 'PRIORITY_AREA',
};
const kinds = Object.keys(codes) as RequestKind[];
const suffixes = ['normal', 'wheelchair', 'stroller', 'priority-area'];
const bindingIds = (order: string) => suffixes.map(s => order + '-' + s);

function exactSet(actual: readonly string[], expected: readonly string[]) {
  return actual.length === expected.length && expected.every(id => actual.includes(id));
}

const names: Record<LayoutId, string> = {
  'solo-2': '单节两门', 'solo-3': '单节三门', 'artic-3': '两节三门', 'artic-4': '两节四门',
};
const labels: Record<RequestKind, string> = {
  Normal: '普通乘客 / Normal', Wheelchair: '轮椅 / Wheelchair',
  Stroller: '婴儿车 / Stroller', PriorityArea: '优先区 / Priority Area',
};

function validSections(layout: VehicleLayout) {
  const expected = installed[layout.layoutId];
  if (!Array.isArray(layout.sections) || layout.sections.length !== expected.length) return false;
  let number = 0;
  let end = 0;
  for (const [index, section] of layout.sections.entries()) {
    if (!section || !Number.isFinite(section.start) || !Number.isFinite(section.end) ||
        (index === 0 ? section.start !== 0 : section.start <= end) || section.end <= section.start ||
        !Array.isArray(section.doors) || section.doors.length !== expected[index]!.length ||
        !Array.isArray(section.wheels) || !section.wheels.length) return false;
    end = section.end;
    let previousEdge = section.start;
    for (const [i, door] of section.doors.entries()) {
      if (!door || door.id !== expected[index]![i] || door.number !== ++number ||
          !Number.isFinite(door.x) || door.x - .68 < previousEdge || door.x + .68 > end) return false;
      for (const wheel of section.wheels) {
        if (!Number.isFinite(wheel) || wheel <= section.start || wheel >= end || Math.abs(wheel - door.x) < 1.34) return false;
      }
      previousEdge = door.x + .68;
    }
  }
  return true;
}

function validSheet(layout: VehicleLayout, view: View, sheet: RasterSheet) {
  if (!sheet || sheet.file !== layout.layoutId + '-' + view + '.png' ||
      !Number.isInteger(sheet.width) || !Number.isInteger(sheet.cropHeight) ||
      sheet.width <= 0 || sheet.cropHeight <= 0 || sheet.height !== sheet.cropHeight * 2) return false;
  const span = layout.sections.at(-1)!.end + 1;
  const doors = layout.sections.flatMap(s => s.doors);
  if (!Array.isArray(sheet.doors) || sheet.doors.length !== doors.length) return false;
  let previousRight = 0;
  for (const [i, region] of sheet.doors.entries()) {
    const door = doors[i]!;
    if (!region || region.id !== door.id || !region.mask) return false;
    const { anchorX, anchorY, mask: { left, right, top, bottom } } = region;
    const center = (door.x + .5) / span;
    if (![anchorX, anchorY, left, right, top, bottom].every(n => Number.isFinite(n) && n >= 0 && n <= 1) ||
        Math.abs(anchorX - center) * sheet.width > .5 || left < previousRight ||
        left > center - .68 / span || right < center + .68 / span || top >= bottom ||
        (view === 'side' ? anchorY > top : anchorY < .8)) return false;
    previousRight = right;
  }
  return true;
}

// Fixed geometry and crop coordinates belong to the source sheets, including their order.
// Compare the bundled data to the approved registration, independent of object key order.
function sameRegistration(actual: unknown, expected: unknown): boolean {
  if (actual === expected) return true;
  if (!actual || !expected || typeof actual !== 'object' || typeof expected !== 'object') return false;
  if (Array.isArray(actual) !== Array.isArray(expected)) return false;
  if (Array.isArray(actual) && actual.length !== (expected as unknown[]).length) return false;
  return Object.keys(actual).length === Object.keys(expected).length &&
    Object.entries(expected).every(([key, value]) =>
      Object.hasOwn(actual, key) && sameRegistration(Reflect.get(actual, key), value));
}

export function validateVehicleLayout(layout: VehicleLayout, path = 'layout'): readonly ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const fixed = registeredLayouts.find(l => l.layoutId === layout?.layoutId);
  if (!fixed) return [{ code: 'LAYOUT_SET', path, message: 'Choose a supported vehicle ID.' }];
  if (layout.displayName !== names[layout.layoutId]) {
    issues.push({ code: 'LABEL', path: path + '.displayName', message: 'Supply a vehicle name.' });
  }
  const validBody = validSections(layout);
  if (!validBody || !sameRegistration(layout.sections, fixed.sections)) {
    issues.push({ code: 'SECTIONS', path: path + '.sections', message: 'Restore the registered sections, wheels and door positions.' });
  }
  const expected = installed[layout.layoutId].flat();
  if (!exactSet(Object.keys(layout.initialDoorStates ?? {}), expected) ||
      expected.some(id => layout.initialDoorStates[id] !== 'CLOSED')) {
    issues.push({ code: 'DOOR_DEFAULTS', path: path + '.initialDoorStates', message: 'Close exactly the installed doors.' });
  }
  if (!exactSet(Object.keys(layout.views ?? {}), ['side', 'top'])) {
    issues.push({ code: 'RASTER', path: path + '.views', message: 'Provide exactly Side and Top.' });
  }
  for (const view of ['side', 'top'] as const) {
    if (!sameRegistration(layout.views?.[view], fixed.views[view]) ||
        (validBody && !validSheet(layout, view, layout.views[view]))) {
      issues.push({ code: 'RASTER', path: path + '.views.' + view, message: 'Restore the matching source, crop, masks and anchors.' });
    }
  }
  return issues;
}

function validOutputs(map: OutputState, order: string, code: Indication, closed: boolean) {
  return !!map && exactSet(Object.keys(map), ['stopLamp', 'buzzer', 'clusterIndication', 'driverAlert']) &&
    map.stopLamp === 'ON' && map.buzzer === (closed ? 'ON' : 'OFF') &&
    map.clusterIndication === (order === 'order-a' ? 'NONE' : code) &&
    map.driverAlert === (closed && order === 'order-c' ? code + '_REQUEST' : 'NONE');
}

export function validatePackage(pkg: M1Package): readonly ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const issue = (code: string, path: string, message: string) => issues.push({ code, path, message });
  const orders: readonly Order[] = Array.isArray(pkg.orders) ? pkg.orders : [];
  const bindings: readonly OrderScenarioBinding[] = Array.isArray(pkg.bindings) ? pkg.bindings : [];
  const layouts: readonly VehicleLayout[] = Array.isArray(pkg.layouts) ? pkg.layouts : [];
  if (!exactSet(orders.map(o => o?.id), orderIds)) issue('ORDER_SET', 'orders', 'Supply Orders A, B and C exactly once.');
  if (!exactSet(bindings.map(b => b?.id), orderIds.flatMap(bindingIds))) {
    issue('BINDING_SET', 'bindings', 'Supply all twelve unique order and passenger bindings.');
  }
  if (!exactSet(layouts.map(l => l?.layoutId), Object.keys(installed))) {
    issue('LAYOUT_SET', 'layouts', 'Supply each of the four vehicle layouts once.');
  }
  layouts.forEach((l, i) => issues.push(...validateVehicleLayout(l, `layouts[${i}]`)));
  if (!exactSet(Object.keys(pkg.labels ?? {}), kinds)) issue('LABEL', 'labels', 'Label exactly four passenger types.');
  if (!exactSet(Object.keys(pkg.directions ?? {}), kinds)) issue('DIRECTIONS', 'directions', 'Define exactly four passenger types.');
  for (const kind of kinds) {
    if (pkg.labels?.[kind] !== labels[kind]) issue('LABEL', 'labels.' + kind, 'Supply a bilingual passenger label.');
    const dirs = pkg.directions?.[kind];
    const expected = kind === 'Wheelchair' || kind === 'Stroller' ? ['boarding', 'alighting'] : ['alighting'];
    if (!Array.isArray(dirs) || dirs.length !== expected.length || expected.some((d, i) => dirs[i] !== d)) {
      issue('DIRECTIONS', 'directions.' + kind, 'Required actions: ' + expected.join(', '));
    }
  }
  orders.forEach((o, i) => {
    if (!o) return;
    const path = `orders[${i}]`;
    if (o.displayName !== 'Order ' + String(o.id).slice(-1).toUpperCase()) issue('LABEL', path + '.displayName', 'Supply an order name.');
    if (!Array.isArray(o.scenarioBindingIds) || !exactSet(o.scenarioBindingIds, bindingIds(o.id))) {
      issue('ORDER_LINKS', path + '.scenarioBindingIds', 'Reference each of this order’s four bindings once.');
    }
  });
  bindings.forEach((b, i) => {
    if (!b) return;
    const path = `bindings[${i}].`;
    const kind: RequestKind = b.requestKind;
    if (!kinds.includes(kind)) {
      issue('REQUEST_KIND', path + 'requestKind', 'Choose a supported passenger type.');
      return;
    }
    if (!orderIds.includes(b.orderId) || b.id !== b.orderId + '-' + suffixes[kinds.indexOf(kind)]) {
      issue('BINDING_ID', path + 'id', 'Match the binding ID to its order and passenger type.');
    }
    if (b.triggerSignalId !== 'INPUT_' + codes[kind] + '_REQUEST') {
      issue('TRIGGER', path + 'triggerSignalId', 'Use the passenger’s request signal.');
    }
    if (b.relatedDoorId !== 'DOOR_2' || layouts.some(l => !Object.hasOwn(l?.initialDoorStates ?? {}, 'DOOR_2'))) {
      issue('RELATED_DOOR', path + 'relatedDoorId', 'Use Door 2 on every layout.');
    }
    if (b.buzzerDurationMs !== 1500) issue('DURATION', path + 'buzzerDurationMs', 'Use 1500 ms.');
    for (const key of ['closedOutputs', 'openOutputs'] as const) {
      if (!validOutputs(b[key], b.orderId, codes[kind], key === 'closedOutputs')) {
        issue('OUTPUT_MAP', path + key, 'Restore all four outputs according to REQ-04.');
      }
    }
  });
  return issues;
}

export function assertValidPackage(pkg: M1Package): M1Package {
  const issues = validatePackage(pkg);
  if (issues.length) throw new Error(issues.map(i => `[${i.code}] ${i.path} — ${i.message}`).join('\n'));
  return pkg;
}
