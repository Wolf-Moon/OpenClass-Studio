import { useEffect, useRef, useState } from 'react';
export function NumberField({
  label,
  value,
  onChange,
  min = -100000,
  max = 100000,
  step = 1,
  mixed = false,
  commitOnBlur = false,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  mixed?: boolean;
  commitOnBlur?: boolean;
}) {
  const [draft, setDraft] = useState(mixed ? '' : String(value)),
    [focused, setFocused] = useState(false),
    latest = useRef(value);
  const original = useRef(value),
    cancelled = useRef(false);
  const [error, setError] = useState('');
  latest.current = value;
  useEffect(() => {
    if (!focused) setDraft(mixed ? '' : String(Number(value.toFixed(4))));
  }, [value, focused, mixed]);
  const valid = (raw: string) =>
    raw.trim() !== '' && Number.isFinite(Number(raw)) && Number(raw) >= min && Number(raw) <= max;
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  return (
    <label>
      {label}
      <input
        aria-label={label}
        placeholder={mixed ? '多个值' : undefined}
        type="number"
        min={Number.isFinite(min) ? min : undefined}
        max={Number.isFinite(max) ? max : undefined}
        step={step}
        value={draft}
        onFocus={() => {
          original.current = latest.current;
          setError('');
          setFocused(true);
          setDraft(mixed ? '' : String(Number(latest.current.toFixed(4))));
        }}
        onChange={(event) => {
          setDraft(event.target.value);
          if (!commitOnBlur && valid(event.target.value))
            onChange(clamp(Number(event.target.value)));
        }}
        onBlur={(event) => {
          const cancelledByParent = event.currentTarget.dataset.cancelled === 'true';
          delete event.currentTarget.dataset.cancelled;
          if (!cancelled.current && !cancelledByParent) {
            if (valid(draft)) {
              if (Number(draft) !== latest.current || mixed) onChange(Number(draft));
            } else if (!(mixed && !draft))
              setError(Number.isFinite(min) && Number.isFinite(max) ? `请输入 ${min} 至 ${max} 的数值，已保留最后有效值` : `请输入有效数值，已保留最后有效值`);
          }
          cancelled.current = false;
          setFocused(false);
          setDraft(mixed ? '' : String(Number(latest.current.toFixed(4))));
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            cancelled.current = true;
            if (!commitOnBlur) onChange(original.current);
            event.currentTarget.blur();
          }
        }}
      />
      {error && (
        <span role="alert" className="hint">
          {error}
        </span>
      )}
    </label>
  );
}
