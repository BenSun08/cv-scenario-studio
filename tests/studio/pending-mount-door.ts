import { makeSample } from '../../tools/m3-sample';

// Only the door link is unresolved. The existing leaf still names its true parent.
export function pendingMountDoor() {
  const p = makeSample();
  const mount = p.vehicle.mounts.find(m => m.id === 'mount-centre-pad')!;
  const source = p.sources.records.find(r => r.owner === mount.id && !r.field)!;
  const field = '/door';
  mount.door = 'former-centre';
  p.sources.pending.push({ owner: mount.id, field, target: mount.door, expected: 'Door', reason: '原门区待重新关联' });
  p.sources.records.push({ ...source, id: 'review-missing-door', field, current: source.current + field,
    checkedValue: mount.door, state: 'pending', note: '核对安装图' });
  return p;
}
