import { Keyboard, Mic, MicOff, Phone, PhoneOff, SendHorizontal } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useCall } from '../lib/call';
import { ApprovalCard } from './ApprovalCard';

/**
 * The call: an incoming-call card, then a full-screen night surface with live captions. Friday's
 * latest words are large; earlier lines fade above them.
 */
export function CallOverlay() {
  const call = useCall();
  const [typed, setTyped] = useState('');
  const [keyboard, setKeyboard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const end = useRef<HTMLDivElement>(null);

  const lineCount = call.lines.length;
  const lastLength = call.lines.at(-1)?.text.length ?? 0;
  useEffect(() => {
    if (lineCount > 0 || lastLength > 0) end.current?.scrollIntoView({ block: 'end' });
  }, [lineCount, lastLength]);

  const live = call.phase === 'live';
  useEffect(() => {
    if (!live) return;
    setSeconds(0);
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [live]);

  // Without a microphone in this browser, typing is the way to talk.
  useEffect(() => {
    if (live && !call.listening) setKeyboard(true);
  }, [live, call.listening]);

  if (call.phase === 'idle') return null;

  if (call.phase === 'ringing') {
    return (
      <div
        className="fixed inset-x-3 bottom-[max(env(safe-area-inset-bottom),0.75rem)] z-50 mx-auto max-w-sm animate-rise rounded-3xl bg-night p-5 text-[#e6e9e4] shadow-[0_30px_60px_-20px_rgb(0_0_0/0.6)] md:bottom-6"
        role="alertdialog"
        aria-label="Incoming call"
      >
        <div className="flex items-center gap-4">
          <span className="relative inline-flex size-14 shrink-0 items-center justify-center">
            <span className="absolute inset-0 animate-breathe rounded-full bg-[#7c96ff]/40" />
            <span className="relative inline-flex size-12 items-center justify-center rounded-full bg-[#7c96ff] text-night">
              <Phone className="size-5 animate-ring" aria-hidden />
            </span>
          </span>
          <div className="min-w-0">
            <div className="text-lg font-semibold">Friday is calling</div>
            <div className="line-clamp-2 text-sm text-[#96a0b5]" dir="auto">
              {call.reason}
            </div>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void call.decline()}
            className="btn rounded-full bg-[#c2362f] text-white"
          >
            <PhoneOff className="size-4" aria-hidden />
            Decline
          </button>
          <button
            type="button"
            onClick={() => void call.answer()}
            className="btn rounded-full bg-[#1f7a4d] text-white"
          >
            <Phone className="size-4" aria-hidden />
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

  const status =
    call.phase === 'connecting'
      ? 'Connecting…'
      : call.phase === 'ended'
        ? 'Call ended'
        : call.speaking
          ? 'Friday is talking'
          : call.listening
            ? 'Listening'
            : 'Type to talk';
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const lines = call.lines;

  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade flex-col bg-night text-[#e6e9e4]"
      role="dialog"
      aria-label="Call with Friday"
    >
      <header className="flex items-center gap-3 px-5 pt-[max(env(safe-area-inset-top),1.25rem)] pb-3 md:px-10">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-1 text-lg font-semibold">
            Friday
            <span className="size-1.5 rounded-full bg-[#7c96ff]" aria-hidden />
          </div>
          <div className="text-sm text-[#96a0b5]" aria-live="polite">
            {status}
            {live && <span className="tabular-nums"> · {time}</span>}
          </div>
        </div>
        {call.phase === 'ended' && (
          <button
            type="button"
            onClick={call.dismiss}
            className="btn rounded-full border border-[#26314f] text-[#e6e9e4]"
          >
            Close
          </button>
        )}
      </header>

      <div className="relative min-h-0 flex-1">
        <div
          className="h-full overflow-y-auto px-5 pt-10 pb-6 [mask-image:linear-gradient(to_bottom,transparent,black_18%)] md:px-10"
          data-testid="call-transcript"
        >
          <div className="mx-auto flex max-w-2xl flex-col gap-5">
            {lines.map((l, i) => {
              const latest =
                i === lines.length - 1 || (i === lines.length - 2 && lines.at(-1)?.who === 'you');
              return (
                <p
                  key={l.id}
                  dir="auto"
                  className={`leading-snug transition-[opacity,font-size] duration-300 ${
                    l.who === 'you'
                      ? `self-end text-end text-[#7c96ff] ${latest ? 'text-xl' : 'text-base opacity-50'}`
                      : latest
                        ? 'text-[26px] font-medium md:text-[32px]'
                        : 'text-lg opacity-40'
                  }`}
                >
                  {l.who === 'you' && <span className="sr-only">You: </span>}
                  {l.text.replace(/[*_`]/g, '')}
                </p>
              );
            })}
            {call.interim && (
              <p dir="auto" className="self-end text-end text-xl text-[#7c96ff]/60">
                {call.interim}
              </p>
            )}
            {call.note && <p className="text-center text-sm text-[#96a0b5]">{call.note}</p>}
            <div ref={end} />
          </div>
        </div>
      </div>

      {call.confirm && (
        <div className="mx-auto w-full max-w-2xl px-4 pb-3 text-ink">
          <ApprovalCard approval={call.confirm} busy={busy} onConfirm={(d) => void confirm(d)} />
        </div>
      )}

      {call.phase !== 'ended' && (
        <footer className="mx-auto w-full max-w-2xl px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
          {keyboard && live && (
            <form onSubmit={submit} className="mb-4 flex animate-rise gap-2">
              <input
                aria-label="Say something"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="Say something"
                dir="auto"
                className="min-w-0 flex-1 rounded-2xl border border-[#26314f] bg-night-2 px-4 py-3 text-base text-[#e6e9e4] outline-none placeholder:text-[#96a0b5] focus:border-[#7c96ff]"
              />
              <button
                type="submit"
                aria-label="Send"
                className="btn size-12 shrink-0 rounded-2xl bg-[#7c96ff] p-0 text-night"
              >
                <SendHorizontal className="size-5" aria-hidden />
              </button>
            </form>
          )}
          <div className="flex items-center justify-center gap-6">
            <button
              type="button"
              aria-label={keyboard ? 'Hide keyboard' : 'Type instead'}
              aria-pressed={keyboard}
              onClick={() => setKeyboard((k) => !k)}
              className="btn size-14 rounded-full bg-night-2 p-0 text-[#e6e9e4]"
            >
              <Keyboard className="size-5" aria-hidden />
            </button>
            <button
              type="button"
              onClick={call.interrupt}
              disabled={!call.speaking}
              aria-label={
                call.speaking ? 'Interrupt Friday' : call.listening ? 'Listening' : 'Microphone off'
              }
              className="press relative inline-flex size-20 items-center justify-center rounded-full disabled:opacity-100"
            >
              <span
                className={`absolute inset-0 rounded-full ${call.speaking ? 'animate-breathe bg-[#7c96ff]/45' : call.listening ? 'animate-breathe bg-[#1f7a4d]/40' : 'bg-night-2'}`}
              />
              <span className="relative inline-flex size-16 items-center justify-center rounded-full bg-night-2">
                {call.listening || call.speaking ? (
                  <Mic className="size-6" aria-hidden />
                ) : (
                  <MicOff className="size-6 text-[#96a0b5]" aria-hidden />
                )}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void call.hangUp()}
              aria-label="Hang up"
              className="btn size-14 rounded-full bg-[#c2362f] p-0 text-white"
            >
              <PhoneOff className="size-5" aria-hidden />
            </button>
          </div>
          {call.speaking && (
            <p className="mt-3 text-center text-xs text-[#96a0b5]">Tap the circle to interrupt</p>
          )}
        </footer>
      )}
    </div>
  );
}
