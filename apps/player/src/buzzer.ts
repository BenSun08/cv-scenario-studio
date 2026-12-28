import type { Simulation } from '@cv/core';

export type DeviceState = 'ready' | 'playing' | 'blocked' | 'muted';
type Media = Pick<HTMLAudioElement, 'currentTime' | 'play' | 'pause'>;

// The element loops the embedded clip. SIM3 owns the pulse length and gap.
// A late rejection from an old run or device cannot mute a newer attempt.
export class BuzzerOutput {
  private epoch = 0;
  private pulse = '';
  private playing = false;
  private enabled = true;
  private engine: Simulation | null = null;

  constructor(private media: Media, private report: (status: DeviceState) => void) {}

  sync(engine: Simulation, paused: boolean, enabled: boolean) {
    const sound = engine.sound;
    const key = sound ? [engine.attempt, sound.request, sound.count, ...sound.cause.parents].join('/') : '';
    const changed = key !== this.pulse || engine !== this.engine;
    this.engine = engine;
    this.pulse = key;
    if (this.enabled !== enabled) {
      this.enabled = enabled;
      this.report(enabled ? 'ready' : 'muted');
    }
    if (this.playing && (paused || !enabled || changed)) {
      this.epoch++;
      this.media.pause();
      this.playing = false;
    }
    if (changed) this.media.currentTime = 0;
    if (!key || this.playing || paused || !enabled) return;
    this.playing = true;
    const token = ++this.epoch;
    const report = (status: DeviceState) => { if (token === this.epoch) this.report(status); };
    try {
      void this.media.play().then(() => report('playing'), () => report('blocked'));
    } catch { report('blocked'); }
  }

  dispose() {
    this.epoch++;
    this.media.pause();
    this.playing = false;
    this.engine = null;
  }
}
