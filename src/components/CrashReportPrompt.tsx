import { useEffect, useRef } from 'react';
import { Alert, Platform } from 'react-native';
import Constants from 'expo-constants';
import { useAuthStore } from '../store/authStore';
import { sendFeedback } from '../api/feedback';
import { readPendingCrash, clearPendingCrash } from '../utils/crashLog';
import { describeCrash, formatCrashReport } from '../utils/crashReport';

// If the app closed unexpectedly last time, ask once whether to send the technical details to the team. It uses the same
// "report a problem" channel as the Settings screen. Nothing is sent unless the person taps "Send details".
export function CrashReportPrompt() {
  const signedIn = useAuthStore((s) => !!s.user);
  const asked = useRef(false);

  useEffect(() => {
    if (!signedIn || asked.current) return;
    asked.current = true;
    readPendingCrash().then((record) => {
      if (!record) return;
      const appVersion = String(Constants.expoConfig?.version ?? '');
      Alert.alert(
        'UniLink closed unexpectedly',
        `${describeCrash(record)} Would you like to send the technical details to help us fix it? They contain no messages or personal information.`,
        [
          { text: 'Not now', style: 'cancel', onPress: () => clearPendingCrash() },
          {
            text: 'Send details',
            onPress: async () => {
              try {
                await sendFeedback({
                  category: 'bug',
                  message: formatCrashReport(record, { appVersion, platform: Platform.OS }),
                  context: {
                    platform: Platform.OS,
                    appVersion,
                    screen: record.screen || 'unknown',
                    userAgent: `UniLink/${appVersion} (${Platform.OS} ${String(Platform.Version)})`,
                  },
                });
                await clearPendingCrash();
                Alert.alert('Thank you', 'The details were sent.');
              } catch {
                Alert.alert('Could not send', 'We will ask again next time.');
              }
            },
          },
        ]
      );
    });
  }, [signedIn]);

  return null;
}
