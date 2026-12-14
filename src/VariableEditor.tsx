import { DataValueEditor } from './DataValueEditor';
import { useState, type Dispatch } from 'react';
import type { EditorState, Action } from './store';
import { currentSlide } from './store';
import { validateHostVariables, validateHostDataProject } from './hostData';
import type { DataVariable } from './components/data';
export function VariableEditor({
  state,
  dispatch,
}: {
  state: EditorState;
  dispatch: Dispatch<Action>;
}) {
  const [scope, setScope] = useState<'global' | 'page'>('page'),
    [error, setError] = useState('');
  const vars = (scope === 'global' ? state.project.variables : currentSlide(state).variables) ?? [];
  function commit(variables: DataVariable[]) {
    try {
      validateHostVariables(variables);
      const project = {
        ...state.project,
        ...(scope === 'global'
          ? { variables }
          : {
              slides: state.project.slides.map((s) =>
                s.id === state.slideId ? { ...s, variables } : s,
              ),
            }),
      };
      validateHostDataProject(project);
      dispatch({ type: 'variables.set', scope, variables });
      setError('');
    } catch (e) {
      setError(String(e));
    }
  }
  return (
    <details>
      <summary>全局与页面变量</summary>
      <select
        aria-label="变量作用域"
        value={scope}
        onChange={(e) => setScope(e.target.value as typeof scope)}
      >
        <option value="page">本页局部变量</option>
        <option value="global">全课件全局变量</option>
      </select>
      <p>
        页面变量在重新进入页面时重置；全局变量在本次放映中跨页保留。选中组件后，可在“组件内部变量初始值”中调整内部起始值。
      </p>
      {vars.map((v, i) => (
        <fieldset key={scope + ':' + i}>
          <label>
            变量名
            <input
              key={v.name}
              defaultValue={v.name}
              onBlur={(e) =>
                commit(vars.map((x, j) => (i === j ? { ...x, name: e.target.value } : x)))
              }
            />
          </label>
          <label>
            类型
            <select
              value={v.type}
              onChange={(e) => {
                const type = e.target.value as DataVariable['type'];
                commit(
                  vars.map((x, j) =>
                    i === j
                      ? {
                          ...x,
                          type,
                          initial: {
                            number: 0,
                            string: '',
                            boolean: false,
                            list: [],
                            dictionary: {},
                          }[type],
                        }
                      : x,
                  ),
                );
              }}
            >
              {['number', 'string', 'boolean', 'list', 'dictionary'].map((t, i) => (
                <option value={t} key={t}>
                  {['数值', '文字', '是／否', '列表', '字典（名称—内容）'][i]}
                </option>
              ))}
            </select>
          </label>
          <DataValueEditor
            label="初始值"
            fixedType={v.type}
            value={v.initial}
            onChange={(initial) => commit(vars.map((x, j) => (i === j ? { ...x, initial } : x)))}
          />
          <button onClick={() => commit(vars.filter((_, j) => i !== j))}>删除变量</button>
        </fieldset>
      ))}
      <button
        onClick={() => {
          let n = vars.length + 1;
          while (vars.some((v) => v.name === '变量' + n)) n++;
          commit([...vars, { name: '变量' + n, type: 'number', initial: 0 }]);
        }}
      >
        添加变量
      </button>
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
