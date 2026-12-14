import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, StyleSheet, Text, TextInput, View } from 'react-native';
import { money } from '../src/approval-card';
import { useCall } from '../src/call';
import { useTheme } from '../src/theme';
import { Button, Card } from '../src/ui';

export default function CallScreen() {
  const t = useTheme();
  const call = useCall();
  const [text, setText] = useState('');
  const list = useRef<FlatList>(null);

  // Opened from the ringing notification: friday://call?id=…&action=answer|decline.
  const link = useLocalSearchParams<{ id?: string; action?: string }>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: act once per link, not per render
  useEffect(() => {
    if (link.id) call.fromLink(link.id, link.action);
  }, [link.id, link.action]);

  useEffect(() => {
    if (call.phase === 'idle' && router.canGoBack()) router.back();
  }, [call.phase]);

  const close = () => {
    call.dismiss();
    if (router.canGoBack()) router.back();
  };
  const send = (s: string) => {
    call.say(s);
    setText('');
  };

  if (call.phase === 'ringing') {
    return (
      <View style={[styles.full, { backgroundColor: '#14161f' }]}>
        <Text style={styles.caller}>Friday</Text>
        <Text style={styles.sub}>is calling…</Text>
        <Text style={[styles.sub, { marginTop: 24, paddingHorizontal: 32, textAlign: 'center' }]}>
          {call.reason}
        </Text>
        <View style={styles.ringButtons}>
          <Button
            title="Decline"
            kind="danger"
            onPress={() => void call.decline()}
            style={{ flex: 1 }}
          />
          <Button
            title="Answer"
            kind="good"
            onPress={() => void call.answer()}
            style={{ flex: 1 }}
            testID="answer"
          />
        </View>
      </View>
    );
  }

  const ended = call.phase === 'ended';
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: t.paper }}>
      <View style={[styles.header, { backgroundColor: t.card, borderBottomColor: t.line }]}>
        <View>
          <Text style={{ color: t.ink, fontSize: 18, fontWeight: '700' }}>Call with Friday</Text>
          <Text style={{ color: t.muted }}>
            {call.phase === 'connecting'
              ? 'Connecting…'
              : ended
                ? 'Call ended'
                : call.mode === 'livekit'
                  ? 'Live · voice'
                  : 'Live'}
          </Text>
        </View>
        {ended ? (
          <Button title="Close" kind="secondary" onPress={close} />
        ) : (
          <Button title="Hang up" kind="danger" onPress={() => void call.hangUp()} />
        )}
      </View>

      {call.confirm && (
        <Card style={{ margin: 16, borderColor: t.brand, borderWidth: 2, gap: 10 }}>
          <Text style={{ color: t.ink, fontWeight: '700', fontSize: 16 }}>
            {call.confirm.summary}
          </Text>
          {call.confirm.amount !== null && (
            <Text style={{ color: t.ink, fontSize: 28, fontWeight: '700' }}>
              {money(call.confirm.amount, call.confirm.currency)}
            </Text>
          )}
          <Text style={{ color: t.muted }}>You said yes. Confirm here to make it happen.</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              title="Confirm"
              kind="good"
              onPress={() => void call.confirmApproval('approve')}
              style={{ flex: 1 }}
            />
            <Button
              title="Cancel"
              kind="secondary"
              onPress={() => void call.confirmApproval('reject')}
            />
          </View>
        </Card>
      )}

      <FlatList
        ref={list}
        data={[...call.lines]}
        keyExtractor={(l) => String(l.id)}
        contentContainerStyle={{ padding: 16, gap: 8, flexGrow: 1 }}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
        ListEmptyComponent={
          call.note ? (
            <Text style={{ color: t.bad, textAlign: 'center' }}>{call.note}</Text>
          ) : undefined
        }
        renderItem={({ item }) => (
          <Text style={{ color: item.who === 'you' ? t.muted : t.ink, fontSize: 16 }}>
            <Text style={{ fontWeight: '700' }}>{item.who === 'you' ? 'You: ' : 'Friday: '}</Text>
            {item.text}
          </Text>
        )}
      />

      {call.mode !== 'livekit' && !ended && (
        <View
          style={{
            padding: 12,
            gap: 8,
            borderTopWidth: 1,
            borderTopColor: t.line,
            backgroundColor: t.card,
          }}
        >
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Yes" kind="secondary" onPress={() => send('Yes')} style={{ flex: 1 }} />
            <Button title="No" kind="secondary" onPress={() => send('No')} style={{ flex: 1 }} />
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              value={text}
              onChangeText={setText}
              onSubmitEditing={() => send(text)}
              placeholder="Say something"
              placeholderTextColor={t.muted}
              style={[styles.input, { borderColor: t.line, color: t.ink }]}
            />
            <Button
              title="Send"
              onPress={() => send(text)}
              disabled={!text.trim() || call.phase !== 'live'}
            />
          </View>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  full: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  caller: { color: '#fff', fontSize: 40, fontWeight: '700' },
  sub: { color: '#c9ccd6', fontSize: 18 },
  ringButtons: {
    position: 'absolute',
    bottom: 64,
    left: 32,
    right: 32,
    flexDirection: 'row',
    gap: 24,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    paddingTop: 48,
    borderBottomWidth: 1,
  },
  input: { flex: 1, borderWidth: 1, borderRadius: 24, paddingHorizontal: 16, fontSize: 16 },
});
