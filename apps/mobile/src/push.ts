import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { IncomingCall } from '../modules/incoming-call';

/**
 * Ringing on Android (ADR-0003): the core sends a high-priority FCM data message
 * ({type: call.incoming}). When the app is in the background or closed, the task below turns it
 * into a high-importance "Friday is calling" notification with Answer and Decline.
 */

export const CALL_CHANNEL = 'calls';
export const CALL_CATEGORY = 'incoming-call';
const BACKGROUND_TASK = 'friday-push';

export type IncomingCallData = { callSessionId: string; reason: string; approvalId?: string };

function asCall(data: unknown): IncomingCallData | null {
  const d = data as Record<string, unknown> | null;
  if (d?.type !== 'call.incoming' || typeof d.callSessionId !== 'string') return null;
  return {
    callSessionId: d.callSessionId,
    reason: typeof d.reason === 'string' ? d.reason : '',
    ...(typeof d.approvalId === 'string' ? { approvalId: d.approvalId } : {}),
  };
}

export async function showIncomingCall(call: IncomingCallData): Promise<void> {
  if (IncomingCall) {
    IncomingCall.show(
      call.callSessionId,
      'Friday is calling',
      call.reason || 'Friday needs you for a moment.',
      35_000,
    );
    return;
  }
  await Notifications.scheduleNotificationAsync({
    identifier: call.callSessionId,
    content: {
      title: 'Friday is calling',
      body: call.reason || 'Friday needs you for a moment.',
      data: { type: 'call.incoming', ...call },
      categoryIdentifier: CALL_CATEGORY,
      priority: Notifications.AndroidNotificationPriority.MAX,
      sticky: true,
    },
    trigger: { channelId: CALL_CHANNEL },
  });
}

TaskManager.defineTask<Notifications.NotificationTaskPayload>(BACKGROUND_TASK, async ({ data }) => {
  const payload = data as { data?: Record<string, unknown>; dataString?: string } | undefined;
  let raw: unknown = payload?.data;
  if (typeof payload?.dataString === 'string') {
    try {
      raw = JSON.parse(payload.dataString);
    } catch {
      // keep raw
    }
  }
  const body = (raw as Record<string, unknown> | undefined) ?? {};
  if (body.type === 'call.cancel' && typeof body.callSessionId === 'string') {
    IncomingCall?.dismiss(body.callSessionId);
    await Notifications.dismissNotificationAsync(body.callSessionId).catch(() => {});
    return;
  }
  const call = asCall(body);
  if (call) await showIncomingCall(call);
});

/** Channels, actions and the background handler. Call once at startup. */
export async function setUpNotifications(): Promise<void> {
  if (Platform.OS !== 'android') return;
  Notifications.setNotificationHandler({
    // In the foreground the realtime socket already shows the call screen.
    handleNotification: async (n) => {
      const inForegroundCall = asCall(n.request.content.data) !== null;
      return {
        shouldShowBanner: !inForegroundCall,
        shouldShowList: true,
        shouldPlaySound: !inForegroundCall,
        shouldSetBadge: false,
      };
    },
  });
  await Notifications.setNotificationChannelAsync(CALL_CHANNEL, {
    name: 'Calls from Friday',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 800, 400, 800, 400, 800],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    bypassDnd: false,
  });
  await Notifications.setNotificationChannelAsync('default', {
    name: 'Friday',
    importance: Notifications.AndroidImportance.HIGH,
  });
  await Notifications.setNotificationCategoryAsync(CALL_CATEGORY, [
    { identifier: 'answer', buttonTitle: 'Answer', options: { opensAppToForeground: true } },
    { identifier: 'decline', buttonTitle: 'Decline', options: { opensAppToForeground: false } },
  ]);
  await Notifications.registerTaskAsync(BACKGROUND_TASK).catch(() => {});
}

/** The FCM token for this phone, or null without permission or Firebase config. */
export async function devicePushToken(): Promise<string | null> {
  if (Platform.OS !== 'android') return null;
  const { status } = await Notifications.requestPermissionsAsync();
  if (status !== 'granted') return null;
  try {
    const token = await Notifications.getDevicePushTokenAsync();
    return typeof token.data === 'string' ? token.data : null;
  } catch {
    return null; // No google-services.json in this build.
  }
}

export const appVersion = (): string => Constants.expoConfig?.version ?? '0.0.0';

/** Answer/Decline taps on the call notification, and taps on the notification itself. */
export function onCallNotificationResponse(
  handler: (action: 'answer' | 'decline' | 'open', call: IncomingCallData) => void,
): () => void {
  const sub = Notifications.addNotificationResponseReceivedListener((r) => {
    const call = asCall(r.notification.request.content.data);
    if (!call) return;
    void Notifications.dismissNotificationAsync(r.notification.request.identifier).catch(() => {});
    handler(
      r.actionIdentifier === 'answer'
        ? 'answer'
        : r.actionIdentifier === 'decline'
          ? 'decline'
          : 'open',
      call,
    );
  });
  // A tap that cold-started the app.
  const last = Notifications.getLastNotificationResponse();
  const call = last ? asCall(last.notification.request.content.data) : null;
  if (last && call) {
    handler(
      last.actionIdentifier === 'answer'
        ? 'answer'
        : last.actionIdentifier === 'decline'
          ? 'decline'
          : 'open',
      call,
    );
    Notifications.clearLastNotificationResponse();
  }
  return () => sub.remove();
}
