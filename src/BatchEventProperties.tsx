import { useState, type Dispatch } from 'react';
import { MediaEndProperties } from './MediaEndProperties';
import { eventTriggerSupported } from './eventEditor';
import { validateMediaEnd, eventActionProblem, type MediaEnd } from './mediaEnd';
import type { CanvasElement, Project } from './model';
import type { Action } from './store';

const labels = {
  click: '单击对象',
  drop: '成功拖放',
  ended: '媒体播放完毕',
  sceneEnter: '全景场景进入',
  sceneLeave: '全景场景离开',
  hotspot: '全景热点点击',
  viewComplete: '指定视角移动完成',
  modelPoint: '点选 3D 观察点或对应部件',
} as const;
export function BatchEventProperties({
  items,
  project,
  dispatch,
}: {
  items: CanvasElement[];
  project: Project;
  dispatch: Dispatch<Action>;
}) {
  const [trigger, setTrigger] = useState<keyof typeof labels>('click');
  const [actions, setActions] = useState<MediaEnd['actions']>([]);
  const [message, setMessage] = useState('');
  const eligible = items.filter(
    (e) =>
      !e.locked &&
      (e.eventBindings?.length ?? 0) < 128 &&
      eventTriggerSupported(project, e, trigger),
  );
  function apply() {
    const binding: MediaEnd = { version: 1, trigger, actions };
    try {
      validateMediaEnd(binding);
      const slide = project.slides.find((s) => s.elements.includes(eligible[0]))!;
      for (const action of actions) {
        const issue = eventActionProblem(project, slide, action);
        if (issue) throw Error(issue);
      }
      dispatch({ type: 'events.batchAdd', ids: eligible.map((e) => e.id), binding });
      setMessage('已向 ' + eligible.length + ' 个对象添加触发。');
      setActions([]);
    } catch (error) {
      setMessage(String(error));
    }
  }
  return (
    <details className="batch-event-properties">
      <summary>批量设置触发</summary>
      <label>
        触发来源
        <select
          value={trigger}
          onChange={(e) => {
            setTrigger(e.target.value as keyof typeof labels);
            setMessage('');
          }}
        >
          {Object.entries(labels)
            .filter(([key]) => items.some((item) => eventTriggerSupported(project, item, key)))
            .map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
        </select>
      </label>
      <p>
        已选 {items.length} 个对象，可添加到 {eligible.length} 个。
      </p>
      {eligible.length > 0 && (
        <MediaEndProperties
          clickTrigger
          triggerLabel="本次触发动作"
          project={project}
          element={{ ...eligible[0], mediaEnd: { version: 1, actions } }}
          onChange={(v) => {
            setActions(v);
            setMessage('');
          }}
        />
      )}
      <button disabled={!eligible.length || !actions.length} onClick={apply}>
        应用到符合条件的对象
      </button>
      {message && <p role="status">{message}</p>}
    </details>
  );
}
