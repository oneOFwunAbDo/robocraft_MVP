import type { MessageDto } from '@friday/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { ArrowUp, Info } from 'lucide-react';
import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api } from '../../lib/api';
import { Markdown } from '../../lib/markdown';
import { useRealtime, useServerEvents } from '../../lib/realtime';
import { useMe } from '../_app';

export const Route = createFileRoute('/_app/chat')({ component: Chat });

/** Starters that fit any business: Friday only knows what the owner has told it. */
const STARTERS = [
  'What do you know about my business so far?',
  'Help me set up my stock list',
  'What can you do for me?',
];

function Chat() {
  const me = useMe().data;
  const threadId = me?.defaultThreadId ?? '';
  const queryClient = useQueryClient();
  const { send, connected } = useRealtime();
  const key = ['messages', threadId];
  const messages = useQuery({
    queryKey: key,
    queryFn: () => api.messages(threadId),
    enabled: !!threadId,
  });
  const [streaming, setStreaming] = useState<{ id: string; text: string } | null>(null);
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);

  const append = (m: MessageDto) =>
    queryClient.setQueryData<MessageDto[]>(key, (old = []) =>
      old.some((x) => x.id === m.id) ? old : [...old, m],
    );

  useServerEvents((e) => {
    if (e.type === 'message.accepted' && e.message.threadId === threadId) append(e.message);
    if (e.type === 'message.created' && e.message.threadId === threadId) append(e.message);
    if (e.type === 'message.delta' && e.threadId === threadId)
      setStreaming((s) => ({
        id: e.messageId,
        text: (s?.id === e.messageId ? s.text : '') + e.text,
      }));
    if (e.type === 'message.done' && e.threadId === threadId) {
      setStreaming(null);
      append(e.message);
    }
  });

  const scrollKey = `${messages.data?.length ?? 0}:${streaming?.text.length ?? -1}`;
  useEffect(() => {
    if (scrollKey) end.current?.scrollIntoView({ block: 'end' });
  }, [scrollKey]);

  const post = (value: string) => {
    const t = value.trim();
    if (!t || !threadId) return;
    if (send({ type: 'message.send', threadId, clientMessageId: crypto.randomUUID(), text: t })) {
      setText('');
      setStreaming({ id: 'pending', text: '' });
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    post(text);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      post(text);
    }
  };

  const list = messages.data ?? [];
  return (
    <section className="mx-auto flex min-h-[calc(100dvh-8.5rem)] max-w-3xl flex-col">
      <h1 className="sr-only">Chat</h1>
      <div className="flex-1 space-y-6 pb-6" data-testid="messages">
        {list.length === 0 && !streaming && (
          <div className="mt-[10vh] animate-rise">
            <span className="mb-5 inline-flex size-10 items-center justify-center rounded-lg bg-brand text-lg font-bold text-brand-foreground">
              F
            </span>
            <p className="text-2xl font-semibold tracking-tight">
              Hi{me ? ` ${me.member.displayName}` : ''}. What's going on in the business?
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Ask about anything, or tell Friday something to remember. It only knows what you tell
              it.
            </p>
            <div className="mt-6 grid gap-2 sm:grid-cols-3">
              {STARTERS.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={!connected}
                  onClick={() => post(s)}
                  className="rounded-lg border bg-card px-3.5 py-3 text-start text-sm text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {list.map((m) => (
          <Message key={m.id} kind={m.role} text={m.text} />
        ))}
        {streaming && <Message kind="assistant" text={streaming.text} pending />}
        <div ref={end} className="h-1" />
      </div>
      <form
        onSubmit={submit}
        className="sticky bottom-4 flex items-end gap-2 rounded-xl border bg-card p-2 focus-within:border-ring/60"
      >
        <textarea
          aria-label="Message Friday"
          value={text}
          rows={1}
          dir="auto"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          placeholder={connected ? 'Message Friday' : 'Reconnecting…'}
          className="max-h-40 min-h-9 flex-1 resize-none bg-transparent px-2.5 py-2 text-sm outline-none [field-sizing:content] placeholder:text-muted-foreground"
        />
        <Button
          type="submit"
          size="icon"
          aria-label="Send"
          disabled={!connected || !text.trim()}
          className="size-9"
        >
          <ArrowUp aria-hidden />
        </Button>
      </form>
    </section>
  );
}

function Message({
  kind,
  text,
  pending,
}: {
  kind: MessageDto['role'];
  text: string;
  pending?: boolean;
}) {
  if (kind === 'notice') {
    return (
      <div className="flex animate-rise items-start gap-2.5 rounded-lg border bg-card/60 px-3.5 py-3 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <div dir="auto">
          <Markdown text={text} />
        </div>
      </div>
    );
  }
  if (kind === 'user') {
    return (
      <div className="flex animate-rise justify-end">
        <div
          dir="auto"
          className="max-w-[85%] rounded-xl bg-secondary px-3.5 py-2.5 text-sm whitespace-pre-wrap"
        >
          {text}
        </div>
      </div>
    );
  }
  return (
    <div className="flex animate-rise gap-3">
      <span
        aria-hidden
        className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-brand text-xs font-bold text-brand-foreground"
      >
        F
      </span>
      <div dir="auto" className="min-w-0 flex-1 text-sm leading-relaxed">
        <span className="sr-only">Friday: </span>
        {pending && !text ? (
          <span className="inline-flex gap-1 py-2" role="status" aria-label="Friday is thinking">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="size-1.5 animate-pulse rounded-full bg-muted-foreground"
                style={{ animationDelay: `${i * 160}ms` }}
              />
            ))}
          </span>
        ) : (
          <Markdown text={text} />
        )}
      </div>
    </div>
  );
}
