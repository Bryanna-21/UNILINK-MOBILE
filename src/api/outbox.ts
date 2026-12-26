import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { api } from './client';
import { createOutbox } from '../utils/outbox';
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
