import AsyncStorage from '@react-native-async-storage/async-storage';
import { busyMarkerIsFresh, type CrashRecord } from './crashReport';

// Remembers how the app last failed, so the next launch can offer to send the details. Two sources:
//  1. a JavaScript error that killed the app (we save the message and stack just before it dies);
//  2. a "busy" marker: set before something risky (picking a photo, uploading) and removed when it finishes. If it is still
//     there at the next launch, the app closed in the middle of it, even with no error recorded, which is what happens when
//     the phone runs out of memory.
// Nothing is ever sent without the person tapping "Send details".

const CRASH_KEY = 'unilink.crash.v1';
const BUSY_KEY = 'unilink.busy.v1';

let currentScreen = 'unknown';
let installed = false;

export function setCurrentScreen(screen: string) {
  currentScreen = screen || 'unknown';
}

export function installCrashCatcher() {
  const errorUtils = (globalThis as any).ErrorUtils;
  if (installed || !errorUtils?.setGlobalHandler) return;
  installed = true;
  const previous = errorUtils.getGlobalHandler?.();
  errorUtils.setGlobalHandler((error: any, isFatal?: boolean) => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      try {
        previous?.(error, isFatal);
      } catch {
        // the original handler decides what happens next
      }
    };
    try {
      AsyncStorage.getItem(BUSY_KEY)
        .catch(() => null)
        .then((busyRaw) => {
          let activity: string | undefined;
          try {
            activity = busyRaw ? JSON.parse(busyRaw).label : undefined;
          } catch {
            activity = undefined;
          }
          const record: CrashRecord = {
            kind: 'js-error',
            at: new Date().toISOString(),
            screen: currentScreen,
            activity,
            message: String(error?.message ?? error).slice(0, 300),
            stack: String(error?.stack ?? '').slice(0, 3000),
            fatal: !!isFatal,
          };
          return AsyncStorage.setItem(CRASH_KEY, JSON.stringify(record));
        })
        .then(finish, finish);
      setTimeout(finish, 700); // never hold the app up for long
    } catch {
      finish();
    }
  });
}

export async function beginActivity(label: string) {
  try {
    await AsyncStorage.setItem(BUSY_KEY, JSON.stringify({ label, screen: currentScreen, at: new Date().toISOString() }));
  } catch {
    // diagnostics must never get in the way
  }
}

export async function endActivity() {
  try {
    await AsyncStorage.removeItem(BUSY_KEY);
  } catch {
    // ignore
  }
}

export async function readPendingCrash(): Promise<CrashRecord | null> {
  try {
    const [crashRaw, busyRaw] = await Promise.all([AsyncStorage.getItem(CRASH_KEY), AsyncStorage.getItem(BUSY_KEY)]);
    if (crashRaw) return JSON.parse(crashRaw) as CrashRecord;
    if (busyRaw) {
      const busy = JSON.parse(busyRaw);
      if (busyMarkerIsFresh(busy?.at)) {
        return { kind: 'closed-while-busy', at: busy.at, screen: busy.screen, activity: busy.label };
      }
    }
  } catch {
    // an unreadable record is treated as no record
  }
  return null;
}

export async function clearPendingCrash() {
  try {
    await Promise.all([AsyncStorage.removeItem(CRASH_KEY), AsyncStorage.removeItem(BUSY_KEY)]);
  } catch {
    // ignore
  }
}
