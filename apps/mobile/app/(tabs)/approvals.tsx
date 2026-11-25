import type { ApprovalDto } from '@friday/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FlatList, RefreshControl, Text } from 'react-native';
import { ApprovalCard } from '../../src/approval-card';
import { useClient } from '../../src/client';
import { unlockToConfirm } from '../../src/confirm';
import { useTheme } from '../../src/theme';
import { Screen } from '../../src/ui';

export default function Approvals() {
  const t = useTheme();
  const { api } = useClient();
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ['approvals', 'all'], queryFn: () => api.approvals('all') });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['approvals'] });

  /** Approving money goes to Confirming, then needs device unlock and a confirm (ADR-0009). */
  const act = useMutation({
    mutationFn: async (v: {
      a: ApprovalDto;
      kind: 'decide' | 'confirm';
      d: 'approve' | 'reject';
    }) => {
      let a = v.a;
      if (v.kind === 'decide') a = await api.decide(a.id, v.d, 'app');
      if (a.state === 'Confirming' && v.d === 'approve') {
        if (!(await unlockToConfirm(a.summary))) return;
        await api.confirm(a.id, 'approve');
      } else if (v.kind === 'confirm') {
        await api.confirm(a.id, v.d);
      }
    },
    onSettled: refresh,
  });

  return (
    <Screen>
      <FlatList
        data={list.data ?? []}
        keyExtractor={(a) => a.id}
        contentContainerStyle={{ padding: 16, gap: 12 }}
        refreshControl={<RefreshControl refreshing={list.isFetching} onRefresh={refresh} />}
        ListEmptyComponent={
          <Text style={{ color: t.muted, textAlign: 'center', marginTop: 64 }}>
            Nothing waiting. Friday asks here before spending money.
          </Text>
        }
        renderItem={({ item }) => (
          <ApprovalCard
            approval={item}
            busy={act.isPending && act.variables?.a.id === item.id}
            onDecide={(d) => act.mutate({ a: item, kind: 'decide', d })}
            onConfirm={(d) => act.mutate({ a: item, kind: 'confirm', d })}
          />
        )}
      />
    </Screen>
  );
}
