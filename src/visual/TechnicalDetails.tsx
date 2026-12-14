import { Fragment } from 'react';
import type { PresentationModel } from '../presentation/project-runtime';
import { Icon } from './Icon';

export function TechnicalDetails({ signals, events }: Pick<PresentationModel, 'signals' | 'events'>) {
  return <section className="panel technical" aria-label="技术详情">
    <h2><Icon name="code"/>技术详情</h2>
    <details>
      <summary>信号 <span>Signal / I/O</span><Icon name="chevron" size={16}/></summary>
      <table aria-label="实时信号 Signal / I/O">
        <tbody>
          {signals.map(({ id, value }) => <tr key={id}>
            <th scope="row">{id.split(/(?<=_)/).map((word, i) =>
              <Fragment key={i}>{word}<wbr/></Fragment>)}</th>
            <td data-active={value !== 'CLOSED' && value !== 'OFF' && value !== 'NONE'}>{value}</td>
          </tr>)}
        </tbody>
      </table>
    </details>
    <details open>
      <summary>事件记录 <span>Event Log</span><Icon name="chevron" size={16}/></summary>
      <ol reversed aria-label="事件记录，最新在前">
        {events.slice().reverse().map(event => {
          const seconds = (event.elapsedMs / 1000).toFixed(3);
          return <li key={event.sequence} title={event.type}>
            <div><span>#{String(event.sequence).padStart(3, '0')}</span>
              <time dateTime={'PT' + seconds + 'S'}>{seconds} s</time></div>
            {event.message}
          </li>;
        })}
      </ol>
    </details>
  </section>;
}
