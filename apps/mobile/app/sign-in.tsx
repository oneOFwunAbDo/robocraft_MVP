import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, StyleSheet, Text, TextInput, View } from 'react-native';
import { devToken, useSession } from '../src/session';
import { useTheme } from '../src/theme';
import { Button } from '../src/ui';

export default function SignIn() {
  const t = useTheme();
  const session = useSession();
  const [name, setName] = useState('');
  const [business, setBusiness] = useState('');
  const [apiUrl, setApiUrl] = useState(session.apiUrl);
  const [busy, setBusy] = useState(false);
  const input = [styles.input, { borderColor: t.line, color: t.ink, backgroundColor: t.card }];

  const go = async () => {
    setBusy(true);
    await session.signIn(
      devToken(business || 'My business', name || 'Owner'),
      apiUrl.replace(/\/$/, ''),
    );
    setBusy(false);
    router.replace('/chat');
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={[styles.wrap, { backgroundColor: t.paper }]}>
      <Text style={[styles.logo, { color: t.brand }]}>Friday · جمعة</Text>
      <Text style={[styles.lead, { color: t.muted }]}>
        Your business partner. It works, and calls you when it needs you.
      </Text>
      <View style={styles.form}>
        <TextInput
          placeholder="Your name"
          placeholderTextColor={t.muted}
          value={name}
          onChangeText={setName}
          style={input}
        />
        <TextInput
          placeholder="Business name"
          placeholderTextColor={t.muted}
          value={business}
          onChangeText={setBusiness}
          style={input}
        />
        <TextInput
          placeholder="Server"
          placeholderTextColor={t.muted}
          value={apiUrl}
          onChangeText={setApiUrl}
          autoCapitalize="none"
          keyboardType="url"
          style={input}
        />
        <Button title="Start" onPress={() => void go()} busy={busy} disabled={!name.trim()} />
        <Text style={[styles.note, { color: t.muted }]}>
          Development sign-in: anyone can sign in with any name.
        </Text>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'center', padding: 24 },
  logo: { fontSize: 34, fontWeight: '700', textAlign: 'center' },
  lead: { fontSize: 16, textAlign: 'center', marginTop: 8, marginBottom: 32 },
  form: { gap: 12 },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  note: { fontSize: 12, textAlign: 'center' },
});
