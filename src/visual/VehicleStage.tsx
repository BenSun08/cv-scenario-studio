import { Component, useCallback, useRef, useState, type ReactNode } from 'react';
import { Diagram } from './Diagram';
import { Icon } from './Icon';
import { Scene, type CameraActions } from './Scene';
import type { Vehicle } from './vehicle';

class SceneBoundary extends Component<{ children: ReactNode; onLoss: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onLoss(); }
  render() { return this.state.failed ? null : this.props.children; }
}

function hasWebGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

export function VehicleStage({ vehicle }: { vehicle: Vehicle }) {
  const [available, setAvailable] = useState(hasWebGL);
  const [diagram, setDiagram] = useState(false);
  const [input, setInput] = useState({ layout: vehicle.layout, door: 0, reset: 0 });
  if (vehicle.layout !== input.layout) {
    setInput({ layout: vehicle.layout, door: 0, reset: input.reset + 1 });
  }
  const actions = useRef<CameraActions>(null);
  const [labels] = useState(() => new Map<number, HTMLElement>());
  const onLoss = useCallback(() => setAvailable(false), []);
  const show2D = diagram || !available;
  const frame = (door: number) => setInput(current => ({ ...current, door, reset: current.reset + 1 }));
  return <section className="panel stage" aria-label="车辆视图">
    {available && <div className="scene" aria-hidden={show2D}>
      <span className="loading" role="status">正在载入车辆…</span>
      <SceneBoundary onLoss={onLoss}>
        <Scene vehicle={vehicle} input={input} labels={labels} actions={actions} onLoss={onLoss} />
      </SceneBoundary>
      {vehicle.doors.map(d => <span key={d.id} className="pin" data-open={d.open}
        ref={node => { if (node) labels.set(d.number, node); else labels.delete(d.number); }}>
        {d.number} 门{d.open && <span> · 开</span>}
      </span>)}
    </div>}
    {show2D && <Diagram vehicle={vehicle} />}
    <div className="tools">
      <div className="segment">
        <button aria-pressed={!show2D} disabled={!available} onClick={() => setDiagram(false)}>
          <Icon name="logo" size={17}/>3D 视图</button>
        <button aria-pressed={show2D} onClick={() => setDiagram(true)}>
          <Icon name="side" size={17}/>2D 状态图</button>
      </div>
      {!show2D && <div className="tools-right">
        <button title="缩小" aria-label="缩小" onClick={() => actions.current?.zoom(1.22)}><Icon name="minus"/></button>
        <button title="放大" aria-label="放大" onClick={() => actions.current?.zoom(.82)}><Icon name="plus"/></button>
        <button title="恢复镜头" aria-label="恢复镜头" onClick={() => frame(0)}><Icon name="focus"/></button>
      </div>}
    </div>
    <div className="stage-bottom">
      {show2D ? <p role="status">{!available && '3D 不可用，已切换至 2D · '}车门状态示意图</p> : <>
        <div className="camera">
          <button title="向左旋转" aria-label="向左旋转" onClick={() => actions.current?.turn(-.26)}><Icon name="left"/></button>
          <div className="segment">
            <button aria-pressed={!input.door} onClick={() => frame(0)}>全车</button>
            {vehicle.doors.map(d => <button key={d.id} aria-label={`${d.number} 门特写`}
              aria-pressed={input.door === d.number} onClick={() => frame(d.number)}>{d.number} 门</button>)}
          </div>
          <button title="向右旋转" aria-label="向右旋转" onClick={() => actions.current?.turn(.26)}><Icon name="right"/></button>
        </div>
        <p><Icon name="mouse" size={15}/> 拖动旋转<span>·</span>滚轮缩放</p>
      </>}
    </div>
  </section>;
}
