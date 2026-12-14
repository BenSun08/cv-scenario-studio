import type { OutputState } from '../domain/types';
import { Icon } from './Icon';

const indications = {
  NONE: 'NONE', NORMAL: '普通乘客', WHEELCHAIR: '轮椅', STROLLER: '婴儿车', PRIORITY_AREA: '优先区',
};
const alerts = {
  NONE: 'NONE', NORMAL_REQUEST: '普通乘客请求', WHEELCHAIR_REQUEST: '轮椅请求',
  STROLLER_REQUEST: '婴儿车请求', PRIORITY_AREA_REQUEST: '优先区请求',
};

export function DriverDashboard({ outputs, session }: { outputs: OutputState; session: string }) {
  const { stopLamp, buzzer, clusterIndication, driverAlert } = outputs;
  return <section className="panel dash" aria-label="司机仪表 Driver Dashboard">
    <h2><Icon name="gauge"/>司机仪表<span>{session}</span></h2>
    <div className="instruments" aria-live="polite" aria-atomic="true">
      <div data-on={stopLamp === 'ON'} className="stop">
        <Icon name="stop" size={25}/>停车灯<span>STOP Lamp</span><b>{stopLamp}</b>
      </div>
      <div data-on={buzzer === 'ON'} className="buzzer">
        <Icon name="sound" size={25}/>蜂鸣器<span>Buzzer</span><b>{buzzer}</b>
      </div>
      <div data-on={clusterIndication !== 'NONE'} className="indication">
        <Icon name="person" size={25}/>仪表指示<span>Cluster Indication</span>
        <b title={clusterIndication}>{indications[clusterIndication]}</b>
      </div>
      <div data-on={driverAlert !== 'NONE'} className="warning">
        <Icon name="alert" size={25}/>司机提醒<span>Driver Alert</span>
        <b title={driverAlert}>{alerts[driverAlert]}</b>
      </div>
    </div>
  </section>;
}
