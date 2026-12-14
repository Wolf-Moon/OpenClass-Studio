import { useState } from 'react';
import type { CanvasElement, Project } from '../model';
import { activityParameter, activityPeers, activityValues } from './sharedActivity';
import { instanceData } from './validation';
import type { ComponentCommand } from './commands';
export function SharedActivityPanel({
  project,
  element,
  command,
}: {
  project: Project;
  element: CanvasElement;
  command: (c: ComponentCommand) => unknown;
}) {
  const [choice, setChoice] = useState('');
  if (!activityParameter(project, element)) return null;
  const candidates = project.slides.flatMap((s) =>
    s.elements
      .filter(
        (e) =>
          e.id !== element.id &&
          e.type === 'component' &&
          instanceData(e).definitionId === instanceData(element).definitionId,
      )
      .map((e) => ({ e, slide: s.name })),
  );
  const label = (e: CanvasElement) => {
    const v = activityValues(project, e);
    return String(v.title || v.name || e.name || '活动');
  };
  const peers = activityPeers(project, element);
  return (
    <fieldset>
      <legend>跨页共享活动</legend>
      <p>
        {peers.length > 1
          ? `已共享：${label(element)}（${peers.length}处）`
          : '独立活动；同名不会自动合并。'}
      </p>
      <label>
        使用已有活动
        <select aria-label="使用已有活动" value={choice} onChange={(e) => setChoice(e.target.value)}>
          <option value="">请选择兼容活动</option>
          {candidates.map(({ e, slide }) => (
            <option key={e.id} value={e.id}>
              {slide} · {label(e)}
              {label(e) === label(element) ? '（同名）' : ''}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={!choice}
        onClick={() => {
          command({
            id: 'component.bindActivity',
            instanceId: element.id,
            sourceInstanceId: choice,
          });
          setChoice('');
        }}
      >
        绑定并共享数据
      </button>
      <button
        type="button"
        onClick={() => {
          command({ id: 'component.bindActivity', instanceId: element.id });
          setChoice('');
        }}
      >
        新建独立活动
      </button>
      <p>
        绑定会采用来源活动配置；外观、位置及保存权限独立。清空或重开会影响所有引用，新增独立活动不复制已提交数据。仅共享本次课堂数据。
      </p>
    </fieldset>
  );
}
