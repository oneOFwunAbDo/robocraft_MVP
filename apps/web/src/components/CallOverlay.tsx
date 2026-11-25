import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useCall } from '../lib/call';
import { ApprovalCard } from './ApprovalCard';

export function CallOverlay() {
  const call = useCall();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const lineCount = call.lines.length;
  useEffect(() => {
    if (lineCount > 0) end.current?.scrollIntoView({ behavior: 'smooth' });
  }, [lineCount]);

  if (call.phase === 'idle') return null;

  if (call.phase === 'ringing') {
    return (
      <div
        className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-sm rounded-3xl bg-ink p-5 text-paper shadow-2xl"
        role="alertdialog"
        aria-label="Incoming call"
      >
        <div className="flex items-center gap-3">
          <span className="animate-ring inline-flex size-12 items-center justify-center rounded-full bg-brand text-2xl">
            📞
          </span>
          <div>
            <div className="text-lg font-semibold">Friday is calling</div>
            <div className="line-clamp-2 text-sm opacity-80">{call.reason}</div>
          </div>
        </div>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => void call.decline()}
            className="flex-1 rounded-full bg-bad py-2.5 font-medium text-white"
          >
            Decline
          </button>
          <button
            type="button"
            onClick={() => void call.answer()}
            className="flex-1 rounded-full bg-good py-2.5 font-medium text-white"
          >
            Answer
          </button>
        </div>
      </div>
    );
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!typed.trim()) return;
    call.say(typed.trim());
    setTyped('');
  };

  const confirm = async (d: 'approve' | 'reject') => {
    setBusy(true);
    try {
      await call.confirmApproval(d);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 md:items-center"
      role="dialog"
      aria-label="Call with Friday"
    >
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-3xl bg-card shadow-2xl">
        <header className="flex items-center gap-3 border-b border-line p-4">
          <span className="inline-flex size-10 items-center justify-center rounded-full bg-brand text-brand-ink">
            ج
          </span>
          <div className="flex-1">
            <div className="font-semibold">Friday</div>
            <div className="text-xs text-muted">
              {call.phase === 'connecting' && 'Connecting…'}
              {call.phase === 'live' &&
                (call.listening
                  ? '● Listening'
                  : 'Type to talk (no microphone support in this browser)')}
              {call.phase === 'ended' && 'Call ended'}
            </div>
          </div>
          {call.phase === 'ended' ? (
            <button
              type="button"
              onClick={call.dismiss}
              className="rounded-full border border-line px-4 py-2 text-sm"
            >
              Close
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void call.hangUp()}
              className="rounded-full bg-bad px-4 py-2 text-sm font-medium text-white"
            >
              Hang up
            </button>
          )}
        </header>
        <div className="flex-1 space-y-2 overflow-y-auto p-4" data-testid="call-transcript">
          {call.lines.map((l) => (
            <p
              key={l.id}
              className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${l.who === 'you' ? 'ms-auto bg-brand text-brand-ink' : 'bg-paper'}`}
            >
              {l.text}
            </p>
          ))}
          {call.note && <p className="text-center text-sm text-muted">{call.note}</p>}
          <div ref={end} />
        </div>
        {call.confirm && (
          <div className="border-t border-line p-4">
            <ApprovalCard approval={call.confirm} busy={busy} onConfirm={(d) => void confirm(d)} />
          </div>
        )}
        {call.phase === 'live' && (
          <form onSubmit={submit} className="flex gap-2 border-t border-line p-3">
            <input
              aria-label="Say something"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="Say something…"
              className="min-w-0 flex-1 rounded-full border border-line bg-paper px-4 py-2 outline-none focus:border-brand"
            />
            <button type="submit" className="rounded-full bg-ink px-4 py-2 text-sm text-paper">
              Send
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
