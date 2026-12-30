import type { Intent, VehicleRule } from './customer';
import { drive } from './gates';
import { byId } from './order';
import { cancelWaiting, release, request } from './riders';
import type { Cause, RuleVisit, World } from './world';

type Proposal = { intent: Intent; priority: number; cause: Cause; rule: string | null; visit?: RuleVisit };

export function rememberConditions(w: World) {
  for (const rule of w.order.rules) w.state.edges[rule.id] = w.test(rule.when);
}

export function evaluate(w: World, trigger: VehicleRule['trigger'], target: string, cause: Cause) {
  // Power-loss policies can still release retained requests. Door and
  // request handlers enforce their own power prerequisites.
  if (!w.state.power && trigger !== 'power') return;
  const proposals = new Map<string, Proposal[]>();
  function offer(proposal: Proposal) {
    const key = proposal.intent.id;
    if (!proposals.has(key)) proposals.set(key, []);
    proposals.get(key)!.push(proposal);
  }
  // An explicit higher-priority policy may supersede the normal binding.
  if (trigger === 'press') offer({
    intent: { kind: 'request', id: byId(w.order.buttons, target).group }, priority: -1, cause, rule: null,
  });
  for (const rule of w.order.rules) {
    if (rule.trigger !== trigger || !rule.scope.includes(target)) continue;
    const reads = w.visits ? [] as RuleVisit['reads'] : undefined;
    const matches = w.test(rule.when, reads);
    const previous = !!w.state.edges[rule.id];
    const entered = matches && !previous;
    const skip = rule.mode === 'enter' && matches && !entered;
    const value = skip ? 'unchanged' : matches ? 'hit' : 'miss';
    const branch = w.emit(cause, 'rule', rule.id, value);
    let visit: RuleVisit | undefined;
    if (reads && w.visits) {
      visit = { event: branch.parents[0]!, rule: rule.id, previous, branch: value, reads, blocked: [] };
      w.visits.push(visit);
    }
    if (skip) continue;
    for (const intent of matches ? rule.hit : rule.miss)
      offer({ intent, priority: rule.priority, cause: branch, rule: rule.id, ...(visit && { visit }) });
  }
  // Resolve the complete set before any domain handler can mutate state.
  const chosen: Proposal[] = [];
  for (const [id, items] of proposals) {
    const best = Math.max(...items.map(p => p.priority));
    const winners = items.filter(p => p.priority === best);
    if (new Set(winners.map(p => p.intent.kind)).size !== 1)
      throw new Error('Unresolved intent conflict for ' + id);
    if (w.visits) for (const item of items) if (item.priority < best)
      item.visit?.blocked.push({ target: id, winner: winners[0]!.rule!, priority: best });
    chosen.push({ ...winners[0]!, cause: { ...cause, parents: winners.flatMap(p => p.cause.parents) } });
  }
  for (const proposal of chosen) {
    const { intent, rule } = proposal;
    const result = rule ? w.emit(proposal.cause, 'intent', rule, intent.kind + ':' + intent.id) : proposal.cause;
    const id = intent.id;
    switch (intent.kind) {
      case 'reject': w.emit(result, 'rejected', id, 'rule'); break;
      case 'release': {
        const current = w.state.requests.find(r => r.group === id);
        if (current) release(w, current, result, 'rule');
        break;
      }
      case 'request': request(w, w.group(id), trigger === 'press' ? target : null, result); break;
      case 'open': case 'close':
        if (drive(w, w.gate(id), intent.kind === 'open', 'manual', result) && intent.kind === 'open')
          cancelWaiting(w, id, result);
        break;
    }
  }
}
