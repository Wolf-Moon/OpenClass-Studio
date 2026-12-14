import type { DataValue } from './components/data';
export const dataDefaults: Record<string, DataValue> = {
  number: 0,
  string: '',
  boolean: false,
  list: [],
  dictionary: {},
  null: null,
};
export function valueKind(value: DataValue) {
  return value === null
    ? 'null'
    : Array.isArray(value)
      ? 'list'
      : typeof value === 'object'
        ? 'dictionary'
        : typeof value;
}
/** JSON is storage only. All teacher input is typed and structured. */
export function DataValueEditor({
  value,
  onChange,
  label = '内容',
  fixedType,
  depth = 0,
}: {
  value: DataValue;
  onChange: (v: DataValue) => void;
  label?: string;
  fixedType?: string;
  depth?: number;
}) {
  const mismatch = !!fixedType && valueKind(value) !== fixedType;
  const kind = mismatch ? valueKind(value) : (fixedType ?? valueKind(value));
  const scalar = kind === 'number' || kind === 'string' || kind === 'boolean' || kind === 'null';
  return (
    <div className="data-value-editor">
      {mismatch && (
        <p role="alert">
          原有值与变量类型不符。
          <button type="button" onClick={() => onChange(structuredClone(dataDefaults[fixedType!]))}>
            改用对应类型的初始值
          </button>
        </p>
      )}
      {!fixedType && (
        <label>
          {label}类型
          <select
            value={kind}
            onChange={(e) => onChange(structuredClone(dataDefaults[e.target.value]))}
          >
            {Object.entries({
              number: '数值',
              string: '文字',
              boolean: '是／否',
              list: '列表',
              dictionary: '名称—内容表',
              null: '空值',
            }).map(([k, t]) => (
              <option
                key={k}
                value={k}
                disabled={depth >= 10 && ['list', 'dictionary'].includes(k)}
              >
                {t}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === 'number' && (
        <label>
          {label}
          <input
            aria-label={label}
            key={String(value)}
            type="number"
            step="any"
            defaultValue={Number(value)}
            onBlur={(e) => {
              const n = e.target.valueAsNumber;
              if (Number.isFinite(n) && Math.abs(n) <= 1e12) {
                e.target.setCustomValidity('');
                onChange(n);
              } else {
                e.target.setCustomValidity('请输入有效数值，绝对值不超过一万亿');
                e.target.reportValidity();
              }
            }}
          />
        </label>
      )}
      {kind === 'string' && (
        <label>
          {label}
          <input
            aria-label={label}
            key={String(value)}
            defaultValue={String(value)}
            maxLength={10000}
            onBlur={(e) => onChange(e.target.value)}
          />
        </label>
      )}
      {kind === 'boolean' && (
        <label>
          {label}
          <select
            aria-label={label}
            value={String(value)}
            onChange={(e) => onChange(e.target.value === 'true')}
          >
            <option value="true">是</option>
            <option value="false">否</option>
          </select>
        </label>
      )}
      {kind === 'null' && <span>空值</span>}
      {!scalar && (
        <fieldset>
          <legend>{label}</legend>
          {kind === 'list' &&
            (value as DataValue[]).map((v, i) => (
              <fieldset key={i}>
                <legend>第{i + 1}项</legend>
                <DataValueEditor
                  value={v}
                  depth={depth + 1}
                  onChange={(n) =>
                    onChange((value as DataValue[]).map((x, j) => (i === j ? n : x)))
                  }
                />
                <button
                  type="button"
                  onClick={() => onChange((value as DataValue[]).filter((_, j) => i !== j))}
                >
                  删除第{i + 1}项
                </button>
              </fieldset>
            ))}
          {kind === 'dictionary' &&
            Object.entries(value as Record<string, DataValue>).map(([key, v]) => (
              <fieldset key={key}>
                <label>
                  名称
                  <input
                    defaultValue={key}
                    maxLength={128}
                    onBlur={(e) => {
                      const name = e.target.value.trim();
                      if (name === key) return;
                      if (
                        !name ||
                        ['__proto__', 'prototype', 'constructor'].includes(name) ||
                        Object.hasOwn(value as object, name)
                      ) {
                        e.target.setCustomValidity('名称不能为空、重复或使用保留名称');
                        e.target.reportValidity();
                        return;
                      }
                      e.target.setCustomValidity('');
                      onChange(
                        Object.fromEntries(
                          Object.entries(value as object).map(([k, x]) => [
                            k === key ? name : k,
                            x,
                          ]),
                        ),
                      );
                    }}
                  />
                </label>
                <DataValueEditor
                  value={v}
                  depth={depth + 1}
                  onChange={(n) => onChange({ ...(value as object), [key]: n })}
                />
                <button
                  type="button"
                  onClick={() =>
                    onChange(
                      Object.fromEntries(
                        Object.entries(value as object).filter(([k]) => k !== key),
                      ),
                    )
                  }
                >
                  删除 {key}
                </button>
              </fieldset>
            ))}
          <button
            type="button"
            disabled={
              (kind === 'list'
                ? (value as unknown[]).length
                : Object.keys(value as object).length) >= 1000
            }
            onClick={() => {
              if (kind === 'list') onChange([...(value as unknown[]), '']);
              else {
                let i = 1;
                while (Object.hasOwn(value as object, '项目' + i)) i++;
                onChange({ ...(value as object), ['项目' + i]: '' });
              }
            }}
          >
            {kind === 'list' ? '添加列表项' : '添加名称与内容'}
          </button>
        </fieldset>
      )}
    </div>
  );
}
