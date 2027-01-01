import type { EventMatch, Observable, Observation } from './customer';

export function eventMatches(check: Observation): EventMatch[] {
  switch (check.kind) {
    case 'count': return [check.target];
    case 'sequence': return check.targets;
    case 'duration': return [check.start, check.end];
    default: return [];
  }
}

// A reason list mixes built-in codes with switch IDs. A colon cannot occur in an ID.
const reserved = new Set(['power', 'sensor', 'permission', 'held', 'rule']);
export function switchReason(id: string) {
  return reserved.has(id) ? 'switch:' + id : id;
}

type Collection = 'buttons' | 'channels' | 'doors' | 'groups' | 'switches';

// Expected values and recorded facts use the same encoding. Only the event
// kind determines which parts are IDs. Phases, colours and reasons can look like IDs.
export function mapEventValue(event: Observable, value: string, map: (id: string, collection: Collection) => string) {
  switch (event) {
    case 'accepted': case 'repeat': return map(value, 'buttons');
    case 'demand': case 'withdraw': return map(value, 'channels');
    case 'intent': {
      const [kind, id, extra] = value.split(':');
      if (!id || extra !== undefined) return value;
      return kind + ':' + map(id, kind === 'open' || kind === 'close' ? 'doors' : 'groups');
    }
    case 'pending': case 'rejected': case 'held':
      return value.split(',').map(reason => !reason || reserved.has(reason) ? reason :
        switchReason(map(reason.replace(/^switch:/, ''), 'switches'))).join(',');
    default: return value;
  }
}
