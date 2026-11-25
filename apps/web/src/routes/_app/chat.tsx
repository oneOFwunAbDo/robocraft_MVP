import type { MessageDto } from '@friday/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { useRealtime, useServerEvents } from '../../lib/realtime';
import { useMe } from '../_app';

export const Route = createFileRoute('/_app/chat')({ component: Chat });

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
    if (scrollKey) end.current?.scrollIntoView({ behavior: 'smooth' });
  }, [scrollKey]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || !threadId) return;
    if (send({ type: 'message.send', threadId, clientMessageId: crypto.randomUUID(), text: t })) {
      setText('');
      setStreaming({ id: 'pending', text: '' });
    }
  };

  const list = messages.data ?? [];
  return (
    <section className="flex h-[calc(100dvh-8rem)] flex-col md:h-[calc(100dvh-4rem)]">
      <h1 className="mb-4 text-2xl font-semibold">Chat</h1>
      <div className="flex-1 space-y-3 overflow-y-auto pb-4" data-testid="messages">
        {list.length === 0 && !streaming && (
          <p className="mt-16 text-center text-muted">
            Ask Friday anything about the business: “How's stock looking?”
          </p>
        )}
        {list.map((m) => (
          <Bubble key={m.id} kind={m.role} text={m.text} />
        ))}
        {streaming && <Bubble kind="assistant" text={streaming.text || '…'} />}
        <div ref={end} />
      </div>
      <form onSubmit={submit} className="flex gap-2 border-t border-line pt-3">
        <input
          aria-label="Message Friday"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={connected ? 'Message Friday…' : 'Reconnecting…'}
          className="flex-1 rounded-full border border-line bg-card px-4 py-2.5 outline-none focus:border-brand"
        />
        <button
          type="submit"
          disabled={!connected || !text.trim()}
          className="rounded-full bg-brand px-5 font-medium text-brand-ink disabled:opacity-40"
        >
          Send
        </button>
      </form>
    </section>
  );
}

function Bubble({ kind, text }: { kind: MessageDto['role']; text: string }) {
  if (kind === 'notice') {
    return (
      <p className="mx-auto max-w-md rounded-xl border border-warn/50 bg-warn/10 px-3 py-2 text-center text-sm">
        {text}
      </p>
    );
  }
  return (
    <p
      dir="auto"
      className={`max-w-[80%] rounded-2xl px-4 py-2 whitespace-pre-wrap ${
        kind === 'user' ? 'ms-auto bg-brand text-brand-ink' : 'bg-card shadow-sm'
      }`}
    >
      {text}
    </p>
  );
}
