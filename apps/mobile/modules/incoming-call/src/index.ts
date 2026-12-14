import { requireOptionalNativeModule } from 'expo';

interface IncomingCallNative {
  show(callSessionId: string, title: string, body: string, timeoutMs: number): void;
  dismiss(callSessionId: string): void;
  setShowOverLockScreen(on: boolean): Promise<void>;
  canRingFullScreen(): boolean;
  notificationsEnabled(): boolean;
  openFullScreenSettings(): void;
}

/** The native ringer (Android); null in builds without it, where calls only show in the app. */
export const IncomingCall = requireOptionalNativeModule<IncomingCallNative>('FridayIncomingCall');
