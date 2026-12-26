import { parseProject, type Project } from './project';

// The oracle and the controls are deliberately authored separately.
export function example(): Project {
  return parseProject({
    projectId: 'M2-EXAMPLE', revision: 0, parent: null,
    source: { ref: 'fixture-ref', version: 'v1', verified: true },
    capabilities: ['timed-door', 'stop-merge', 'bilingual'],
    resources: 'm2-bus-1', selected: ['flow-out'], notes: 'ENGINEERING ONLY',
    verification: { id: 'internal-case', buttonId: 'stop', expectedRings: 1 },
    order: {
      id: 'DEMO-ARCH-001', engine: 'm2.1', layout: 'solo-3',
      doors: [
        { id: 'D1', kind: 'swing-1', sensor: false, openingMs: 2000, closingMs: 3000, outsideMs: null, insideMs: null },
        { id: 'D2', kind: 'slide-2', sensor: true, openingMs: 1400, closingMs: 3000, outsideMs: 5000, insideMs: 7000 },
        { id: 'D3', kind: 'swing-2', sensor: true, openingMs: 1400, closingMs: 3000, outsideMs: 5000, insideMs: null },
      ],
      buttons: [
        { id: 'outside', doorId: 'D2', mount: 'leaf', label: 'label-out' },
        { id: 'inside', doorId: 'D2', mount: 'body', label: 'label-in' },
        { id: 'stop', doorId: 'D2', mount: 'body', label: 'label-stop' },
        { id: 'access', doorId: 'D3', mount: 'body', label: 'label-access' },
      ],
      requests: [
        { id: 'ordinary', bellMs: 1300, stopMs: 2600, retime: false, clearDoorId: 'D2' },
        { id: 'accessible', bellMs: 1300, stopMs: 5000, retime: false, clearDoorId: 'D3' },
      ],
      rules: [
        { id: 'rule-out', buttonId: 'outside', action: 'outside', targetId: 'D2' },
        { id: 'rule-in', buttonId: 'inside', action: 'inside', targetId: 'D2' },
        { id: 'rule-stop', buttonId: 'stop', action: 'request', targetId: 'ordinary' },
        { id: 'rule-access', buttonId: 'access', action: 'request', targetId: 'accessible' },
      ],
      texts: [
        { id: 'label-out', zh: '2 号门车外自助开门', en: 'Door 2 · Outside' },
        { id: 'label-in', zh: '2 号门车内自助开门', en: 'Door 2 · Inside' },
        { id: 'label-stop', zh: '普通乘客下车', en: 'Request a stop' },
        { id: 'label-access', zh: '无障碍下车', en: 'Accessible stop' },
        { id: 'title-out', zh: '车外开门后自动关闭', en: 'Automatic close after outside request' },
        { id: 'title-in', zh: '未选流程专属说明', en: 'EXCLUDED inside test' },
      ],
      flows: [
        { id: 'flow-out', title: 'title-out', buttonId: 'outside', doorId: 'D2', expectedMs: 5000 },
        { id: 'flow-in', title: 'title-in', buttonId: 'inside', doorId: 'D2', expectedMs: 7000 },
      ],
    },
  });
}
