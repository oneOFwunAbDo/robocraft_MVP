import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { ApprovalCard } from '../../components/ApprovalCard';
import { api } from '../../lib/api';

export const Route = createFileRoute('/_app/approvals')({ component: Approvals });

function Approvals() {
  const [show, setShow] = useState<'open' | 'all'>('open');
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ['approvals', show], queryFn: () => api.approvals(show) });
  const done = () => void queryClient.invalidateQueries({ queryKey: ['approvals'] });
  const decide = useMutation({
    mutationFn: (v: { id: string; d: 'approve' | 'reject' }) => api.decide(v.id, v.d),
    onSettled: done,
  });
  const confirm = useMutation({
    mutationFn: (v: { id: string; d: 'approve' | 'reject' }) => api.confirm(v.id, v.d),
    onSettled: done,
  });
  const busy = decide.isPending || confirm.isPending;
  const error = decide.error ?? confirm.error;

  return (
    <section>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Approvals</h1>
        <div className="flex rounded-lg border border-line p-0.5 text-sm">
          {(['open', 'all'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setShow(s)}
              className={`rounded-md px-3 py-1 ${show === s ? 'bg-card shadow-sm' : 'text-muted'}`}
            >
              {s === 'open' ? 'Waiting' : 'History'}
            </button>
          ))}
        </div>
      </div>
      {error && <p className="mb-3 text-sm text-bad">{error.message}</p>}
      <div className="space-y-3">
        {list.data?.length === 0 && (
          <p className="mt-16 text-center text-muted">
            Nothing needs you right now. Friday will ask here, then push, then call.
          </p>
        )}
        {list.data?.map((a) => (
          <ApprovalCard
            key={a.id}
            approval={a}
            busy={busy}
            onDecide={(d) => decide.mutate({ id: a.id, d })}
            onConfirm={(d) => confirm.mutate({ id: a.id, d })}
          />
        ))}
      </div>
    </section>
  );
}
