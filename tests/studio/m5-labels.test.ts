import { expect, it } from 'vitest';
import { sourceName } from '../../apps/studio/src/orders/labels';

it('uses Studio terms for M5 request, buzzer, motion and protection fields',()=>{
  const names=new Map([['owner','订单对象']]);
  const pairs=[
    ['/whenOpenMs','门已开时长（毫秒）'],['/onClosing','开始关门时'],['/at','清除时点'],
    ['/repeat/refresh','重复按键 重按刷新'],['/repeat/ring','重复按键 重新鸣响'],
    ['/repeat/retime','重复按键 重新计时'],['/residual','继续剩余时间'],
    ['/expect/count','预期 次数'],['/count','鸣响次数'],['/gapMs','间隔（毫秒）'],['/overlap','重叠处理'],
    ['/openingMs','开门运动（毫秒）'],['/closingMs','关门运动（毫秒）'],
    ['/sensor/before','防夹 关门前检查'],['/sensor/during','防夹 关门中保护'],
    ['/outside/memory','车外 请求记忆'],['/inside/renew','车内 全开后重复操作重新计时'],
    ['/outside/close/ms','车外 自动关闭 时长（毫秒）'],
  ] as const;
  for(const [field,title] of pairs)
    expect(sourceName(names,{owner:'owner',field})).toBe('订单对象 · '+title);
});
