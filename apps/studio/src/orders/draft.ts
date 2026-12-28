import { saveRevision, type StudioProject } from '@cv/project';

// Keep the verification state of a field in step with its value. An object-only
// source from an older file remains intact when no field review exists.
export function editNote(p: StudioProject, value: string): StudioProject {
  const note = value.trim();
  if (note === p.order.note) return p;
  const records = p.sources.records.map(r => {
    if (r.owner !== p.order.id || r.field !== '/note') return r;
    const reference = r.reference ?? p.order.note;
    return { ...r, reference, checkedValue: note, overridden: note !== reference, state: 'pending' as const };
  });
  const overrides = records.filter(r => r.overridden).map(r => r.id);
  return { ...p, order: { ...p.order, note }, sources: { ...p.sources, records, overrides } };
}

export type Original = { name: string; digest: string };
export type Destination = 'orders' | 'exchange' | 'recovery';
export type WriteOrder = (snapshot: StudioProject, original: Original | null, area: Destination) => Promise<Original>;

// A write captures the last applied transaction. A response updates disk
// ancestry, never the working contents of a later transaction.
export class OrderDraft {
  private change = 0;
  private saved: number;
  private writing = false;

  constructor(public project: StudioProject, public original: Original | null, fresh = false) {
    this.saved = fresh ? -1 : 0;
  }

  get dirty() { return this.change !== this.saved; }
  get version() { return this.change; }

  edit(next: StudioProject) {
    this.project = next;
    this.change++;
  }

  async save(write: WriteOrder, mode: Destination | 'copy' = 'orders') {
    if (this.writing) throw Error('正在写入，请稍后重试');
    this.writing = true;
    try {
      const version = this.change;
      const snapshot = saveRevision(this.project, 'save-' + crypto.randomUUID(), new Date().toISOString());
      const dest = mode === 'copy' ? 'orders' : mode;
      const file = await write(snapshot, mode === 'orders' ? this.original : null, dest);
      if (dest === 'orders') {
        this.original = file;
        this.saved = version;
        this.project = { ...this.project, manifest: snapshot.manifest,
          studio: { ...this.project.studio, history: snapshot.studio.history, savedAt: snapshot.studio.savedAt } };
      }
      return file;
    } finally { this.writing = false; }
  }
}
