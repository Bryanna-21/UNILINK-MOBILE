import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { api } from '../api/client';
import { isCategoryMuted } from './notificationPrefs';
import { isRealtimeConnected } from '../realtime/socket';

// STATUS: REAL — closes a gap that was invisible from the backend
// side: POST /profile/push-token and the actual Expo push-sending
// pipeline (push.util.js, notifyUsers.middleware.js) were BOTH
// already fully built and wired into real controllers (exams,
// courses, messages). But nothing on mobile ever requested
// notification permission, fetched a device push token, or called
// that registration endpoint — so every user's pushToken in the
// database was always null, and every one of those real push sends
// was silently, permanently skipped (see push.util.js's own
// no-token-is-not-an-error handling). This file is the missing other
// half, not new backend work.
//
// Push tokens only exist on a physical device with a real Expo
// project ID — they are not available on the iOS Simulator (Android
// emulators with Play Services CAN get one). getExpoPushTokenAsync
// will throw in an unsupported environment; that's treated as a
// silent no-op here, exactly like push.util.js treats a null token
// on the backend, not as an error to surface to the user — someone
// testing in a simulator should not see a scary alert about a
// feature that fundamentally cannot work there.

// Foreground display behavior: without this handler, a push arriving
// while the app is OPEN is received by the OS but never shown as a
// visible alert/sound — the default behavior on both platforms is to
// suppress foreground notifications entirely, which reads as "push
// doesn't work" during exactly the kind of quick manual test someone
// does right after wiring this up.
//
// Also checks notificationPrefs' client-side category mute here —
// see that file's own header comment for exactly what this does and
// does NOT do (it only ever suppresses the foreground alert; it
// cannot stop the server from sending, and has no effect on
// background/closed-app OS notifications).
async function getNotificationsModule(): Promise<typeof import('expo-notifications') | null> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    return null;
  }

  try {
    const Notifications = await import('expo-notifications');
    return Notifications;
  } catch (err) {
    console.log('[push] Notifications module unavailable in this runtime:', err);
    return null;
  }
}

let handlerConfigured = false;

async function configureNotificationHandler(): Promise<typeof import('expo-notifications') | null> {
  const Notifications = await getNotificationsModule();
  if (!Notifications) return null;

  if (!handlerConfigured) {
    Notifications.setNotificationHandler({
      handleNotification: async (notification) => {
        const type = notification.request.content.data?.type as string | undefined;
        // An SOS alert is never muted by a notification preference, and is never hidden because the live connection is up:
        // its own screen (useEmergencyAlerts) is separate from the notification banner below.
        const isEmergency = type === 'emergency_alert';
        const muted = isEmergency ? false : await isCategoryMuted(type);
        // While the live connection is up the in-app banner already shows ordinary notifications (components/InAppNotificationBanner),
        // so the phone's own banner would be a duplicate. With no live connection, push works exactly as before.
        const hidden = !isEmergency && (muted || isRealtimeConnected());
        return {
          shouldShowBanner: !hidden,
          shouldShowList: !hidden,
          shouldPlaySound: !hidden,
          shouldSetBadge: false,
        };
      },
    });
    handlerConfigured = true;
  }

  return Notifications;
}

export async function registerForPushNotifications(): Promise<void> {
  try {
    const Notifications = await configureNotificationHandler();
    if (!Notifications) return;

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      // Deliberately silent, no Alert — a user declining notification
      // permission is a normal, common, entirely valid choice, not an
      // error state the app should nag about here. If a dedicated
      // "enable notifications" settings flow is ever built, THAT is
      // the right place to explain what's missing and offer to
      // re-prompt — not this background registration call.
      return;
    }

    if (Platform.OS === 'android') {
      // Incoming calls: maximum importance, a long vibration, shown on the lock screen. The server
      // sends call pushes on this channel (channelId "calls").
      await Notifications.setNotificationChannelAsync('calls', {
        name: 'Calls',
        importance: Notifications.AndroidImportance.MAX,
        sound: 'default',
        vibrationPattern: [0, 500, 300, 500, 300, 500],
        enableVibrate: true,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      });
      await Notifications.setNotificationChannelAsync('messages', {
        name: 'Messages',
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'default',
        lightColor: '#FF6B4A',
        vibrationPattern: [0, 200, 150, 200],
      });
      await Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
      // The loud one. An SOS for an admin is sent on this channel (the server sets channelId
      // "emergency"): maximum importance so it sounds and pops up, a long vibration, shown on the
      // lock screen, and allowed through Do Not Disturb if the person has granted that.
      await Notifications.setNotificationChannelAsync('emergency', {
        name: 'Emergency alerts',
        importance: Notifications.AndroidImportance.MAX,
        sound: 'default',
        vibrationPattern: [0, 600, 300, 600, 300, 600],
        enableVibrate: true,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        bypassDnd: true,
      });
    }

    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    const tokenResponse = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );

    await api.post('/profile/push-token', { pushToken: tokenResponse.data });
  } catch (err) {
    // Covers: simulator/emulator without push capability, no network
    // to reach Expo's token service, or the registration API call
    // itself failing. None of these should ever block or interrupt
    // whatever screen triggered this (see call site in _layout.tsx —
    // fired once after successful auth, never awaited by the UI).
    console.log('[push] Registration skipped or failed (non-fatal):', err);
  }
}
