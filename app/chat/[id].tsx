import { useState, useCallback, useRef, useMemo, useEffect, useSyncExternalStore } from 'react';
import { View, Text, FlatList, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, KeyboardAvoidingView, Alert, Share } from 'react-native';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { api } from '../../src/api/client';
import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';
import { io, Socket } from 'socket.io-client';
import { useAuthStore } from '../../src/store/authStore';
import { useRealtimeStore } from '../../src/store/realtimeStore';
import { StatusBanner } from '../../src/components/StatusBanner';
import { ReportSheet } from '../../src/components/ReportSheet';
import { outbox } from '../../src/api/outbox';
import { MessageActionSheet } from '../../src/components/MessageActionSheet';
import { TypingDots } from '../../src/components/TypingDots';
import {
  STATUS_COLORS,
  statusOf,
  statusLabel,
  senderLabel,
  groupReactions,
  myReaction,
  availableActions,
  mergeMessages,
  lastMineIndex,
  type ChatMessage,
  type MessageAction,
} from '../../src/utils/chatUi';
import { CallButtons } from '../../src/calls/CallButtons';
import { useColors, Radius, Spacing } from '../../src/constants/theme';

const POLL_INTERVAL_MS = 4000;

const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ??
  Constants.expoConfig?.extra?.apiUrl ??
  'https://unilink-frontend.bryannamanu.workers.dev/api';

const SOCKET_BASE_URL = API_BASE_URL.replace(/\/api\/?$/, '');

