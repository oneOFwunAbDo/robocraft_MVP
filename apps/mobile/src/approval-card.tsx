import type { ApprovalDto } from '@friday/contracts';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from './theme';
import { Button, Card } from './ui';

const tierLabel: Record<string, string> = {
  T0_READ: 'Read',
  T1_REVERSIBLE: 'Reversible',
  T2_FINANCIAL: 'Money',
  T3_LEGAL_IRREVERSIBLE: 'Legal / irreversible',
};

export const money = (amount: number | null, currency: string | null) =>
  amount === null
    ? null
    : `${amount.toLocaleString(undefined, { maximumFractionDigits: 3 })} ${currency ?? ''}`.trim();

export function ApprovalCard(props: {
  approval: ApprovalDto;
  busy?: boolean;
  onDecide?: (d: 'approve' | 'reject') => void;
  onConfirm?: (d: 'approve' | 'reject') => void;
}) {
  const t = useTheme();
  const a = props.approval;
  const open = !['Approved', 'Rejected', 'Expired'].includes(a.state);
  const confirming = a.state === 'Confirming';
  const amount = money(a.amount, a.currency);
  const tone =
    a.state === 'Approved'
      ? t.good
      : a.state === 'Rejected'
        ? t.bad
        : confirming
          ? t.brand
          : t.muted;
  return (
    <Card style={confirming ? { borderColor: t.brand, borderWidth: 2 } : undefined}>
      <View style={styles.row}>
        <Text style={[styles.chip, { borderColor: t.line, color: t.ink }]}>
          {tierLabel[a.riskTier] ?? a.riskTier}
        </Text>
        <Text style={{ color: tone, fontWeight: '600', fontSize: 12 }}>{a.state}</Text>
      </View>
      <Text style={[styles.summary, { color: t.ink }]}>{a.summary}</Text>
      {amount && <Text style={[styles.amount, { color: t.ink }]}>{amount}</Text>}
      {confirming && (
        <Text style={{ color: t.muted, marginTop: 6 }}>
          You said yes on the call. Money only moves after you confirm here.
        </Text>
      )}
      {open && (
        <View style={[styles.row, { marginTop: 14 }]}>
          {confirming ? (
            <>
              <Button
                title={`Confirm ${amount ?? ''}`.trim()}
                kind="good"
                busy={props.busy}
                onPress={() => props.onConfirm?.('approve')}
                style={{ flex: 1 }}
              />
              <Button
                title="Cancel"
                kind="secondary"
                disabled={props.busy}
                onPress={() => props.onConfirm?.('reject')}
              />
            </>
          ) : (
            <>
              <Button
                title="Approve"
                kind="good"
                busy={props.busy}
                onPress={() => props.onDecide?.('approve')}
                style={{ flex: 1 }}
              />
              <Button
                title="Reject"
                kind="secondary"
                disabled={props.busy}
                onPress={() => props.onDecide?.('reject')}
              />
            </>
          )}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'space-between' },
  chip: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
    fontSize: 12,
  },
  summary: { fontSize: 18, fontWeight: '600', marginTop: 10 },
  amount: { fontSize: 30, fontWeight: '700', marginTop: 4 },
});
