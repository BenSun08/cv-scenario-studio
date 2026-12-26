export type Command =
  | { kind: 'press'; button: string }
  | { kind: 'door'; door: string; open: boolean }
  | { kind: 'hold'; door: string; reason: 'sensor' | 'stroller'; on: boolean }
  | { kind: 'power'; on: boolean }
  | { kind: 'release'; request: string }
  | { kind: 'clear' };

export type FactKind = Command['kind'] | 'rule' | 'accepted' | 'repeat' | 'rejected' |
  'ring' | 'retime' | 'bellOn' | 'bellOff' | 'stopOn' | 'stopOff' | 'demand' | 'expired' |
  'opening' | 'opened' | 'closing' | 'closed' | 'stopped' | 'timer' | 'cancel' | 'released';

export type Fact = {
  id: number;
  at: number;
  kind: FactKind;
  command: string;
  subject: string;
  parents: number[];
  task: number;
  value: string | number | boolean | null;
};
