import { useEffect, useState, useSyncExternalStore } from 'react';
import { createBrowserRuntimeController, type RuntimeController } from '../adapters/runtime-controller';
import type { M1Package } from '../domain/types';
import { projectRuntime } from '../presentation/project-runtime';
import { VehicleStage } from './VehicleStage';
import type { RasterImages } from './VehicleView';
import { Profile } from './Profile';
import { Icon } from './Icon';

const icons = { Normal: 'person', Wheelchair: 'chair', Stroller: 'stroller', PriorityArea: 'priority' } as const;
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
  const { vehicle, selected, lifecycle, outputs } = p;

  return <>
    <header>
      <div className="brand"><Icon name="logo" size={32}/><h1>CV Scenario Studio</h1><span>M1 Customer Demo</span></div>
      <div className="session"><span>离线演示</span>
        <button onClick={() => dispatch({ type: 'RESET_DEMO' })}><Icon name="reset" size={16}/>演示复位</button>
      </div>
    </header>
    <main>
      <aside className="column controls">
        <section className="panel">
          <h2><Icon name="bus"/>订单与车型</h2>
          <div className="segment orders">
            {pkg.orders.map(order => <button key={order.id} aria-pressed={order.id === p.order.id}
              onClick={() => dispatch({ type: 'SELECT_ORDER', orderId: order.id })}>{order.displayName}</button>)}
          </div>
          <div className="models">
            {pkg.layouts.map(layout => <button key={layout.layoutId} aria-pressed={layout === vehicle.layout}
              onClick={() => dispatch({ type: 'SELECT_LAYOUT', layoutId: layout.layoutId })}>
              <Profile layout={layout}/>{layout.displayName}<i/>
            </button>)}
            <p><Icon name="info" size={15}/>切换车型将重置车门和请求</p>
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
        <section className="panel dash">
          <h2><Icon name="gauge"/>司机仪表</h2>
          <div className="instruments" aria-live="polite">
            <div data-on={outputs.stopLamp === 'ON'} className="stop"><Icon name="stop"/>STOP<b>{outputs.stopLamp}</b></div>
            <div data-on={outputs.buzzer === 'ON'} className="warning"><Icon name="alert"/>Buzzer<b>{outputs.buzzer}</b></div>
            <div data-on={outputs.clusterIndication !== 'NONE'} className="indication"><Icon name="person"/>Cluster<b>{outputs.clusterIndication}</b></div>
            <div data-on={outputs.driverAlert !== 'NONE'} className="warning"><Icon name="alert"/>Driver Alert<b>{outputs.driverAlert}</b></div>
          </div>
        </section>
      </div>
      <aside className="column examples">
        <section className="panel requests">
          <h2><Icon name="person"/>乘客请求 <small>{lifecycle}</small></h2>
          <div className="kinds">
            {p.palette.map(item => <button key={item.id} aria-pressed={item.selected} className={icons[item.requestKind]}
              onClick={() => dispatch({ type: 'SELECT_REQUEST', bindingId: item.id })}>
              <Icon name={icons[item.requestKind]} size={24}/>{item.label}
            </button>)}
          </div>
          <div className="directions">
            {p.actions.map(a => <button key={a.direction} className={a.direction}
              aria-label={selected ? selected.label + ' ' + a.label : a.label} disabled={!a.enabled}
              onClick={() => dispatch({ type: 'PRESS_TRIGGER', direction: a.direction })}>
              <Icon name={a.direction === 'boarding' ? 'up' : 'down'} size={17}/>{a.label}
            </button>)}
          </div>
          <p aria-live="polite">{snapshot.feedback ?? (p.directionLabel ? <>{selected!.label.split(' / ')[0]}{p.directionLabel}
            <button onClick={() => dispatch({ type: 'RESET_FUNCTION' })}>功能复位</button></>
            : selected ? '选择方向以激活请求' : '请选择乘客类型')}</p>
        </section>
        <details className="panel details" open>
          <summary><Icon name="code"/>技术详情<Icon name="chevron" size={17}/></summary>
          <table><caption>车门信号</caption>
            <tbody>{vehicle.doors.map(d => <tr key={d.id}><th scope="row">{d.id}</th>
              <td data-open={d.open}>{d.open ? 'OPEN' : 'CLOSED'}</td></tr>)}</tbody>
          </table>
          <h3>事件记录</h3>
          <ol reversed>{p.events.slice().reverse().map(e =>
            <li key={e.sequence}><span>{e.sequence}</span>{e.message}</li>)}</ol>
        </details>
      </aside>
    </main>
    <footer><Icon name="info" size={15}/>离线演示，未连接真实车辆。2 门为关联门。</footer>
  </>;
}
