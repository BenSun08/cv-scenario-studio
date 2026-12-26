import { useEffect, useRef, useState } from 'react';
import { byId, Engine, type Command, type Flow, type Order } from '@cv/core';
import { flowTrial, type Trial } from '@cv/scenario';

type Run = { engine: Engine; trial?: Trial; end?: number };
export function useRun(order: Order) {
  const [run, setRun] = useState<Run>(() => ({ engine: new Engine(order) }));
  const [paused, setPaused] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const audio = useRef<HTMLAudioElement>(null);
  const [tick, setTick] = useState(0);
  const [command, setCommand] = useState(0);
  const { engine, trial, end } = run;
  const done = end !== undefined && engine.now >= end;
  const start = useRef(performance.now());

  function silence() {
    if (audio.current) {
      audio.current.pause();
      audio.current.currentTime = 0;
    }
  }
  function free() {
    silence();
    setRun({ engine: new Engine(order) });
    setPaused(false);
    start.current = performance.now();
  }

  function play(flow: Flow, retry = false) {
    silence();
    const next = retry && trial ? trial : flowTrial(order, flow);
    if (retry && trial) next.retry(flow.id);
    next.advance(0);
    const door = byId(order.doors, flow.doorId);
    const rule = order.rules.find(r => r.buttonId === flow.buttonId)!;
    const delay = rule.action === 'outside' ? door.outsideMs : door.insideMs;
    setRun({ engine: next.engine, trial: next, end: door.openingMs + delay! + door.closingMs });
    start.current = performance.now();
    setPaused(false);
  }

  function act(input: Command) {
    if (trial) return;
    engine.advance(Math.max(engine.now, Math.floor(performance.now() - start.current)));
    const id = engine.act(input);
    if (engine.events.some(f => f.command === id && f.kind === 'ring') && enabled && audio.current) {
      const target = audio.current;
      target.currentTime = 0;
      void target.play().then(() => setAudioError(false), () => setAudioError(true));
    }
    if (!engine.bell) silence();
    setCommand(c => c + 1);
  }

  useEffect(() => {
    if (paused || done) return;
    let frame = 0;
    const generation = trial?.generation;
    function advance(timestamp: number) {
      if (trial && generation !== trial.generation) return;
      const until = Math.max(engine.now, Math.floor(timestamp - start.current));
      if (trial) trial.advance(Math.min(until, end!), generation);
      else engine.advance(until);
      setTick(engine.now);
      if (engine.next !== undefined || (end !== undefined && engine.now < end)) frame = requestAnimationFrame(advance);
    }
    if (trial || engine.next !== undefined) frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  }, [run, paused, command, done]);

  return {
    engine, done, paused, trial, result: trial?.results[0], audio, enabled, audioError, play, free, act, tick,
    pause() {
      if (paused) start.current = performance.now() - engine.now;
      setPaused(!paused);
    },
    toggleAudio() {
      if (enabled) silence();
      setEnabled(!enabled);
    },
  };
}
export type Playback = ReturnType<typeof useRun>;
