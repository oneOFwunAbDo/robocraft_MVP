import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { PenLine } from 'lucide-react';
import { useState } from 'react';
import { ApprovalCard } from '../../components/ApprovalCard';
import { Empty, PageHeader, Segmented } from '../../components/ui';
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
    <section className="mx-auto max-w-3xl">
      <PageHeader
        title="Approvals"
        sub="What Friday wants to do that needs your yes. It asks here first, then sends a notification, then calls."
      >
        <Segmented
          label="Show"
          value={show}
          onChange={setShow}
          options={[
            { value: 'open', label: 'Waiting' },
            { value: 'all', label: 'History' },
          ]}
        />
      </PageHeader>
      {error && <p className="mb-3 text-sm text-bad">{error.message}</p>}
      <div className="space-y-3">
        {list.data?.length === 0 && (
          <Empty icon={<PenLine className="size-5" />} title="Nothing needs you right now">
            {show === 'open' ? 'When something does, it shows up here.' : 'No decisions yet.'}
          </Empty>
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
