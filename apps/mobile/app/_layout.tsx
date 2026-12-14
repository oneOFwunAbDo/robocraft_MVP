import { registerGlobals } from '@livekit/react-native';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { Redirect, Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import { IncomingCall } from '../modules/incoming-call';
import { CallProvider } from '../src/call';
import { ClientProvider, useClient } from '../src/client';
import { appVersion, devicePushToken, setUpNotifications } from '../src/push';
import { SessionProvider, useSession } from '../src/session';
import { useTheme } from '../src/theme';

registerGlobals();
void setUpNotifications();

export default function RootLayout() {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 5_000 } } }),
  );
  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <ClientProvider>
          <CallProvider>
            <Gate />
          </CallProvider>
        </ClientProvider>
      </SessionProvider>
    </QueryClientProvider>
  );
}

function Gate() {
  const t = useTheme();
  const { ready, token } = useSession();
  const segments = useSegments();
  if (!ready)
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: t.paper,
        }}
      >
        <ActivityIndicator color={t.brand} />
      </View>
    );
  const onSignIn = segments[0] === 'sign-in';
  return (
    <>
      <StatusBar style="auto" />
      {!token && !onSignIn && <Redirect href="/sign-in" />}
      {token && <RegisterDevice />}
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: t.card },
          headerTintColor: t.ink,
          contentStyle: { backgroundColor: t.paper },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="sign-in" options={{ title: 'Friday', headerShown: false }} />
        <Stack.Screen
          name="call"
          options={{ presentation: 'fullScreenModal', headerShown: false }}
        />
      </Stack>
    </>
  );
}

/** Sends this phone's push token to the core so Friday can ring it. */
function RegisterDevice() {
  const { api } = useClient();
  const me = useQuery({ queryKey: ['me'], queryFn: api.me });
  const memberId = me.data?.member.id;
  useEffect(() => {
    if (!memberId) return;
    void (async () => {
      const token = await devicePushToken(); // also asks for notification permission
      // Android 14+ can block full-screen calls; without them Friday's call is only a banner.
      if (IncomingCall && !IncomingCall.canRingFullScreen()) {
        Alert.alert(
          'Let Friday ring like a call',
          'Allow full-screen calls so Friday can wake your screen when it calls you.',
          [
            { text: 'Not now', style: 'cancel' },
            { text: 'Allow', onPress: () => IncomingCall?.openFullScreenSettings() },
          ],
        );
      }
      if (token)
        await api
          .registerDevice({ platform: 'android', pushToken: token, appVersion: appVersion() })
          .catch(() => {});
    })();
  }, [api, memberId]);
  return null;
}
