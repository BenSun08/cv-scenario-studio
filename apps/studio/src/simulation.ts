import { useEffect, useState } from 'react';
import { byId, type Order } from '@cv/core';
import { flowTrial, type Trial } from '@cv/scenario';

export function useSimulation(order: Order) {
  const flow = byId(order.flows, 'flow-out');
  const door = byId(order.doors, flow.doorId);
  const end = door.openingMs + door.outsideMs! + door.closingMs;
  const [trial, setTrial] = useState<Trial | null>(null);
  const [running, setRunning] = useState(false);
  const [now, setNow] = useState(0);
  const [speed, setSpeed] = useState(1);

  function reset() {
    setTrial(null);
    setNow(0);
    setRunning(false);
  }
  function start() {
    const next = flowTrial(order, flow);
    next.advance(0);
    setTrial(next);
    setNow(0);
    setRunning(true);
  }
  function retry() {
    if (!trial) return;
    trial.retry(flow.id);
    trial.advance(0);
    setNow(0);
    setRunning(true);
  }
  function finish() {
    trial?.advance(end);
    setRunning(false);
    setNow(end);
  }

  useEffect(() => {
    if (!running || !trial) return;
    const start = performance.now();
    const offset = trial.engine.now;
    const generation = trial.generation;
    let handle = 0;
    function frame(t: number) {
      if (!trial || generation !== trial.generation) return;
      const at = Math.min(end, Math.max(trial.engine.now, offset + Math.floor((t - start) * speed)));
      trial.advance(at, generation);
      setNow(at);
      if (at < end) handle = requestAnimationFrame(frame);
      else setRunning(false);
    }
    handle = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(handle);
  }, [trial, running, speed, end]);

  return { now, trial, end, flow, running, speed, setSpeed, start, reset, retry, finish,
    toggle: () => setRunning(!running), result: trial?.results[0] };
}
export type Simulation = ReturnType<typeof useSimulation>;
