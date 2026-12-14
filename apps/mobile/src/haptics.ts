import * as Haptics from 'expo-haptics';

/**
 * One haptic per meaningful event, fired with the visual it belongs to, never on its own
 * (many phones have haptics off). Not on scroll, typing, sending or tab switches.
 */
const quiet = (p: Promise<void>) => void p.catch(() => {});

export const haptic = {
  /** A call answered, an approval given, a memory saved. */
  success: () => quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** Something failed: a wrong password, a request refused. */
  error: () => quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
  /** A firm commit: hanging up, forgetting a memory, rejecting. */
  firm: () => quiet(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  /** A light commit: a choice ticking over. */
  tick: () => quiet(Haptics.selectionAsync()),
};