export default function ChatDetailScreen() {
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const currentUserId = useAuthStore((s) => s.user?.id);
  const meName = useAuthStore((s) => s.user?.name);
  const meUsername = useAuthStore((s) => s.user?.username);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  // Messages still waiting to be sent live in the shared outbox (src/api/outbox.ts), so they survive leaving this screen and
  // go out by themselves when the connection returns.
  const outboxState = useSyncExternalStore(outbox.subscribe, outbox.getSnapshot);
  const pending = useMemo(
    () =>
      outboxState.items
        .filter((i) => i.conversationId === id)
        .map((i) => ({ localId: i.localId, text: i.text, status: i.status, createdAt: i.createdAt, autoRetry: i.autoRetry, error: i.error })),
    [outboxState.items, id]
  );
  const justSent = useMemo(
    () => outboxState.sent.filter((r) => r.conversationId === id).map((r) => r.message as unknown as ChatMessage),
    [outboxState.sent, id]
  );
  const [sheetMessage, setSheetMessage] = useState<ChatMessage | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conversationType, setConversationType] = useState<
    'direct' | 'course' | 'group' | 'self' | null
  >(null);
  const [isOtherTyping, setIsOtherTyping] = useState(false);
  const [reportMessageId, setReportMessageId] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const typingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: { flex: 1, backgroundColor: colors.background },
        chatHeader: {
          flexDirection: 'row',
          alignItems: 'center',
          minHeight: 64,
          paddingHorizontal: Spacing.md,
          paddingVertical: Spacing.sm,
          backgroundColor: colors.surface,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        },
        backButton: {
          width: 40,
          height: 40,
          alignItems: 'center',
          justifyContent: 'center',
          marginRight: Spacing.xs,
        },
        backButtonText: {
          color: colors.text,
          fontSize: 28,
          lineHeight: 30,
          fontWeight: '400',
        },
        chatHeaderAvatar: {
          width: 42,
          height: 42,
          borderRadius: Radius.full,
          backgroundColor: colors.primary,
          alignItems: 'center',
          justifyContent: 'center',
          marginRight: Spacing.sm,
        },
        chatHeaderAvatarText: {
          color: colors.white,
          fontSize: 17,
          fontWeight: '900',
        },
        chatHeaderText: {
          flex: 1,
        },
        chatHeaderTitle: {
          color: colors.text,
          fontSize: 16,
          fontWeight: '800',
        },
        chatHeaderSubtitle: {
          color: colors.textMuted,
          fontSize: 12,
          marginTop: 2,
        },
        error: { color: colors.danger, textAlign: 'center', fontSize: 13, marginTop: Spacing.sm },
        emptyText: {
          textAlign: 'center',
          color: colors.textMuted,
          marginTop: Spacing.xl,
          paddingHorizontal: Spacing.lg,
        },
        bubble: { borderRadius: Radius.md, padding: Spacing.md, maxWidth: '100%' },
        bubbleUnsent: { backgroundColor: 'transparent', borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
        bubbleUnsentText: { color: colors.textMuted, fontSize: 13, fontStyle: 'italic' },
        senderRow: { marginBottom: 2, marginHorizontal: 4 },
        senderName: { color: colors.textMuted, fontSize: 12, fontWeight: '700' },
        senderUsername: { color: colors.textMuted, fontSize: 12, fontWeight: '400' },
        editedText: { fontSize: 10, color: colors.textMuted, marginTop: 2, alignSelf: 'flex-end' },
        editedTextMine: { color: colors.white, opacity: 0.8 },
        reactionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 },
        reactionChip: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.full, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
        reactionChipMine: { borderColor: colors.primary },
        reactionChipText: { fontSize: 12, color: colors.text },
        statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 5, marginTop: 3, marginRight: 4 },
        statusDot: { width: 8, height: 8, borderRadius: 4 },
        statusText: { fontSize: 11, color: colors.textMuted },
        editBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
        editBarText: { color: colors.textMuted, fontSize: 12, fontWeight: '700' },
        editBarCancel: { color: colors.primary, fontSize: 13, fontWeight: '700', paddingVertical: 4, paddingLeft: Spacing.md },
        bubbleMine: { backgroundColor: colors.primary, alignSelf: 'flex-end' },
        bubbleTheirs: {
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          alignSelf: 'flex-start',
        },
        bubbleText: { color: colors.text, fontSize: 14 },
        bubbleTextMine: { color: colors.white },
        composer: {
          flexDirection: 'row',
          padding: Spacing.md,
          gap: Spacing.sm,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          backgroundColor: colors.surface,
          alignItems: 'flex-end',
        },
        input: {
          flex: 1,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: Radius.md,
          paddingHorizontal: Spacing.md,
          paddingVertical: Spacing.sm,
          fontSize: 14,
          color: colors.text,
          maxHeight: 100,
        },
        sendButton: {
          backgroundColor: colors.primary,
          borderRadius: Radius.md,
          paddingHorizontal: Spacing.md,
          paddingVertical: Spacing.sm,
          justifyContent: 'center',
        },
        sendButtonDisabled: { opacity: 0.5 },
        sendButtonText: { color: colors.white, fontWeight: '700' },
        typingRow: {
          paddingHorizontal: Spacing.md,
          paddingBottom: Spacing.xs,
          backgroundColor: colors.surface,
        },
        typingBubble: {
          alignSelf: 'flex-start',
          backgroundColor: colors.background,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: Radius.md,
          paddingHorizontal: Spacing.md,
          paddingVertical: Spacing.xs,
        },
      }),
    [colors]
  );

  const loadMessages = async (showSpinner = false) => {
    if (!id) return;
    if (showSpinner) setIsLoading(true);
    try {
      const res = await api.get(`/messages/${id}/messages`);
      const loaded: ChatMessage[] = res.data?.data || [];
      setMessages(loaded);
      if (id) outbox.prune(id, loaded.map((m) => m._id));
      setError(null);
    } catch (err: any) {
      if (messages.length === 0) {
        setError(err?.response?.data?.message || 'Could not load this conversation.');
      }
    } finally {
      if (showSpinner) setIsLoading(false);
    }
  };

  // Something this phone had been holding was just accepted by the server: show the real copy now, not at the next poll.
  const justSentCount = justSent.length;
  useEffect(() => {
    if (justSentCount > 0) loadMessages(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [justSentCount]);

  // A new message for THIS conversation arrived live (utils/useRealtimeNotifications.ts): fetch it now instead of waiting for the
  // next 4-second poll. The poll stays as the safety net.
  const liveMessage = useRealtimeStore((s) => s.lastMessage);
  useEffect(() => {
    if (liveMessage && liveMessage.conversationId === id) loadMessages(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveMessage]);

  // Fetched once per screen visit, not on every poll — a
  // conversation's type and participants don't change while you're
  // sitting in the chat, so there's no reason to re-fetch this on
  // the same 4s cadence as messages.
  const loadConversationInfo = useCallback(async () => {
    if (!id) return;
    try {
      const res = await api.get(`/messages/${id}/info`);
      const info = res.data?.data;
      setConversationType(info?.type ?? null);
    } catch {
      // Non-fatal: the chat itself still works via loadMessages independently.
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;

      loadConversationInfo();
      loadMessages(true);
      pollRef.current = setInterval(() => loadMessages(false), POLL_INTERVAL_MS);

      const connectRealtime = async () => {
        if (!id) return;

        const token = await SecureStore.getItemAsync('unilink_token');

        if (cancelled || !token) return;

        const socket = io(SOCKET_BASE_URL, {
          auth: { token },
          transports: ['websocket'],
        });

        socketRef.current = socket;

        socket.on('connect', () => {
          socket.emit('conversation:join', id);
        });

        socket.on('typing:start', (payload: { conversationId?: string; userId?: string }) => {
          if (
            String(payload?.conversationId) === String(id) &&
            String(payload?.userId) !== String(currentUserId)
          ) {
            setIsOtherTyping(true);
          }
        });

        socket.on('typing:stop', (payload: { conversationId?: string; userId?: string }) => {
          if (
            String(payload?.conversationId) === String(id) &&
            String(payload?.userId) !== String(currentUserId)
          ) {
            setIsOtherTyping(false);
          }
        });
      };

      connectRealtime();

      return () => {
        cancelled = true;

        if (pollRef.current) {
          clearInterval(pollRef.current);
          pollRef.current = null;
        }

        if (typingStopTimerRef.current) {
          clearTimeout(typingStopTimerRef.current);
          typingStopTimerRef.current = null;
        }

        if (socketRef.current) {
          socketRef.current.emit('typing:stop', id);
          socketRef.current.emit('conversation:leave', id);
          socketRef.current.disconnect();
          socketRef.current = null;
        }

        setIsOtherTyping(false);
      };
    }, [id, loadConversationInfo, currentUserId])
  );

  const stopTyping = () => {
    if (typingStopTimerRef.current) {
      clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }
    if (id) socketRef.current?.emit('typing:stop', id);
  };

  const handleSend = async () => {
    const text = draft.trim();
    if (!text || isSending || !id) return;
    stopTyping();

    if (editingId) {
      setIsSending(true);
      try {
        await api.patch(`/messages/${id}/messages/${editingId}`, { text });
        setEditingId(null);
        setDraft('');
        await loadMessages(false);
      } catch (err: any) {
        setError(err?.response?.data?.message || 'Could not edit that message.');
      } finally {
        setIsSending(false);
      }
      return;
    }

    // Goes into the shared outbox: it shows at once as "sending", and if the connection is down it waits and is sent by itself.
    setDraft('');
    outbox.enqueue(id, text);
  };

  const retryPending = (localId: string) => outbox.retry(localId);

  const discardPending = (localId: string) => {
    Alert.alert('Discard this message?', 'It was not sent.', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => outbox.discard(localId) },
    ]);
  };

  // Runs a request for one message, then refreshes the chat so the change shows at once.
  const changeMessage = async (request: () => Promise<unknown>, failure: string) => {
    try {
      await request();
      await loadMessages(false);
    } catch (err: any) {
      setError(err?.response?.data?.message || failure);
    }
  };

  const reactTo = (message: ChatMessage, emoji: string) =>
    changeMessage(() => api.post(`/messages/${id}/messages/${message._id}/reactions`, { emoji }), 'Could not add that reaction.');

  const handleChoose = (choice: Exclude<MessageAction, 'react'>) => {
    const message = sheetMessage;
    setSheetMessage(null);
    if (!message) return;
    if (choice === 'share') {
      Share.share({ message: message.text }).catch(() => {});
    } else if (choice === 'edit') {
      setEditingId(message._id);
      setDraft(message.text);
    } else if (choice === 'report') {
      setReportMessageId(message._id);
    } else if (choice === 'unsend') {
      Alert.alert('Unsend this message?', 'It will be removed for everyone in this chat.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Unsend', style: 'destructive', onPress: () => changeMessage(() => api.delete(`/messages/${id}/messages/${message._id}`), 'Could not unsend that message.') },
      ]);
    } else if (choice === 'delete') {
      Alert.alert('Delete this message for you?', 'The other person will still see it.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => changeMessage(() => api.post(`/messages/${id}/messages/${message._id}/hide`), 'Could not delete that message.') },
      ]);
    }
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraft('');
  };

  const rows = useMemo(() => mergeMessages(messages, pending, currentUserId, justSent), [messages, pending, currentUserId, justSent]);
  const lastMine = useMemo(() => lastMineIndex(rows, currentUserId), [rows, currentUserId]);
  const sheetActions = sheetMessage ? availableActions(sheetMessage, currentUserId) : [];

  const handleDraftChange = (value: string) => {
    setDraft(value);

    if (!id || !socketRef.current?.connected) return;

    if (!value.trim()) {
      socketRef.current.emit('typing:stop', id);

      if (typingStopTimerRef.current) {
        clearTimeout(typingStopTimerRef.current);
        typingStopTimerRef.current = null;
      }

      return;
    }

    socketRef.current.emit('typing:start', id);

    if (typingStopTimerRef.current) {
      clearTimeout(typingStopTimerRef.current);
    }

    typingStopTimerRef.current = setTimeout(() => {
      socketRef.current?.emit('typing:stop', id);
      typingStopTimerRef.current = null;
    }, 1200);
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior="padding">
      <View style={styles.chatHeader}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          accessibilityHint="Return to Messages"
        >
          <Text style={styles.backButtonText}>‹</Text>
        </TouchableOpacity>

        {conversationType === 'self' ? (
          <>
          <View style={styles.chatHeaderAvatar} accessibilityElementsHidden>
            <Text style={styles.chatHeaderAvatarText}>S</Text>
          </View>

          <View style={styles.chatHeaderText}>
            <Text style={styles.chatHeaderTitle}>Saved Messages</Text>
            <Text style={styles.chatHeaderSubtitle}>
              Private notes and messages to yourself
            </Text>
          </View>
          </>
        ) : (
          <View style={styles.chatHeaderText}>
            <Text style={styles.chatHeaderTitle}>Conversation</Text>
            <Text style={styles.chatHeaderSubtitle}>Messages</Text>
          </View>
        )}
        <CallButtons conversationId={typeof id === 'string' ? id : undefined} enabled={conversationType === 'direct'} />
      </View>

      <StatusBanner
        status="real"
        note="Messages are saved on the backend. New messages use a short polling fallback, while typing indicators update live."
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: Spacing.xl }} color={colors.primary} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => item._id}
          style={{ flex: 1 }}
          contentContainerStyle={[
            {
              padding: Spacing.md,
              paddingBottom: Spacing.xl,
              gap: Spacing.sm,
              flexGrow: 1,
              justifyContent: 'flex-start',
            },
            messages.length === 0 && {
              justifyContent: 'center',
            },
          ]}
          ListEmptyComponent={
            <Text style={styles.emptyText} accessibilityRole="text">
              No messages yet. Say hello.
            </Text>
          }
          renderItem={({ item, index }) => {
            const label = senderLabel(item, currentUserId, { name: meName, username: meUsername });
            const isMine = label.isMe;
            const status = isMine ? statusOf(item) : null;
            const chips = groupReactions(item.reactions, currentUserId);
            const showStatusText = !!status && (index === lastMine || status === 'failed' || status === 'sending');
            const openMenu = () => {
              if (item.pending === 'failed') discardPending(item._id);
              else if (!item.pending) setSheetMessage(item);
            };
            return (
              <View style={{ alignSelf: isMine ? 'flex-end' : 'flex-start', maxWidth: '80%' }}>
                <View style={[styles.senderRow, { alignSelf: isMine ? 'flex-end' : 'flex-start' }]}>
                  {isMine ? (
                    <Text style={styles.senderName}>
                      {label.name}
                      {label.username ? <Text style={styles.senderUsername}>  @{label.username}</Text> : null}
                    </Text>
                  ) : (
                    <TouchableOpacity
                      onPress={() => router.push(`/user/${item.senderId}` as any)}
                      accessibilityRole="link"
                      accessibilityLabel={`Open ${label.name}'s profile`}
                    >
                      <Text style={styles.senderName}>
                        {label.name}
                        {label.username ? <Text style={styles.senderUsername}>  @{label.username}</Text> : null}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={item.pending === 'failed' ? () => retryPending(item._id) : undefined}
                  onLongPress={openMenu}
                  delayLongPress={400}
                  style={[
                    styles.bubble,
                    isMine ? styles.bubbleMine : styles.bubbleTheirs,
                    item.unsent && styles.bubbleUnsent,
                    item.pending && { opacity: 0.7 },
                    { alignSelf: isMine ? 'flex-end' : 'flex-start' },
                  ]}
                  accessibilityLabel={item.unsent ? `${label.name}: this message was unsent` : `${label.name}: ${item.text}`}
                  accessibilityHint={item.pending === 'failed' ? 'Tap to retry. Press and hold to discard.' : 'Press and hold for message options'}
                  accessibilityActions={item.pending ? undefined : [{ name: 'longpress', label: 'Message options' }]}
                  onAccessibilityAction={() => openMenu()}
                >
                  {item.unsent ? (
                    <Text style={styles.bubbleUnsentText}>This message was unsent</Text>
                  ) : (
                    <>
                      <Text style={[styles.bubbleText, isMine && styles.bubbleTextMine]}>{item.text}</Text>
                      {item.editedAt ? <Text style={[styles.editedText, isMine && styles.editedTextMine]}>edited</Text> : null}
                    </>
                  )}
                </TouchableOpacity>
                {chips.length > 0 ? (
                  <View style={[styles.reactionsRow, { justifyContent: isMine ? 'flex-end' : 'flex-start' }]}>
                    {chips.map((chip) => (
                      <TouchableOpacity
                        key={chip.emoji}
                        style={[styles.reactionChip, chip.mine && styles.reactionChipMine]}
                        onPress={() => reactTo(item, chip.emoji)}
                        accessibilityRole="button"
                        accessibilityLabel={`${chip.emoji} ${chip.count}${chip.mine ? ', yours. Tap to remove' : ''}`}
                      >
                        <Text style={styles.reactionChipText}>
                          {chip.emoji} {chip.count}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : null}
                {status ? (
                  <TouchableOpacity
                    style={styles.statusRow}
                    disabled={item.pending !== 'failed'}
                    onPress={() => retryPending(item._id)}
                    accessibilityLabel={statusLabel(item)}
                  >
                    {showStatusText ? <Text style={[styles.statusText, status === 'failed' && { color: STATUS_COLORS.failed }]}>{statusLabel(item)}</Text> : null}
                    <View style={[styles.statusDot, { backgroundColor: STATUS_COLORS[status] }]} />
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          }}
        />
      )}

      <ReportSheet visible={reportMessageId !== null} onClose={() => setReportMessageId(null)} entityType="message" entityId={reportMessageId || ''} />

      <MessageActionSheet
        visible={sheetMessage !== null}
        actions={sheetActions}
        myReaction={sheetMessage ? myReaction(sheetMessage.reactions, currentUserId) : null}
        onClose={() => setSheetMessage(null)}
        onReact={(emoji) => {
          const message = sheetMessage;
          setSheetMessage(null);
          if (message) reactTo(message, emoji);
        }}
        onChoose={handleChoose}
      />

      {isOtherTyping ? (
        <View style={styles.typingRow} accessibilityLabel="The other person is typing">
          <View style={styles.typingBubble}>
            <TypingDots color={colors.textMuted} />
          </View>
        </View>
      ) : null}

      {editingId ? (
        <View style={styles.editBar}>
          <Text style={styles.editBarText}>Editing message</Text>
          <TouchableOpacity onPress={cancelEdit} accessibilityRole="button" accessibilityLabel="Cancel editing">
            <Text style={styles.editBarCancel}>Cancel</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <View style={styles.composer}>
        <TextInput
          style={styles.input}
          placeholder={editingId ? 'Edit your message' : 'Type a message'}
          placeholderTextColor={colors.textMuted}
          value={draft}
          onChangeText={handleDraftChange}
          multiline
          accessibilityLabel="Message"
        />
        <TouchableOpacity
          style={[styles.sendButton, (!draft.trim() || isSending) && styles.sendButtonDisabled]}
          onPress={handleSend}
          disabled={!draft.trim() || isSending}
          accessibilityRole="button"
          accessibilityLabel="Send"
          accessibilityState={{ disabled: !draft.trim() || isSending, busy: isSending }}
        >
          {isSending ? <ActivityIndicator size="small" color={colors.white} /> : <Text style={styles.sendButtonText}>{editingId ? 'Save' : 'Send'}</Text>}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}
