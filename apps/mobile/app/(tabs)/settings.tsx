import { useMutation, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { useClient } from '../../src/client';
import { useSession } from '../../src/session';
import { useTheme } from '../../src/theme';
import { Button, Card, Screen } from '../../src/ui';

export default function Settings() {
  const t = useTheme();
  const { api, connected } = useClient();
  const session = useSession();
  const me = useQuery({ queryKey: ['me'], queryFn: api.me });
  const rules = useQuery({ queryKey: ['rules'], queryFn: api.rules });
  const review = useMutation({ mutationFn: api.review });
  const daily = useMutation({ mutationFn: (on: boolean) => api.dailyReview(on, 9) });

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
        <Card style={{ gap: 4 }}>
          <Text style={{ color: t.ink, fontSize: 18, fontWeight: '700' }}>
            {me.data?.tenant.name ?? '…'}
          </Text>
          <Text style={{ color: t.muted }}>
            {me.data?.member.displayName} · {me.data?.member.role} ·{' '}
            {connected ? 'online' : 'reconnecting'}
          </Text>
          <Text style={{ color: t.muted, fontSize: 12 }}>{session.apiUrl}</Text>
        </Card>

        <Card style={{ gap: 10 }}>
          <Text style={{ color: t.ink, fontWeight: '700', fontSize: 16 }}>Daily check</Text>
          <Text style={{ color: t.muted }}>
            Friday checks stock, orders what it may, and asks you about the rest.
          </Text>
          <Button
            title={review.isSuccess ? 'Queued ✓' : 'Run it now'}
            busy={review.isPending}
            onPress={() => review.mutate()}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              title="Every day at 9"
              kind="secondary"
              busy={daily.isPending}
              onPress={() => daily.mutate(true)}
              style={{ flex: 1 }}
            />
            <Button
              title="Off"
              kind="secondary"
              disabled={daily.isPending}
              onPress={() => daily.mutate(false)}
            />
          </View>
        </Card>

        <Card style={{ gap: 8 }}>
          <Text style={{ color: t.ink, fontWeight: '700', fontSize: 16 }}>Rules</Text>
          {(rules.data ?? []).length === 0 && (
            <Text style={{ color: t.muted }}>No rules yet. Friday asks about everything.</Text>
          )}
          {(rules.data ?? []).map((r) => (
            <Text key={r.id} style={{ color: r.state === 'Active' ? t.ink : t.muted }}>
              {r.state === 'Active' ? '● ' : '○ '}
              {r.sentence ??
                `${r.riskTier}: ${r.mode}${r.spendLimit !== null ? ` up to ${r.spendLimit} ${r.currency ?? ''}` : ''}`}
              {r.state !== 'Active' ? ` (${r.state})` : ''}
            </Text>
          ))}
        </Card>

        <Button
          title="Sign out"
          kind="secondary"
          onPress={() => {
            void session.signOut();
            router.replace('/sign-in');
          }}
        />
      </ScrollView>
    </Screen>
  );
}
