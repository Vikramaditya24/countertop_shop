import { AlertCircle, Check, Loader2, PencilLine } from 'lucide-react';
import type { SaveStatus as Status } from '../hooks/useAutosave';

interface Props {
  status: Status;
  savedAt: Date | null;
  error: string | null;
  onRetry: () => void;
}

export function SaveStatus({ status, savedAt, error, onRetry }: Props) {
  const time = savedAt?.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return (
    <div className={`save-status ${status}`} role="status" aria-live="polite">
      {status === 'saved' && <><Check size={15} aria-hidden="true" /> {time ? `Saved ${time}` : 'All changes saved'}</>}
      {status === 'dirty' && <><PencilLine size={15} aria-hidden="true" /> Unsaved changes</>}
      {status === 'saving' && <><Loader2 size={15} className="spin" aria-hidden="true" /> Saving…</>}
      {status === 'error' && (
        <>
          <AlertCircle size={15} aria-hidden="true" /> Couldn’t save{error ? `: ${error}` : ''}
          <button type="button" className="link-btn" onClick={onRetry}>Retry</button>
        </>
      )}
    </div>
  );
}
