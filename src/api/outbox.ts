import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { api } from './client';
import { createOutbox } from '../utils/outbox';
import { isTemporaryFailure } from '../utils/chatUi';

// The one outbox for the whole app (see utils/outbox.ts for the rules). Messages live here, not in a screen, so they are still
// sent if you leave the chat. The message id travels with every attempt so the server never stores a repeat twice.
export const outbox = createOutbox({
  send: async (item) => {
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
