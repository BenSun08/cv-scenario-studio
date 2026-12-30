import { rebaseSaved, saveRevision, type StudioProject, type ReferenceCopy } from '@cv/project';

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
  private current = 0;
  private undoStack: { key: number; value: StudioProject }[] = [];
  private redoStack: { key: number; value: StudioProject }[] = [];
  baseline: StudioProject;
  private manual = false;
  private recovery: Promise<Original> | undefined;

  constructor(public project: StudioProject, public original: Original | null, fresh = false, public reference: ReferenceCopy = {}) {
    this.saved = fresh ? -1 : 0;
    this.baseline = project;
  }

  get dirty() { return this.current !== this.saved; }
  get version() { return this.change; }
  get busy() { return this.manual || !!this.recovery; }
  get saving() { return this.manual; }

  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }

  edit(next: StudioProject) {
    if (next === this.project) return;
    this.undoStack.push({ key: this.current, value: this.project });
    if (this.undoStack.length > 50) this.undoStack.shift();
    this.redoStack = [];
    this.project = next;
    this.current = ++this.change;
  }

  private restore(from: typeof this.undoStack, to: typeof this.undoStack) {
    const entry = from.pop();
    if (!entry) return;
    const p = this.project;
    to.push({ key: this.current, value: p });
    this.project = rebaseSaved(entry.value, p);
    this.current = entry.key;
    this.change++;
  }

  undo() { this.restore(this.undoStack, this.redoStack); }
  redo() { this.restore(this.redoStack, this.undoStack); }

  async save(write: WriteOrder, mode: Destination | 'copy' = 'orders') {
    if (this.manual || (mode === 'recovery' && this.recovery)) throw Error('正在写入，请稍后重试');
    const version = this.current;
    const snapshot = mode === 'exchange' && !this.dirty ? this.project :
      saveRevision(this.project, 'save-' + crypto.randomUUID(), new Date().toISOString());
    if (mode === 'recovery') {
      this.recovery = write(snapshot, null, mode);
      try { return await this.recovery; }
      finally { this.recovery = undefined; }
    }

    // Reserve one manual operation before yielding. Use the clicked revision
    // even if the user keeps editing while the recovery copy is being checked.
    this.manual = true;
    try {
      // Recovery reports its own failure and never changes the disk baseline.
      if (this.recovery) await this.recovery.catch(() => undefined);
      const dest = mode === 'copy' ? 'orders' : mode;
      const file = await write(snapshot, mode === 'orders' ? this.original : null, dest);
      if (dest === 'orders') {
        this.original = file;
        this.saved = version;
        this.baseline = snapshot;
        this.project = version === this.current ? snapshot : rebaseSaved(this.project, snapshot);
      }
      return file;
    } finally { this.manual = false; }
  }
}
