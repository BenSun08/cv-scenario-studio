import type { StudioProject } from './engineering';

// Read configuration directly, including pending drafts. Only the isolated
// player can supply live demands, active timers and their actual causes.
export function feedbackPaths(p: StudioProject, output: string) {
  const buzzer = output === p.devices.buzzer.id;
  if (!buzzer && !p.devices.channels.some(c => c.id === output)) throw Error('请选择输出设备');
  const buttonsById = new Map(p.devices.buttons.map(b=>[b.id,b]));
  return p.rules.groups.flatMap(group => {
    const lights = group.lights.filter(l=>l.channel === output);
    if (buzzer ? group.sound?.device !== output : !lights.length) return [];
    const buttons = p.rules.inputs.filter(i=>i.group === group.id).flatMap(i => {
      const b = buttonsById.get(i.button);
      return b ? [b] : [];
    });
    const rules = p.rules.logic.filter(r => [...r.hit,...r.miss].some(op=>op.id === group.id));
    const inputs = new Set(rules.filter(r=>r.trigger==='press' && [...r.hit,...r.miss].some(op=>
      op.kind === 'request' && op.id === group.id)).flatMap(r=>r.scope));
    const triggers = p.devices.buttons.filter(b=>inputs.has(b.id) && !buttons.includes(b));
    return [{ group, buttons, rules, lights, triggers }];
  });
}
