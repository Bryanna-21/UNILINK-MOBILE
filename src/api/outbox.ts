import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { api } from './client';
import { createOutbox, type OutboxItem } from '../utils/outbox';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuthStore } from '../store/authStore';
import { isTemporaryFailure } from '../utils/chatUi';

// A photo or video can take a while on a mobile connection.
const UPLOAD_TIMEOUT_MS = 120000;

// The one outbox for the whole app (see utils/outbox.ts for the rules). Messages live here, not in a screen, so they are still
// sent if you leave the chat. The message id travels with every attempt so the server never stores a repeat twice.
export const outbox = createOutbox({
  send: async (item) => {
    if (item.attachment) {
      // A photo, video or document: sent as a form. The type and name are always filled in, because an empty one can crash
      // React Native's upload code on Android.
      const form = new FormData();
      form.append('file', { uri: item.attachment.uri, name: item.attachment.name || 'file', type: item.attachment.type || 'application/octet-stream' } as any);
      if (item.text) form.append('text', item.text);
      form.append('clientId', item.localId);
      const res = await api.post(`/messages/${item.conversationId}/media`, form, { timeout: UPLOAD_TIMEOUT_MS });
      return res.data?.data;
    }
    const res = await api.post(`/messages/${item.conversationId}/messages`, { text: item.text, clientId: item.localId });
    return res.data?.data;
  },
  isTemporary: isTemporaryFailure,
  describeError: (error) => (error as { response?: { data?: { message?: string } } })?.response?.data?.message,
});

// Unsent messages are kept on the phone, separately for each account, so closing the app does not lose them.
let owner: string | null = null;
let ready = false;
const keyFor = (id: string) => `unilink_outbox_${id}`;

outbox.subscribe(() => {
  if (owner && ready) AsyncStorage.setItem(keyFor(owner), JSON.stringify(outbox.getSnapshot().items)).catch(() => {});
});

async function switchTo(id: string | null) {
  if (id === owner) return;
  owner = id;
  ready = false;
  outbox.replace([]);
  if (!id) return;
  let saved: OutboxItem[] = [];
  try {
    const parsed = JSON.parse((await AsyncStorage.getItem(keyFor(id))) || '[]');
    if (Array.isArray(parsed)) saved = parsed;
  } catch {
    // an unreadable copy is dropped
  }
  if (owner !== id) return; // the account changed while reading
  ready = true;
  // Same message ids as before, so the server never stores one twice.
  outbox.replace([
    ...saved.map((i) => (i.autoRetry || i.status === 'sending' ? { ...i, status: 'failed' as const, autoRetry: true } : i)),
    ...outbox.getSnapshot().items,
  ]);
  outbox.flush();
}

useAuthStore.subscribe((s) => void switchTo(s.user?.id ?? null));
void switchTo(useAuthStore.getState().user?.id ?? null);

// When to try again. The connection coming back is the main one; coming back to the app and a slow timer are safety nets,
// because a phone can report "connected" while the network is still waking up.
NetInfo.addEventListener((state) => {
  if (state.isConnected) outbox.flush();
});
AppState.addEventListener('change', (state) => {
  if (state === 'active') outbox.flush();
});
setInterval(() => {
  if (outbox.hasWaiting()) outbox.flush();
}, 8000);
