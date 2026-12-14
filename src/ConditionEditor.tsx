import { DataValueEditor } from './DataValueEditor';
import type { DataExpression } from './components/data';
const operations: Record<string, [string, number]> = {
  type: ['数据类型', 1],
  eq: ['等于', 2],
  ne: ['不等于', 2],
  gt: ['大于', 2],
  gte: ['大于或等于', 2],
  lt: ['小于', 2],
  lte: ['小于或等于', 2],
  and: ['同时满足', 2],
  or: ['满足任一', 2],
  not: ['不满足', 1],
  length: ['数量 / 长度', 1],
  get: ['读取列表项 / 字典项', 2],
  has: ['包含键 / 项', 2],
  add: ['加', 2],
  sub: ['减', 2],
  mul: ['乘', 2],
  div: ['除', 2],
  mod: ['取余', 2],
  min: ['较小值', 2],
  max: ['较大值', 2],
  concat: ['连接文字', 2],
  join: ['连接列表', 2],
  if: ['如果 / 则 / 否则', 3],
  randomInt: ['随机整数', 2],
};
export function ConditionEditor({
  value,
  onChange,
  variables,
}: {
  value?: DataExpression;
  onChange: (v?: DataExpression) => void;
  variables: { name: string; label: string }[];
}) {
  return (
    <fieldset className="condition-editor">
      <legend>执行条件</legend>
      <label>
        <input
          type="checkbox"
          checked={value !== undefined}
          onChange={(e) =>
            onChange(
              e.target.checked
                ? {
                    op: 'eq',
                    args: [
                      variables[0] ? { variable: variables[0].name } : { literal: true },
                      { literal: true },
                    ],
                  }
                : undefined,
            )
          }
        />
        仅在满足条件时执行
      </label>
      {value !== undefined ? (
        <Expression value={value} onChange={onChange} variables={variables} depth={0} />
      ) : (
        <small>每次触发均允许执行</small>
      )}
    </fieldset>
  );
}
export function Expression({
  value,
  onChange,
  variables,
  depth,
}: {
  value: DataExpression;
  onChange: (v: DataExpression) => void;
  variables: { name: string; label: string }[];
  depth: number;
}) {
  if ('hostVariable' in value)
    return (
      <fieldset>
        <legend>读取课件变量</legend>
        <label>
          变量（global.全局名称 / page.页面名称）
          {typeof value.hostVariable === 'string' ? <input
            value={value.hostVariable}
            onChange={(e) => onChange({ ...value, hostVariable: e.target.value })}
          /> : <Expression value={value.hostVariable} variables={variables} depth={depth + 1} onChange={(hostVariable) => onChange({ ...value, hostVariable })} />}
        </label>
        <DataValueEditor
          label="变量不存在时的备用值"
          value={value.fallback}
          onChange={(fallback) => onChange({ ...value, fallback })}
        />
      </fieldset>
    );
  const kind =
    'op' in value
      ? value.op
      : 'variable' in value
        ? 'variable'
        : 'parameter' in value
          ? 'parameter'
          : value.literal === null
            ? 'null'
            : typeof value.literal === 'object'
              ? 'data'
              : typeof value.literal;
  const options = [
    ['variable', '变量'],
    ['number', '数字'],
    ['string', '文字'],
    ['boolean', '是 / 否'],
    ['null', '空值'],
    ...Object.entries(operations).map(([k, v]) => [k, v[0]]),
  ];
  return (
    <div style={{ borderLeft: '2px solid #cbd5e1', paddingLeft: 8, margin: '8px 0' }}>
      <select
        aria-label="条件类型"
        value={kind}
        onChange={(e) => {
          const k = e.target.value;
          if (operations[k])
            onChange({
              op: k,
              args: ['and', 'or', 'not'].includes(k)
                ? k === 'not'
                  ? [value]
                  : [value, { literal: true }]
                : Array.from({ length: operations[k][1] }, (_, i) =>
                    'op' in value
                      ? (value.args[i] ?? { literal: 0 })
                      : i === 0
                        ? value
                        : { literal: 0 },
                  ),
            });
          else if (k === 'variable') onChange({ variable: variables[0]?.name ?? '' });
          else
            onChange({
              literal: k === 'number' ? 0 : k === 'boolean' ? true : k === 'null' ? null : '',
            });
        }}
      >
        {options.map(([k, label]) => (
          <option
            key={k}
            value={k}
            disabled={(k === 'variable' && !variables.length) || (depth >= 10 && !!operations[k])}
          >
            {label}
          </option>
        ))}
        {!options.some(([k]) => k === kind) && (
          <option value={kind}>已有{kind === 'parameter' ? '参数引用' : '复合数据'}（保留）</option>
        )}
      </select>
      {'variable' in value && (
        <select
          aria-label="条件变量"
          value={value.variable}
          onChange={(e) => onChange({ variable: e.target.value })}
        >
          {!variables.some((v) => v.name === value.variable) && (
            <option value={value.variable}>{value.variable || '请先定义变量'}</option>
          )}
          {variables.map((v) => (
            <option key={v.name} value={v.name}>
              {v.label}
            </option>
          ))}
        </select>
      )}
      {'literal' in value && typeof value.literal === 'number' && (
        <input
          aria-label="条件数字"
          type="number"
          step="any"
          key={String(value.literal)}
          defaultValue={value.literal}
          onBlur={(e) => {
            const n = e.target.valueAsNumber;
            if (Number.isFinite(n) && Math.abs(n) <= 1e12) onChange({ literal: n });
            else e.target.value = String(value.literal);
          }}
        />
      )}
      {'literal' in value && typeof value.literal === 'string' && (
        <input
          aria-label="条件文字"
          key={value.literal}
          defaultValue={value.literal}
          maxLength={10000}
          onBlur={(e) => onChange({ literal: e.target.value })}
        />
      )}
      {'literal' in value && typeof value.literal === 'boolean' && (
        <select
          aria-label="条件真假"
          value={String(value.literal)}
          onChange={(e) => onChange({ literal: e.target.value === 'true' })}
        >
          <option value="true">是</option>
          <option value="false">否</option>
        </select>
      )}
      {'op' in value &&
        value.args.map((arg, i) => (
          <div key={i}>
            <small>{value.op === 'if' ? ['如果', '则', '否则'][i] : `第 ${i + 1} 项`}</small>
            <Expression
              value={arg}
              depth={depth + 1}
              variables={variables}
              onChange={(v) =>
                onChange({ ...value, args: value.args.map((a, j) => (i === j ? v : a)) })
              }
            />
          </div>
        ))}
      {kind === 'data' && 'literal' in value && (
        <DataValueEditor value={value.literal} onChange={(literal) => onChange({ literal })} />
      )}
      {'parameter' in value && <small>{value.parameter}</small>}
    </div>
  );
}
