import { type ApprovalDto, type CallJoinDto, CoreToWorker } from '@friday/contracts';
import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { api } from './api';
import { useServerEvents, wsUrl } from './realtime';
import { getToken } from './session';
import { canListen, type Listener, listen, Speaker } from './speech';

export type CallPhase = 'idle' | 'ringing' | 'connecting' | 'live' | 'ended';

export interface Line {
  readonly id: number;
  readonly who: 'you' | 'friday';
  readonly text: string;
  readonly turnId: string;
}

export interface CallState {
  readonly phase: CallPhase;
  readonly callSessionId: string | null;
  readonly reason: string | null;
  readonly lines: readonly Line[];
  /** A spoken "yes" waiting for the on-screen confirm (ADR-0009). */
  readonly confirm: ApprovalDto | null;
  readonly listening: boolean;
  readonly note: string | null;
}

interface CallApi extends CallState {
  startCall(): Promise<void>;
  answer(): Promise<void>;
  decline(): Promise<void>;
  hangUp(): Promise<void>;
  say(text: string): void;
  confirmApproval(decision: 'approve' | 'reject'): Promise<void>;
  dismiss(): void;
}

let lineSeq = 0;
const nextId = () => ++lineSeq;

const idle: CallState = {
  phase: 'idle',
  callSessionId: null,
  reason: null,
  lines: [],
  confirm: null,
  listening: false,
  note: null,
};

const CallContext = createContext<CallApi | null>(null);

export function CallProvider({ lang, children }: { lang: 'en' | 'ar'; children: ReactNode }) {
  const [state, setState] = useState<CallState>(idle);
  const queryClient = useQueryClient();
  const brain = useRef<WebSocket | null>(null);
  const listener = useRef<Listener | null>(null);
  const speaker = useRef(new Speaker(lang));
  const turn = useRef({ n: 0, current: null as string | null });
  const patch = useCallback((p: Partial<CallState>) => setState((s) => ({ ...s, ...p })), []);

  const teardown = useCallback(() => {
    listener.current?.stop();
    listener.current = null;
    speaker.current.stop();
    brain.current?.close();
    brain.current = null;
  }, []);

  useEffect(() => teardown, [teardown]);

  const sendTurn = useCallback(
    (text: string) => {
      const ws = brain.current;
      if (ws?.readyState !== WebSocket.OPEN) return;
      const turnId = `t${++turn.current.n}`;
      turn.current.current = turnId;
      ws.send(JSON.stringify({ type: 'brain.turn', turnId, text, lang }));
      setState((s) => ({ ...s, lines: [...s.lines, { id: nextId(), who: 'you', text, turnId }] }));
    },
    [lang],
  );

  const connect = useCallback(
    (join: CallJoinDto) => {
      if (join.mode !== 'browser') {
        patch({ phase: 'live', note: 'This call is on your phone. Answer it in the Friday app.' });
        return;
      }
      const ws = new WebSocket(wsUrl('/brain', getToken() ?? ''));
      brain.current = ws;
      ws.onopen = () => {
        ws.send(
          JSON.stringify({ type: 'brain.open', version: 1, callSessionId: join.callSessionId }),
        );
        patch({ phase: 'live' });
        listener.current = listen(lang, {
          onFinal: (text) => sendTurn(text),
          onSpeechStart: () => {
            // Barge-in: stop Friday mid-sentence when the person starts talking.
            speaker.current.stop();
            const current = turn.current.current;
            if (current) ws.send(JSON.stringify({ type: 'brain.cancel', turnId: current }));
          },
        });
        patch({ listening: listener.current !== null });
      };
      ws.onmessage = (raw) => {
        const parsed = CoreToWorker.safeParse(JSON.parse(String(raw.data)));
        if (!parsed.success) return;
        const m = parsed.data;
        if (m.type === 'brain.delta') {
          speaker.current.push(m.text);
          setState((s) => {
            const last = s.lines.at(-1);
            if (last?.who === 'friday' && last.turnId === m.turnId) {
              return {
                ...s,
                lines: [...s.lines.slice(0, -1), { ...last, text: last.text + m.text }],
              };
            }
            return {
              ...s,
              lines: [...s.lines, { id: nextId(), who: 'friday', text: m.text, turnId: m.turnId }],
            };
          });
        } else if (m.type === 'brain.done') {
          speaker.current.flush();
        } else if (m.type === 'brain.error') {
          patch({ note: m.message });
        } else if (m.type === 'brain.action' && m.action === 'hangup') {
          void hangUpRef.current();
        }
      };
      ws.onclose = () => {
        listener.current?.stop();
        listener.current = null;
      };
    },
    [lang, sendTurn, patch],
  );

  const hangUp = useCallback(async () => {
    const id = state.callSessionId;
    if (brain.current?.readyState === WebSocket.OPEN)
      brain.current.send(JSON.stringify({ type: 'brain.close', reason: 'hangup' }));
    teardown();
    patch({ phase: 'ended', listening: false, confirm: null });
    if (id) await api.endCall(id).catch(() => {});
    void queryClient.invalidateQueries();
  }, [state.callSessionId, teardown, queryClient, patch]);
  const hangUpRef = useRef(hangUp);
  hangUpRef.current = hangUp;

  useServerEvents((e) => {
    if (e.type === 'call.incoming') {
      if (state.phase === 'live' || state.phase === 'connecting') return;
      setState({ ...idle, phase: 'ringing', callSessionId: e.callSessionId, reason: e.reason });
    } else if (e.type === 'call.updated' && e.callSessionId === state.callSessionId) {
      if (e.state === 'Missed' || e.state === 'Declined' || e.state === 'Ended') {
        if (state.phase === 'ringing' || e.state === 'Ended') {
          teardown();
          patch({ phase: e.state === 'Ended' ? 'ended' : 'idle', listening: false });
        }
      }
    } else if (e.type === 'approval.confirm') {
      patch({ confirm: e.approval });
    } else if (e.type === 'approval.updated' && state.confirm?.id === e.approvalId) {
      if (e.state !== 'Confirming') patch({ confirm: null });
    }
  });

  const value: CallApi = {
    ...state,
    startCall: async () => {
      setState({ ...idle, phase: 'connecting' });
      try {
        const join = await api.startCall();
        patch({ callSessionId: join.callSessionId });
        connect(join);
      } catch (error) {
        patch({ phase: 'ended', note: String((error as Error).message) });
      }
    },
    answer: async () => {
      const id = state.callSessionId;
      if (!id) return;
      patch({ phase: 'connecting' });
      try {
        connect(await api.answerCall(id));
      } catch (error) {
        patch({ phase: 'ended', note: String((error as Error).message) });
      }
    },
    decline: async () => {
      const id = state.callSessionId;
      setState(idle);
      if (id) await api.declineCall(id).catch(() => {});
    },
    hangUp,
    say: sendTurn,
    confirmApproval: async (decision) => {
      const a = state.confirm;
      if (!a) return;
      await api.confirm(a.id, decision);
      patch({ confirm: null });
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
      sendTurn(
        decision === 'approve'
          ? '[I confirmed it on the screen.]'
          : '[I cancelled it on the screen.]',
      );
    },
    dismiss: () => setState(idle),
  };
  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
}

export function useCall(): CallApi {
  const ctx = useContext(CallContext);
  if (!ctx) throw new Error('useCall outside CallProvider');
  return ctx;
}

export const speechSupported = canListen;
