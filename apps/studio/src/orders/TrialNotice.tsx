import { powerIssues, previewOrder, type StudioProject } from '@cv/project';
import { objectName } from './labels';

export type Locate = (id: string, device: boolean) => void;

export function blocker(p: StudioProject) {
  const gaps = p.sources.pending;
  if (gaps.length) return {
    message: '有 ' + gaps.length + ' 项未决引用。请先为“' + objectName(p,gaps[0]!.owner) + '”重新选择关联对象。',
    owner: gaps[0]!.owner, action: '处理未决引用', device: false,
  };
  const item = p.studio.installations?.find(r => r.status !== 'present');
  if (item) return {
    message: objectName(p,item.owner) + (item.status === 'unknown' ? '的实装情况待核实。' : '未配备，请检查相关配置。'),
    owner: item.owner, action: '查看设备', device: true,
  };
  const reviews = p.sources.records.filter(r => r.state === 'pending');
  if (reviews.length) return {
    message: '有 ' + reviews.length + ' 项来源待核实。请核对后填写依据。',
    owner: reviews[0]!.owner, action: '去核实来源', device: false,
  };
  const power = powerIssues(p)[0];
  if (power) return {message:'请在车门控制中核对断电保持 · '+power,owner:p.vehicle.id,action:'查看关联',device:false};
  const flows = [...p.scenarios.flows,...p.verification.cases.map(c => c.sequence)];
  const inactive = p.studio.inactiveScenes?.find(s => flows.some(f => f.related.some(key => key === s.id)));
  if (inactive) return {
    message: '流程使用的场景 ' + inactive.id + ' 已停用，请检查场景和代表按钮。',
    owner: inactive.id, action: '查看关联', device: false,
  };
  const draft = flows.find(f=>!f.steps.length || f.steps.some(s=>!s.checks.length));
  if (draft) return {message:draft.name.zh+' · 请在流程编排中补齐步骤和人工预期。',owner:draft.id,action:'查看关联',device:false};
  try {previewOrder(p);} catch (e) {
    if (e instanceof Error && e.message.includes('缺少防夹传感器')) return {
      message:e.message.slice(0,240),owner:p.vehicle.id,action:'查看设备',device:true,
    };
  }
}

export function TrialNotice({ p, locate }: { p: StudioProject; locate: Locate }) {
  const issue = blocker(p);
  return <div className="order-issue trial-notice" role="alert">
    <span>暂不能试演。{issue?.message ?? '请检查车门、设备和场景的关联，确认配置后再试。'}</span>
    {issue && <button onClick={() => locate(issue.owner, issue.device)}>{issue.action}</button>}
  </div>;
}
