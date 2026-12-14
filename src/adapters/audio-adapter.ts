import buzzer from '../assets/buzzer.wav?inline';

export type PlayResult = 'Available' | 'Blocked';

export interface AudioAdapter {
  play(): Promise<PlayResult>;
  stop(): void;
}

// A separate element per attempt prevents a late play() from pausing a newer owner.
export function createAudioAdapter(): AudioAdapter {
  let current: HTMLAudioElement | undefined;
  function stop() {
    const previous = current;
    current = undefined;
    if (previous) {
      previous.loop = false;
      previous.muted = true;
      previous.pause();
    }
  }
  return {
    async play() {
      stop();
      let player: HTMLAudioElement | undefined;
      try {
        player = new Audio(buzzer);
        player.loop = true;
        current = player;
        await player.play();
        if (current !== player) player.pause();
        return 'Available';
      } catch {
        if (current === player) stop();
        return 'Blocked';
      }
    },
    stop,
  };
}
