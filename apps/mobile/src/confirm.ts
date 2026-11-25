import * as LocalAuthentication from 'expo-local-authentication';

/**
 * Device unlock before confirming money or something irreversible (ADR-0009).
 * Falls back to the device PIN; a phone with no lock at all is allowed through, since the
 * on-screen tap is still the deliberate act.
 */
export async function unlockToConfirm(summary: string): Promise<boolean> {
  const enrolled =
    (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
  const level = await LocalAuthentication.getEnrolledLevelAsync();
  if (!enrolled && level === LocalAuthentication.SecurityLevel.NONE) return true;
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: 'Confirm with Friday',
    promptSubtitle: summary.slice(0, 120),
    cancelLabel: 'Cancel',
    disableDeviceFallback: false,
  });
  return result.success;
}
