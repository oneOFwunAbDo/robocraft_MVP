import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Android only (ADR-0003). Push needs a Firebase project: set GOOGLE_SERVICES_JSON to the path of
 * google-services.json when building. Without it the app works, but can't ring when closed.
 */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Friday',
  slug: 'friday',
  scheme: 'friday',
  version: '0.1.0',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  platforms: ['android'],
  android: {
    package: 'app.friday.android',
    ...(process.env.GOOGLE_SERVICES_JSON
      ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON }
      : {}),
    permissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.MODIFY_AUDIO_SETTINGS',
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.USE_FULL_SCREEN_INTENT',
      'android.permission.USE_BIOMETRIC',
      'android.permission.WAKE_LOCK',
    ],
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    ['expo-local-authentication', {}],
    ['expo-notifications', { color: '#d9662b' }],
    '@livekit/react-native-expo-plugin',
    '@config-plugins/react-native-webrtc',
    // Plain http to a server on the local network (development builds).
    ['expo-build-properties', { android: { minSdkVersion: 26, usesCleartextTraffic: true } }],
  ],
  experiments: { typedRoutes: false },
  extra: {
    /** The core's URL as the phone sees it (10.0.2.2 is the host from the Android emulator). */
    apiUrl: process.env.FRIDAY_API_URL ?? 'http://10.0.2.2:3000',
  },
});
