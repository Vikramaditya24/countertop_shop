import { useCallback, useEffect, useRef, useState } from 'react';

export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error';

interface Options<T> {
  value: T;
  save: (value: T) => Promise<void>;
  /** True for a brand-new document that has never been saved. */
  initiallyDirty: boolean;
  delayMs?: number;
}

/**
 * Debounced autosave. Saves are serialized, and if the value changes while a
 * save is in flight, another save runs afterwards, so the last edit always lands.
 */
export function useAutosave<T>({ value, save, initiallyDirty, delayMs = 800 }: Options<T>) {
  const [status, setStatus] = useState<SaveStatus>(initiallyDirty ? 'dirty' : 'saved');
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);

  const latest = useRef(value);
  latest.current = value;
  const saveRef = useRef(save);
  saveRef.current = save;
  const lastSaved = useRef<T | typeof NEVER>(initiallyDirty ? NEVER : value);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const running = useRef<Promise<void> | null>(null);

  const flush = useCallback(async (): Promise<void> => {
    clearTimeout(timer.current);
    if (running.current) {
      await running.current;
    }
    if (lastSaved.current === latest.current) return;
    const toSave = latest.current;
    setStatus('saving');
    const run = (async () => {
      try {
        await saveRef.current(toSave);
        lastSaved.current = toSave;
        setSavedAt(new Date());
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Save failed');
        setStatus('error');
        throw e;
      }
    })();
    running.current = run.catch(() => undefined).finally(() => { running.current = null; });
    try {
      await run;
    } catch {
      return;
    }
    if (lastSaved.current !== latest.current) await flush();
    else setStatus('saved');
  }, []);

  useEffect(() => {
    if (lastSaved.current === value) return;
    setStatus((s) => (s === 'saving' ? s : 'dirty'));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), delayMs);
    return () => clearTimeout(timer.current);
  }, [value, delayMs, flush]);

  // Save anything pending when leaving the page, and warn on tab close.
  useEffect(() => () => void flush(), [flush]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (lastSaved.current !== latest.current || running.current) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  return { status, savedAt, error, saveNow: flush };
}

const NEVER = Symbol('never-saved');
