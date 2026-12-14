import { useState } from 'react';
import { changeLayout, createVehicle, layouts, toggleDoor, type LayoutId, type Vehicle } from './vehicle';
import { VehicleStage } from './VehicleStage';
import { Profile } from './Diagram';
import { Icon } from './Icon';

const passengers = [
  { name: '普通乘客', icon: 'person', boarding: false },
  { name: '轮椅', icon: 'chair', boarding: true },
  { name: '婴儿车', icon: 'stroller', boarding: true },
  { name: '优先区', icon: 'priority', boarding: false },
] as const;
type Passenger = typeof passengers[number];

function Dashboard({ request, doorOpen }: { request: string; doorOpen: boolean }) {
  const alert = !!request && !doorOpen;
  return <section className="panel dash">
    <h2><Icon name="gauge"/>司机仪表 <small>示例</small></h2>
    <div className="instruments" aria-live="polite">
      <div className="speed">
        <svg viewBox="0 0 120 84" aria-hidden="true">
          <path d="M8 70a54 54 0 1 1 104 0" stroke="#284258" strokeWidth="6" fill="none"/>
          <path d="M17 68a45 45 0 1 1 86 0" stroke="#8399ac" strokeWidth="4" strokeDasharray="1 6" fill="none"/>
          <path d="M8 70q-2-7-2-14" stroke="currentColor" strokeWidth="6" fill="none"/>
        </svg>
        <b>0</b>km/h
      </div>
      <div data-on={!!request} className="stop"><Icon name="stop" size={25}/>停车指示<b>{request ? 'STOP' : '关闭'}</b></div>
      <div data-on={!!request} className="indication"><Icon name="person" size={25}/>乘客请求<b>{request || '无请求'}</b></div>
      <div data-on={alert} className="warning"><Icon name="alert" size={25}/>司机提醒<b>{alert ? '请留意 2 门' : '无提醒'}</b></div>
    </div>
  </section>;
}

function Details({ vehicle, log }: { vehicle: Vehicle; log: string[] }) {
  return <details className="panel details" open>
    <summary><Icon name="code"/>技术详情<Icon name="chevron" size={17}/></summary>
    <table><caption>车门信号</caption>
      <tbody>{vehicle.doors.map(d => <tr key={d.id}><th scope="row">{d.id}</th>
        <td data-open={d.open}>{d.open ? 'OPEN' : 'CLOSED'}</td></tr>)}</tbody>
    </table>
    <h3>最近操作</h3>
    <ol>{log.slice(-3).reverse().map((event, i) =>
      <li key={log.length - i}><span>{String(log.length - i).padStart(2, '0')}</span>{event}</li>)}</ol>
  </details>;
}

export function App() {
  const [vehicle, setVehicle] = useState(() => createVehicle());
  const [selected, select] = useState<Passenger>();
  const [direction, setDirection] = useState('');
  const [log, setLog] = useState(['已载入单节三门']);
  const record = (line: string) => setLog(previous => [...previous, line]);
  const request = selected && direction ? selected.name + direction : '';

  function reset(id?: LayoutId) {
    const next = id ? changeLayout(vehicle, id) : createVehicle(vehicle.layout.layoutId);
    if (next === vehicle) return;
    setVehicle(next);
    select(undefined);
    setDirection('');
    setLog([id ? '已切换至' + next.layout.displayName : '已重置演示']);
  }

  return <>
    <header>
      <div className="brand"><Icon name="logo" size={32}/><h1>CV Scenario Studio</h1><span>3D 视觉验证</span></div>
      <div className="session"><span>离线演示</span><button onClick={() => reset()}><Icon name="reset" size={16}/>重置演示</button></div>
    </header>
    <main>
      <aside className="column controls">
        <section className="panel models">
          <h2><Icon name="bus"/>车型选择</h2>
          {layouts.map(layout => <button key={layout.layoutId} aria-pressed={vehicle.layout.layoutId === layout.layoutId}
            onClick={() => reset(layout.layoutId)}>
            <Profile layout={layout}/>{layout.displayName}<i/>
          </button>)}
          <p><Icon name="info" size={15}/>切换车型将重置车门和请求</p>
        </section>
        <section className="panel doors">
          <h2><Icon name="door"/>车门控制<span>{vehicle.doors.filter(d => d.open).length} / {vehicle.doors.length} 已开</span></h2>
          {vehicle.doors.map(d => <button key={d.id} aria-pressed={d.open} aria-label={`${d.number} 门`}
            onClick={() => {
              setVehicle(toggleDoor(vehicle, d.number));
              record(`${d.number} 门已${d.open ? '关闭' : '打开'}`);
            }}>
            <Icon name={d.open ? 'open' : 'door'}/>{d.number} 门
            <span>{d.open ? '已打开' : '已关闭'}</span><i/>
          </button>)}
        </section>
      </aside>
      <div className="column center">
        <VehicleStage vehicle={vehicle}/>
        <Dashboard request={request} doorOpen={vehicle.doors.some(d => d.number === 2 && d.open)}/>
      </div>
      <aside className="column examples">
        <section className="panel requests">
          <h2><Icon name="person"/>乘客请求<small>示例</small></h2>
          <div className="kinds">
            {passengers.map(p => <button key={p.icon} aria-pressed={selected === p} className={p.icon}
              onClick={() => {
                if (p === selected) return;
                select(p);
                setDirection('');
                record('已选择' + p.name);
              }}><Icon name={p.icon} size={24}/>{p.name}</button>)}
          </div>
          <div className="directions">
            {selected?.boarding && <button className="boarding" aria-label={selected.name + '上车'} disabled={!!direction}
              onClick={() => { setDirection('上车'); record(selected.name + '上车请求'); }}><Icon name="up" size={17}/>上车</button>}
            <button disabled={!selected || !!direction} aria-label={(selected?.name ?? '') + '下车'}
              onClick={() => { setDirection('下车'); record(selected!.name + '下车请求'); }}><Icon name="down" size={17}/>下车</button>
          </div>
          <p aria-live="polite">{request ? <>{request}<button onClick={() => {
            setDirection(''); record('已清除请求');
          }}>清除请求</button></> : selected ? '选择方向以发送示例请求' : '请选择乘客类型'}</p>
        </section>
        <Details vehicle={vehicle} log={log}/>
      </aside>
    </main>
    <footer><Icon name="info" size={15}/>仅供视觉验证，未连接车辆。示例请求生效后，打开 2 门可清除司机提醒。</footer>
  </>;
}
