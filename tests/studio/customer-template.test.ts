import { describe, expect, it } from 'vitest';
import { parseCustomerPayload } from '@cv/core';
import { assembleCustomer } from '@cv/project';
import { runBatch } from '@cv/scenario';
import { customerOrder } from '../../tools/customer-orders';

const marker = '<meta name="cv-order" content="CV_CUSTOMER_DATA">';
describe('M3 customer-only build', () => {
  it('rejects missing or repeated order slots, private data and hidden fields', () => {
    const order = customerOrder();
    for (const template of ['', marker + marker, '<p>CV_CUSTOMER_DATA</p>'])
      expect(() => assembleCustomer(template, order)).toThrow(/slot/);
    Object.assign(order, { notes: 'private' });
    expect(() => assembleCustomer(marker, order)).toThrow(/notes/);
  });
  it('rejects a guided press with no customer control even when the hardware is installed', () => {
    const o = customerOrder();
    const first = o.flows[0]!.steps[0]!;
    first.command = { kind: 'press', id: 'priority' };
    expect(() => assembleCustomer(marker, o)).not.toThrow();
    o.scenes = o.scenes.filter(s => s.id !== 'S04');
    expect(() => assembleCustomer(marker, o)).toThrow(/shared.*command.*priority.*scene/);
    // A free-only selection can still omit a hardware type.
    o.flows = [];
    expect(() => assembleCustomer(marker, o)).not.toThrow();
  });

  it('rejects a second independent channel behind the same physical driver STOP light', () => {
    const o = customerOrder();
    o.channels.push({ id: 'other-stop', icon: 'driver' });
    o.groups[0]!.lights.find(l => l.channel === 'driver')!.channel = 'other-stop';
    expect(() => assembleCustomer(marker, o)).toThrow(/channels.*other-stop.*driver/);
  });

  it.each(['solo-2', 'solo-3', 'artic-3', 'artic-4'] as const)('accepts %s without changing its expectations', layout => {
    const o = customerOrder(layout);
    o.model.zh = '特殊字符 "</script> & 🚌';
    const file = assembleCustomer(marker, o);
    expect(file).not.toContain('</script>');
    const result = parseCustomerPayload(file.split('content="')[1]!.split('"')[0]!);
    expect(result).toEqual(o);
    const outcomes = runBatch(result).flatMap(r => r.rows);
    expect(outcomes.filter(row => row.result !== 'pass').map(row => row.step))
      .toEqual(layout === 'solo-3' ? ['start-outside'] : []);
    expect(outcomes).toHaveLength(layout === 'solo-2' ? 0 : 15);
  });
});
