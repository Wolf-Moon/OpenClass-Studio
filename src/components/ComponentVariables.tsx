import { useRef, useState, type Dispatch } from 'react';
import type { Project, CanvasElement } from '../model';
import type { Action } from '../store';
import type { ComponentDefinition } from './model';
import { definitions } from './resolve';
import { definitionKey } from './model';
import { DataValueEditor } from '../DataValueEditor';
import { instanceData } from './validation';
import { assertProject } from '../projectValidation';
import { writeLibrary } from './library';
import { definitionAssetIds } from './resourceReferences';
export function ComponentVariables({
  project,
  element,
  definition,
  values,
  dispatch,
}: {
  project: Project;
  element: CanvasElement;
  definition: ComponentDefinition;
  values: Record<string, unknown>;
  dispatch: Dispatch<Action>;
}) {
  const latest = useRef(project);
  latest.current = project;
  const [draft, setDraft] = useState(() =>
    structuredClone(definition.variables ?? []).map((v) => ({
      ...v,
      initial: v.parameter ? (values[v.parameter] as typeof v.initial) : v.initial,
    })),
  );
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  if (!draft.length) return null;
  return (
    <details>
      <summary>组件内部变量初始值</summary>
      <p>
        只调整本实例的起始值，放映中由组件自己的交互修改。应用时另存为我的组件，其他实例保持不变。
      </p>
      <fieldset disabled={busy || element.locked}>
        {draft.map((v, i) => (
          <fieldset key={v.name}>
            <legend>
              {v.name}
              {v.parameter ? '（关联组件参数）' : ''}
            </legend>
            <DataValueEditor
              label="初始值"
              fixedType={v.type}
              value={v.initial}
              onChange={(initial) =>
                setDraft(draft.map((x, j) => (i === j ? { ...x, initial } : x)))
              }
            />
          </fieldset>
        ))}
        <button
          onClick={async () => {
            setBusy(true);
            try {
              const base = project,
                next = structuredClone(project),
                d = structuredClone(definition),
                instance = structuredClone(instanceData(element));
              d.componentId = 'user.' + crypto.randomUUID();
              d.componentVersion = '1.0.0';
              d.name = definition.name.slice(0, 50) + '（变量预设）';
              d.variables = draft.map((v) =>
                v.parameter
                  ? { ...v, initial: definition.variables!.find((x) => x.name === v.name)!.initial }
                  : v,
              );
              for (const v of draft)
                if (v.parameter) {
                  instance.overrides[v.parameter] = v.initial;
                  const p = d.parameters.find((p) => p.key === v.parameter);
                  if (p) p.default = v.initial;
                }
              const key = definitionKey(d);
              next.componentDefinitions = { ...definitions(next), [key]: d };
              const e = next.slides.flatMap((s) => s.elements).find((e) => e.id === element.id)!;
              e.props.component = { ...instance, definitionId: key };
              const libraryId = crypto.randomUUID();
              e.props.myComponentLibraryId = libraryId;
              assertProject(next);
              await writeLibrary(libraryId, {
                definition: d,
                assets: Object.fromEntries(
                  [...definitionAssetIds(d)].map((id) => [id, project.assets[id]]),
                ),
                source: 'mine',
              });
              if (latest.current !== base) {
                setMessage('课件已变化，预设已入库；请重新打开本面板后应用。');
                return;
              }
              dispatch({
                type: 'component.customizeVariables',
                base,
                project: next,
                id: element.id,
              });
            } catch (e) {
              setMessage(String(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          另存我的组件并应用
        </button>
      </fieldset>
      <p role="status">{message}</p>
    </details>
  );
}
