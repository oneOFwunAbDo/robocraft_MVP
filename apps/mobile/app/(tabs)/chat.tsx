import type { MessageDto } from '@friday/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useClient, useServerEvents } from '../../src/client';
import { useTheme } from '../../src/theme';
import { Button, Screen } from '../../src/ui';

const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

export default function Chat() {
  const t = useTheme();
  const { api, send, connected } = useClient();
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: api.me });
  const threadId = me.data?.defaultThreadId ?? '';
  const key = ['messages', threadId];
  const messages = useQuery({
    queryKey: key,
    queryFn: () => api.messages(threadId),
    enabled: !!threadId,
  });
  const [streaming, setStreaming] = useState<{ id: string; text: string } | null>(null);
  const [text, setText] = useState('');
  const list = useRef<FlatList<MessageDto>>(null);

  const append = (m: MessageDto) =>
    queryClient.setQueryData<MessageDto[]>(key, (old = []) =>
      old.some((x) => x.id === m.id) ? old : [...old, m],
    );

  useServerEvents((e) => {
    if (
      (e.type === 'message.accepted' || e.type === 'message.created') &&
      e.message.threadId === threadId
    )
      append(e.message);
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

  const submit = () => {
    const body = text.trim();
    if (!body || !threadId) return;
    if (send({ type: 'message.send', threadId, clientMessageId: uuid(), text: body })) {
      setText('');
      setStreaming({ id: 'pending', text: '' });
    }
  };

  const data = [...(messages.data ?? [])];
  if (streaming)
    data.push({
      id: 'streaming',
      threadId,
      role: 'assistant',
      text: streaming.text || '…',
      createdAt: '',
    });

  return (
    <Screen>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }} keyboardVerticalOffset={90}>
        <FlatList
          ref={list}
          data={data}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 16, gap: 10, flexGrow: 1 }}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={
            <Text style={{ color: t.muted, textAlign: 'center', marginTop: 64 }}>
              Ask Friday anything about the business: “How's stock looking?”
            </Text>
          }
          renderItem={({ item }) => <Bubble role={item.role} text={item.text} />}
        />
        <View style={[styles.composer, { borderTopColor: t.line, backgroundColor: t.card }]}>
          <TextInput
            value={text}
            onChangeText={setText}
            onSubmitEditing={submit}
            placeholder={connected ? 'Message Friday…' : 'Reconnecting…'}
            placeholderTextColor={t.muted}
            style={[styles.input, { borderColor: t.line, color: t.ink }]}
          />
          <Button title="Send" onPress={submit} disabled={!connected || !text.trim()} />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function Bubble({ role, text }: { role: MessageDto['role']; text: string }) {
  const t = useTheme();
  if (role === 'notice')
    return (
      <Text style={{ color: t.muted, textAlign: 'center', fontSize: 13, paddingHorizontal: 24 }}>
        {text}
      </Text>
    );
  const mine = role === 'user';
  return (
    <View
      style={[
        styles.bubble,
        mine
          ? { alignSelf: 'flex-end', backgroundColor: t.brand }
          : {
              alignSelf: 'flex-start',
              backgroundColor: t.card,
              borderColor: t.line,
              borderWidth: 1,
            },
      ]}
    >
      <Text style={{ color: mine ? t.brandInk : t.ink, fontSize: 16 }}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  composer: { flexDirection: 'row', gap: 8, padding: 12, borderTopWidth: 1 },
  input: { flex: 1, borderWidth: 1, borderRadius: 24, paddingHorizontal: 16, fontSize: 16 },
  bubble: { maxWidth: '85%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
});
