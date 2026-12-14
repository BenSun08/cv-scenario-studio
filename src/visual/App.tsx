import { useEffect, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { createBrowserRuntimeController, type RuntimeController } from '../adapters/runtime-controller';
import type { M1Package } from '../domain/types';
import { projectRuntime } from '../presentation/project-runtime';
import { VehicleStage } from './VehicleStage';
import type { RasterImages } from './VehicleView';
import { Profile } from './Profile';
import { Icon } from './Icon';
import { DriverDashboard } from './DriverDashboard';
import { RequestControls } from './RequestControls';
import { TechnicalDetails } from './TechnicalDetails';

const audioLabels = {
  NotAttempted: '尚未播放', Available: '播放可用 · Available', Muted: '已静音 · Muted', Blocked: '播放受阻 · Blocked',
};

// An Enter press may move focus to a different command. Do not let the
// operating system repeat it there. Camera motion remains repeatable.
function ignoreRepeatedEnter(event: KeyboardEvent<HTMLElement>) {
  if (event.key === 'Enter' && event.repeat) event.preventDefault();
}

type AppProps = { pkg: M1Package; images: RasterImages };

export function App(props: AppProps) {
  const [controller, setController] = useState<RuntimeController>();
  const { pkg } = props;
  useEffect(() => {
    let current = createBrowserRuntimeController(pkg);
    setController(current);
    const dispose = () => current.dispose();
    const resume = (event: PageTransitionEvent) => {
      if (event.persisted) {
        current = createBrowserRuntimeController(pkg);
        setController(current);
      }
    };
    window.addEventListener('pagehide', dispose);
    window.addEventListener('pageshow', resume);
    return () => {
      window.removeEventListener('pagehide', dispose);
      window.removeEventListener('pageshow', resume);
      dispose();
    };
  }, [pkg]);
  return controller && <Session {...props} controller={controller}/>;
}

function Session({ controller, pkg, images }: AppProps & { controller: RuntimeController }) {
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const { dispatch } = controller;
  const p = projectRuntime(pkg, snapshot.state);
  const { vehicle } = p;
  const { muted, audioAvailability } = snapshot;
  const blocked = audioAvailability === 'Blocked';

  return <>
    <header onKeyDown={ignoreRepeatedEnter}>
      <div className="brand"><Icon name="logo" size={32}/><h1>CV Scenario Studio</h1><span>M1 Customer Demo</span></div>
      <div className="session">
        <span className="offline">离线演示</span>
        <span className="audio-status" data-blocked={blocked} role="status"
          title={blocked ? '请检查浏览器声音权限，取消静音可在蜂鸣器工作时重试' : '仅表示应用播放状态，无法检测扬声器音量'}>
          {audioLabels[audioAvailability]}
        </span>
        <button aria-label="静音" aria-pressed={muted} title={muted ? '取消静音' : '仅关闭声音，保留蜂鸣器逻辑'}
          onClick={() => controller.setMuted(!muted)}>
          <Icon name={muted ? 'muted' : 'sound'} size={17}/>{muted ? '取消静音' : '静音'}
        </button>
        <button aria-label="演示复位 Demo Reset" title="演示复位 · 清空请求和历史，关闭全部车门"
          onClick={() => dispatch({ type: 'RESET_DEMO' })}><Icon name="reset" size={16}/>演示复位</button>
      </div>
    </header>
    <main>
      <aside onKeyDown={ignoreRepeatedEnter} className="column controls" aria-label="演示环境">
        <section className="panel">
          <h2><Icon name="bus"/>订单与车型</h2>
          <div className="segment orders" role="group" aria-label="订单">
            {pkg.orders.map(order => <button key={order.id} aria-pressed={order.id === p.order.id}
              title="选择订单会重新开始演示，车型保持不变"
              onClick={() => dispatch({ type: 'SELECT_ORDER', orderId: order.id })}>{order.displayName}</button>)}
          </div>
          <div className="models">
            {pkg.layouts.map(layout => <button key={layout.layoutId} aria-pressed={layout === vehicle.layout}
              onClick={() => dispatch({ type: 'SELECT_LAYOUT', layoutId: layout.layoutId })}>
              <Profile layout={layout}/>{layout.displayName}<i/>
            </button>)}
            <p><Icon name="info" size={15}/>更换车型会重启当前订单的演示</p>
          </div>
        </section>
        <section className="panel doors">
          <h2><Icon name="door"/>车门控制<span>{vehicle.doors.filter(d => d.open).length} / {vehicle.doors.length} 已开</span></h2>
          {vehicle.doors.map(d => <button key={d.id} aria-pressed={d.open} aria-label={d.number + ' 门'} aria-describedby={'caption-' + d.id}
            onClick={() => dispatch({ type: 'SET_DOOR_STATE', doorId: d.id, state: d.open ? 'CLOSED' : 'OPEN' })}>
            <Icon name={d.open ? 'open' : 'door'}/>
            <b>{d.number} 门<em id={'caption-' + d.id}>{d.caption}</em></b>
            <span>{d.open ? '已打开' : '已关闭'}</span><i/>
          </button>)}
        </section>
      </aside>
      <div className="column center">
        <VehicleStage vehicle={vehicle} images={images}/>
        <DriverDashboard outputs={p.outputs} session={p.order.displayName + ' · ' + vehicle.layout.displayName}/>
      </div>
      <aside onKeyDown={ignoreRepeatedEnter} className="column presenter" aria-label="演示操作与技术详情">
        <RequestControls model={p} dispatch={dispatch} feedback={snapshot.feedback}/>
        <TechnicalDetails signals={p.signals} events={p.events}/>
      </aside>
    </main>
    <footer><Icon name="info" size={15}/>离线演示，未连接真实车辆。仅 2 门关联乘客请求，其他车门可独立操作。</footer>
  </>;
}
