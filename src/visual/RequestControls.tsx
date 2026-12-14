import { useLayoutEffect, useRef } from 'react';
import type { RuntimeController } from '../adapters/runtime-controller';
import type { PresentationModel } from '../presentation/project-runtime';
import { Icon } from './Icon';

const icons = { Normal: 'person', Wheelchair: 'chair', Stroller: 'stroller', PriorityArea: 'priority' } as const;

type RequestProps = {
  model: PresentationModel;
  feedback?: string;
  dispatch: RuntimeController['dispatch'];
};

export function RequestControls({ model, feedback, dispatch }: RequestProps) {
  const { selected, lifecycle, actions, direction, directionLabel } = model;
  const name = selected?.label.split(' / ')[0];
  const reset = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const keyboard = useRef(false);
  useLayoutEffect(() => {
    // The activated button becomes disabled. Keep a keyboard presenter in this group.
    if (keyboard.current) (lifecycle === 'ACTIVE' ? reset : first).current?.focus();
    keyboard.current = false;
  }, [lifecycle]);

  return <section className="panel requests" aria-label="乘客请求">
    <h2><Icon name="person"/>乘客请求<span className="lifecycle" data-state={lifecycle}>{lifecycle}</span></h2>
    <div className="kinds">
      {model.palette.map(item => {
        const [chinese, english] = item.label.split(' / ');
        return <button key={item.id} className={icons[item.requestKind]} aria-pressed={item.selected}
          aria-label={item.label} onClick={() => dispatch({ type: 'SELECT_REQUEST', bindingId: item.id })}>
          <Icon name={icons[item.requestKind]} size={23}/>
          <span>{chinese}</span><span lang="en">{english}</span>
          {item.selected && <Icon name="check" size={15}/>}
        </button>;
      })}
    </div>
    <div className="directions">
      {actions.map((action, i) => <button key={action.direction} className={action.direction}
        ref={i === 0 ? first : undefined} aria-pressed={direction === action.direction}
        aria-label={selected ? selected.label + ' ' + action.label : action.label} disabled={!action.enabled}
        onClick={event => {
          keyboard.current = event.detail === 0;
          dispatch({ type: 'PRESS_TRIGGER', direction: action.direction });
        }}>
        <Icon name={action.direction === 'boarding' ? 'up' : 'down'} size={17}/>{action.label}
      </button>)}
    </div>
    <div className="action-row">
      <p aria-live="polite" aria-atomic="true" data-active={!!direction}>
        {direction ? <><Icon name="check" size={16}/>{name}{directionLabel}已激活</>
          : selected ? name + ' · 请选择方向' : '请选择乘客类型'}
      </p>
      <button className="function-reset" aria-label="功能复位 Functional Reset" ref={reset}
        title="功能复位 · 保留乘客类型、车门和全部事件" disabled={lifecycle !== 'ACTIVE'}
        onClick={event => {
          keyboard.current = event.detail === 0;
          dispatch({ type: 'RESET_FUNCTION' });
        }}><Icon name="reset" size={14}/>功能复位</button>
    </div>
    <p className="feedback" role="status" aria-live="polite">{feedback}</p>
  </section>;
}
