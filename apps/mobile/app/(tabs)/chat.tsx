import type { MessageDto } from '@friday/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUp } from 'lucide-react-native';
import { useState } from 'react';
import { FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { useClient, useServerEvents } from '../../src/client';
import { RichText } from '../../src/rich-text';
import { radius, theme as t, type } from '../../src/theme';
import { IconButton, Mark, Press, Screen } from '../../src/ui';

const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

/** Starters that fit any business, and show that Friday remembers. */
const STARTERS = [
  'What should I focus on today?',
  'Remember that I prefer short answers',
  'What do you know about me so far?',
];

export default function Chat() {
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

  const submit = (body = text.trim()) => {
    if (!body || !threadId) return;
    if (send({ type: 'message.send', threadId, clientMessageId: uuid(), text: body })) {
      setText('');
      setStreaming({ id: 'pending', text: '' });
    }
  };

  // Newest first: the list is inverted so it opens at the latest message, with no jump.
  const data: MessageDto[] = [...(messages.data ?? [])].reverse();
  if (streaming)
    data.unshift({
      id: 'streaming',
      threadId,
      role: 'assistant',
      text: streaming.text,
      createdAt: '',
    });
  const empty = messages.isSuccess && data.length === 0;
  const canSend = connected && !!text.trim();

  return (
    <Screen>
      <KeyboardAvoidingView behavior="padding" automaticOffset style={{ flex: 1 }}>
        {empty ? (
          <Welcome onPick={submit} disabled={!connected} />
        ) : (
          <FlatList
            inverted
            data={data}
            keyExtractor={(m) => m.id}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12, gap: 18 }}
            renderItem={({ item }) => <Message message={item} />}
          />
        )}
        <View style={styles.composerBar}>
          <View style={styles.composer}>
            <TextInput
              value={text}
              onChangeText={setText}
              multiline
              placeholder={connected ? 'Message Friday' : 'Reconnecting…'}
              placeholderTextColor={t.faint}
              selectionColor={t.brand}
              cursorColor={t.brand}
              style={styles.input}
              testID="composer"
            />
            <IconButton
              icon={ArrowUp}
              label="Send"
              kind={canSend ? 'primary' : 'secondary'}
              size={34}
              disabled={!canSend}
              onPress={() => submit()}
              testID="send"
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function Message({ message }: { message: MessageDto }) {
  if (message.role === 'notice')
    return (
      <View style={styles.notice}>
        <Text style={[type.footnote, { color: t.muted, textAlign: 'center' }]}>{message.text}</Text>
      </View>
    );
  if (message.role === 'user')
    return (
      <View style={styles.mine}>
        <Text style={[type.body, { color: t.brandInk }]} selectable>
          {message.text}
        </Text>
      </View>
    );
  // Friday's words sit on the page, full width, like a person writing to you.
  return message.text ? <RichText text={message.text} /> : <Thinking />;
}

/** Friday is working on a reply: three soft dots. Still dots under reduced motion. */
function Thinking() {
  const reduced = useReducedMotion();
  return (
    <View
      style={{ flexDirection: 'row', gap: 5, paddingVertical: 10 }}
      accessibilityLabel="Friday is thinking"
    >
      {[0, 160, 320].map((delay) => (
        <Animated.View
          key={delay}
          style={[
            styles.dot,
            !reduced && {
              animationName: {
                '0%': { opacity: 0.25 },
                '40%': { opacity: 1 },
                '80%': { opacity: 0.25 },
              },
              animationDuration: 1100,
              animationDelay: delay,
              animationIterationCount: 'infinite',
              animationTimingFunction: 'ease-in-out',
            },
          ]}
        />
      ))}
    </View>
  );
}

function Welcome({ onPick, disabled }: { onPick: (s: string) => void; disabled: boolean }) {
  return (
    <View style={styles.welcome}>
      <Mark size={56} />
      <Text style={[type.largeTitle, { color: t.ink, marginTop: 20 }]}>Hi, I'm Friday</Text>
      <Text style={[type.callout, { color: t.muted, textAlign: 'center', maxWidth: 300 }]}>
        Ask me about the business, tell me what to remember, or tap the phone to talk.
      </Text>
      <View style={{ gap: 8, marginTop: 24, alignSelf: 'stretch' }}>
        {STARTERS.map((s) => (
          <Press key={s} onPress={() => onPick(s)} disabled={disabled} style={styles.starter}>
            <Text style={[type.callout, { color: t.ink }]}>{s}</Text>
          </Press>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  mine: {
    alignSelf: 'flex-end',
    maxWidth: '82%',
    backgroundColor: t.brand,
    borderRadius: 20,
    borderBottomRightRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  notice: {
    alignSelf: 'center',
    maxWidth: '90%',
    backgroundColor: t.card,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: t.muted, opacity: 0.25 },
  composerBar: { paddingHorizontal: 12, paddingTop: 6, paddingBottom: 10 },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    backgroundColor: t.card,
    borderColor: t.line,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 24,
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 6,
  },
  input: { ...type.body, flex: 1, color: t.ink, maxHeight: 132, paddingVertical: 5 },
  welcome: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
  starter: {
    backgroundColor: t.card,
    borderColor: t.line,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
});
