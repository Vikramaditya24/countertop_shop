import { type KeyboardEvent, useId, useState } from 'react';

interface Props {
  id?: string;
  label: string;
  value: number;
  unit?: string;
  step?: number;
  /** Return an error message for a candidate value, or null when it is acceptable. */
  validate: (value: number) => string | null;
  onCommit: (value: number) => void;
}

/**
 * Numeric input that lets the user type freely (including temporarily invalid
 * text such as "1" on the way to "120"), commits only valid values, and shows
 * why a value was rejected. On blur it snaps back to the last valid value.
 */
export function NumberField({ id, label, value, unit = 'in', step = 0.25, validate, onCommit }: Props) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const errorId = `${inputId}-error`;
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const attempt = (text: string) => {
    setDraft(text);
    const n = text.trim() === '' ? NaN : Number(text);
    if (!Number.isFinite(n)) return setError('Enter a number.');
    const message = validate(n);
    setError(message);
    if (!message) onCommit(n);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const base = draft !== null && Number.isFinite(Number(draft)) ? Number(draft) : value;
    const delta = (e.shiftKey ? step * 4 : step) * (e.key === 'ArrowUp' ? 1 : -1);
    attempt(String(Math.round((base + delta) * 1000) / 1000));
  };

  return (
    <div className={`field${error ? ' has-error' : ''}`}>
      <label htmlFor={inputId}>{label}</label>
      <div className="input-unit">
        <input
          id={inputId}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={draft ?? String(value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(e) => attempt(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => { setDraft(null); setError(null); }}
        />
        <span aria-hidden="true">{unit}</span>
      </div>
      {error && <p id={errorId} className="field-error" role="alert">{error}</p>}
    </div>
  );
}
