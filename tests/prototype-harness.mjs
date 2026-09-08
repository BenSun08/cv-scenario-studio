import vm from 'node:vm';
import assert from 'node:assert/strict';

export function mount(html, { captureCommand = false } = {}) {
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
  let source = 'const ' + html.slice(html.indexOf('G1={'), html.indexOf('V3.createRoot('));
  // Test-only access to the shipped input handler; no probe enters the artifact.
  if (captureCommand) source = source.replace('const doorStates =', 'globalThis.__press = Wl; const doorStates =');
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
  const pressUnchecked = direction => { assert.ok(captureCommand); context.__press(direction); render(); };
  return { audio, buttons, click, byLabel, request, trigger, outputs, text: () => text(tree), matching, pressUnchecked };
}
