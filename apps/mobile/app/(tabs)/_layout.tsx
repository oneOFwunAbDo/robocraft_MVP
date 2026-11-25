import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Tabs } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { useCall } from '../../src/call';
import { useClient, useServerEvents } from '../../src/client';
import { useTheme } from '../../src/theme';

const icon =
  (glyph: string) =>
  ({ focused }: { focused: boolean }) => (
    <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.5 }}>{glyph}</Text>
  );

export default function TabsLayout() {
  const t = useTheme();
  const { api } = useClient();
  const call = useCall();
  const queryClient = useQueryClient();
  const approvals = useQuery({ queryKey: ['approvals'], queryFn: () => api.approvals('open') });
  useServerEvents((e) => {
    if (e.type === 'approval.requested' || e.type === 'approval.updated')
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
    if (e.type === 'onboarding.updated') queryClient.setQueryData(['onboarding'], e.progress);
  });
  const open = approvals.data?.length ?? 0;

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: t.card },
        headerTintColor: t.ink,
        tabBarStyle: { backgroundColor: t.card, borderTopColor: t.line },
        tabBarActiveTintColor: t.brand,
        tabBarInactiveTintColor: t.muted,
        sceneStyle: { backgroundColor: t.paper },
        headerRight: () => (
          <Pressable
            accessibilityRole="button"
            onPress={() => void call.startCall()}
            style={{
              marginRight: 16,
              backgroundColor: t.brand,
              borderRadius: 20,
              paddingHorizontal: 14,
              paddingVertical: 6,
            }}
          >
            <Text style={{ color: t.brandInk, fontWeight: '600' }}>📞 Call Friday</Text>
          </Pressable>
        ),
      }}
    >
      <Tabs.Screen name="chat" options={{ title: 'Chat', tabBarIcon: icon('💬') }} />
      <Tabs.Screen
        name="approvals"
        options={{
          title: 'Approvals',
          tabBarIcon: icon('✅'),
          tabBarBadge: open > 0 ? open : undefined,
        }}
      />
      <Tabs.Screen name="first-day" options={{ title: 'First Day', tabBarIcon: icon('🎮') }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: icon('⚙️') }} />
    </Tabs>
  );
}
