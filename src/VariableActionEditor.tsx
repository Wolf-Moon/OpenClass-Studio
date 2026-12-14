import type { DataAction, DataExpression, DataVariable } from './components/data';
import { DataValueEditor, dataDefaults } from './DataValueEditor';
import { Expression } from './ConditionEditor';
export type VariableChoice = DataVariable & { label: string };
export function ValueExpressionEditor({
  value,
  onChange,
  variables,
  label,
  type,
}: {
  value: DataExpression;
  onChange: (v: DataExpression) => void;
  variables: VariableChoice[];
  label: string;
  type?: string;
}) {
  const mode = 'literal' in value ? 'fixed' : 'variable' in value ? 'variable' : 'calculation';
  return (
    <fieldset>
      <legend>{label}</legend>
      <label>
        内容来源
        <select
          value={mode}
          onChange={(e) =>
            onChange(
              e.target.value === 'fixed'
                ? { literal: structuredClone(dataDefaults[type ?? 'number']) }
                : e.target.value === 'variable'
                  ? { variable: variables[0].name }
                  : { op: 'add', args: [{ literal: 0 }, { literal: 0 }] },
            )
          }
        >
          <option value="fixed">直接填写</option>
          <option value="variable" disabled={!variables.length}>
            其他变量
          </option>
          <option value="calculation">计算结果</option>
        </select>
      </label>
      {'literal' in value && (
        <DataValueEditor
          label={label}
          value={value.literal}
          fixedType={type}
          onChange={(literal) => onChange({ literal })}
        />
      )}
      {'variable' in value && (
        <label>
          取值变量
          <select value={value.variable} onChange={(e) => onChange({ variable: e.target.value })}>
            {!variables.some((v) => v.name === value.variable) && (
              <option value={value.variable}>{value.variable}</option>
            )}
            {variables.map((v) => (
              <option key={v.name} value={v.name}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {mode === 'calculation' && (
        <Expression
          value={value}
          onChange={onChange}
          variables={variables.map((v) => ({ name: v.name, label: v.label }))}
          depth={0}
        />
      )}
    </fieldset>
  );
}
export function VariableActionEditor({
  action,
  onChange,
  variables,
}: {
  action: DataAction;
  onChange: (v: DataAction) => void;
  variables: VariableChoice[];
}) {
  const variable = variables.find((v) => v.name === action.variable),
    type = variable?.type ?? 'number';
  const decrease =
    action.operation === 'increment' &&
    action.value &&
    'op' in action.value &&
    action.value.op === 'sub' &&
    'literal' in action.value.args[0] &&
    action.value.args[0].literal === 0;
  const toggle =
    action.operation === 'set' &&
    action.value &&
    'op' in action.value &&
    action.value.op === 'not' &&
    'variable' in action.value.args[0] &&
    action.value.args[0].variable === action.variable;
  const operation = decrease ? 'decrease' : toggle ? 'toggle' : action.operation;
  const ops: Record<string, string> = {
    set: '设为',
    ...(type === 'number' ? { increment: '增加', decrease: '减少' } : {}),
    ...(type === 'boolean' ? { toggle: '切换是／否' } : {}),
    ...(type === 'list'
      ? { push: '添加到末尾', pop: '删除最后一项', insert: '插入一项', remove: '删除指定项' }
      : {}),
    ...(type === 'dictionary' ? { setKey: '设置某项内容', deleteKey: '删除某个名称' } : {}),
    ...(['string', 'list', 'dictionary'].includes(type) ? { clear: '清空' } : {}),
  };
  const changeOperation = (op: string) => {
    const a: DataAction = {
      type: 'updateData',
      variable: action.variable,
      operation: (op === 'decrease'
        ? 'increment'
        : op === 'toggle'
          ? 'set'
          : op) as DataAction['operation'],
    };
    if (op === 'toggle') a.value = { op: 'not', args: [{ variable: action.variable }] };
    else if (op === 'decrease') a.value = { op: 'sub', args: [{ literal: 0 }, { literal: 1 }] };
    else if (['set', 'increment', 'push', 'insert', 'setKey'].includes(op))
      a.value = {
        literal: op === 'increment' ? 1 : op === 'set' ? structuredClone(dataDefaults[type]) : '',
      };
    if (['insert', 'remove'].includes(op)) a.index = { literal: 0 };
    if (['setKey', 'deleteKey'].includes(op)) a.key = { literal: '名称' };
    onChange(a);
  };
  const fields: ('value' | 'index' | 'key')[] = [];
  if (!toggle && ['set', 'increment', 'push', 'insert', 'setKey'].includes(action.operation))
    fields.push('value');
  if (['insert', 'remove'].includes(action.operation)) fields.push('index');
  if (['setKey', 'deleteKey'].includes(action.operation)) fields.push('key');
  return (
    <div className="variable-action-editor">
      <label>
        要修改的变量
        <select
          value={action.variable}
          onChange={(e) => {
            const v = variables.find((v) => v.name === e.target.value)!;
            onChange({
              type: 'updateData',
              variable: v.name,
              operation: 'set',
              value: { literal: structuredClone(dataDefaults[v.type]) },
            });
          }}
        >
          <option value="" disabled>
            请选择变量
          </option>
          {variables.map((v) => (
            <option key={v.name} value={v.name}>
              {v.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        操作
        <select value={operation} onChange={(e) => changeOperation(e.target.value)}>
          {!Object.hasOwn(ops, operation) && (
            <option value={operation}>原有操作（请检查变量类型）</option>
          )}
          {Object.entries(ops).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {fields.map((field) => (
        <ValueExpressionEditor
          key={field}
          label={field === 'value' ? '修改值' : field === 'index' ? '列表位置（从0开始）' : '名称'}
          type={
            field === 'index'
              ? 'number'
              : field === 'key'
                ? 'string'
                : action.operation === 'set'
                  ? type
                  : action.operation === 'increment'
                    ? 'number'
                    : undefined
          }
          value={
            field === 'value' && decrease
              ? (action.value as { args: DataExpression[] }).args[1]
              : (action[field] ?? { literal: field === 'key' ? '' : 0 })
          }
          variables={variables}
          onChange={(v) =>
            onChange({
              ...action,
              [field]: field === 'value' && decrease ? { op: 'sub', args: [{ literal: 0 }, v] } : v,
            })
          }
        />
      ))}
    </div>
  );
}
