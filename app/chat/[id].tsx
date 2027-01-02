import { LinkText } from '../../src/components/LinkText';
import { useState, useCallback, useRef, useMemo, useEffect, useSyncExternalStore } from 'react';
import { View, Text, FlatList, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, KeyboardAvoidingView, Alert, Share } from 'react-native';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { api } from '../../src/api/client';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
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
import { Avatar } from '../../src/components/Avatar';
import { OptionSheet } from '../../src/components/OptionSheet';
import { MediaBubble } from '../../src/components/MediaBubble';
import { beginActivity, endActivity } from '../../src/utils/crashLog';
import { checkAttachment, fromImageAsset, fromDocumentAsset, formatFileSize, fileKind, attachmentLabel, type Attachment } from '../../src/utils/chatMedia';
import { profileName, type ListProfile } from '../../src/utils/chatList';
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
  // Who this chat is with: name, photo, my private nickname, and whether I blocked them (from /messages/:id/info).
  const [info, setInfo] = useState<{ type: string | null; title: string | null; blockedByMe: boolean; participantProfiles: ListProfile[] } | null>(null);
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);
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
        blockedBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.md, paddingVertical: Spacing.md, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border, gap: Spacing.md },
        blockedText: { color: colors.textMuted, fontSize: 13, flex: 1 },
        attachBar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
        attachButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, marginRight: Spacing.sm, alignSelf: 'flex-end' },
        attachButtonText: { color: colors.primary, fontSize: 24, lineHeight: 26, fontWeight: '600' },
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
      const data = res.data?.data;
      setConversationType(data?.type ?? null);
      setInfo({
        type: data?.type ?? null,
        title: data?.title ?? null,
        blockedByMe: !!data?.blockedByMe,
        participantProfiles: Array.isArray(data?.participantProfiles) ? data.participantProfiles : [],
      });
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
    if ((!text && !attachment) || isSending || !id) return;
    stopTyping();

    if (editingId) {
      if (!text) return; // an edit needs words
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
    const file = attachment;
    setAttachment(null);
    outbox.enqueue(id, text, file ?? undefined);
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
      Share.share({ message: message.text || message.fileUrl || '' }).catch(() => {});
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

  const profilesById = useMemo(() => {
    const map: Record<string, ListProfile> = {};
    (info?.participantProfiles ?? []).forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [info]);
  const other = conversationType === 'direct' ? info?.participantProfiles?.[0] : undefined;
  const headerTitle = other ? profileName(other) || 'Chat' : info?.title || 'Conversation';
  const headerSubtitle = other
    ? [other.nickname ? other.name : null, other.username ? `@${other.username}` : null].filter(Boolean).join(' · ') || 'Messages'
    : conversationType === 'course'
      ? 'Course chat'
      : conversationType === 'group'
        ? 'Group chat'
        : 'Messages';

  const chooseAttachment = async (choice: string) => {
    setAttachOpen(false);
    setError(null);
    try {
      let picked: Attachment | null = null;
      if (choice === 'library') {
        await beginActivity('choosing a photo or video to send');
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], allowsMultipleSelection: false, quality: 0.7 });
        await endActivity();
        if (!result.canceled && result.assets?.length) picked = fromImageAsset(result.assets[0]);
      } else if (choice === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setError('Camera access is off. You can turn it on in your phone settings.');
          return;
        }
        await beginActivity('taking a photo to send');
        const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7 });
        await endActivity();
        if (!result.canceled && result.assets?.length) picked = fromImageAsset(result.assets[0]);
      } else if (choice === 'document') {
        await beginActivity('choosing a document to send');
        const result = await DocumentPicker.getDocumentAsync({
          type: ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
          multiple: false,
          copyToCacheDirectory: true,
        });
        await endActivity();
        if (!result.canceled && result.assets?.length) picked = fromDocumentAsset(result.assets[0]);
      }
      if (!picked) return;
      const problem = checkAttachment(picked);
      if (problem) setError(problem);
      else setAttachment(picked);
    } catch {
      await endActivity();
      setError('Could not open that. Please try again.');
    }
  };

  const unblockOther = async () => {
    if (!other) return;
    try {
      await api.delete(`/people/blocks/${other.id}`);
      await loadConversationInfo();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Could not unblock. Please try again.');
    }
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
          <TouchableOpacity
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}
            disabled={!other}
            onPress={() => other && router.push(`/user/${other.id}` as any)}
            accessibilityRole={other ? 'button' : undefined}
            accessibilityLabel={other ? `${headerTitle}. Open profile` : headerTitle}
          >
            <View style={{ marginRight: 12 }} accessibilityElementsHidden>
              <Avatar name={headerTitle} uri={other?.avatarUrl} size={42} />
            </View>
            <View style={styles.chatHeaderText}>
              <Text style={styles.chatHeaderTitle} numberOfLines={1}>{headerTitle}</Text>
              <Text style={styles.chatHeaderSubtitle} numberOfLines={1}>{headerSubtitle}</Text>
            </View>
          </TouchableOpacity>
        )}
        <CallButtons conversationId={typeof id === 'string' ? id : undefined} enabled={conversationType === 'direct'} />
      </View>

      <StatusBanner
        status="real"
        note="Messages are saved on the backend. New messages use a short polling fallback, while typing indicators update live."
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {isLoading ? (
        <View style={{ flex: 1 }}>
          <ActivityIndicator style={{ marginTop: Spacing.xl }} color={colors.primary} />
        </View>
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
            const profile = profilesById[item.senderId];
            const label = senderLabel(profile?.nickname ? { ...item, senderName: profile.nickname } : item, currentUserId, { name: meName, username: meUsername });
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
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
                      onPress={() => router.push(`/user/${item.senderId}` as any)}
                      accessibilityRole="link"
                      accessibilityLabel={`Open ${label.name}'s profile`}
                    >
                      <Avatar name={label.name} uri={profile?.avatarUrl} size={20} />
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
                  accessibilityLabel={item.unsent ? `${label.name}: this message was unsent` : `${label.name}: ${item.fileUrl || item.localAttachment ? attachmentLabel(fileKind(item.fileType || item.localAttachment?.type)) + '. ' : ''}${item.text}`}
                  accessibilityHint={item.pending === 'failed' ? 'Tap to retry. Press and hold to discard.' : 'Press and hold for message options'}
                  accessibilityActions={item.pending ? undefined : [{ name: 'longpress', label: 'Message options' }]}
                  onAccessibilityAction={() => openMenu()}
                >
                  {item.unsent ? (
                    <Text style={styles.bubbleUnsentText}>This message was unsent</Text>
                  ) : (
                    <>
                      {item.fileUrl || item.localAttachment ? (
                        <MediaBubble
                          fileUrl={item.fileUrl}
                          fileName={item.fileName}
                          fileType={item.fileType}
                          fileSize={item.fileSize}
                          local={item.localAttachment}
                          sending={item.pending === 'sending'}
                          onMine={isMine}
                        />
                      ) : null}
                      {item.text ? (
                        <LinkText style={[styles.bubbleText, isMine && styles.bubbleTextMine, (item.fileUrl || item.localAttachment) && { marginTop: 6 }]}>{item.text}</LinkText>
                      ) : null}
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

      {info?.blockedByMe && other ? (
        <View style={styles.blockedBar}>
          <Text style={styles.blockedText}>You blocked {profileName(other)}. Unblock to send messages.</Text>
          <TouchableOpacity onPress={unblockOther} accessibilityRole="button" accessibilityLabel={`Unblock ${profileName(other)}`}>
            <Text style={styles.editBarCancel}>Unblock</Text>
          </TouchableOpacity>
        </View>
      ) : (
      <>
      {attachment ? (
        <View style={styles.attachBar}>
          <Text style={{ fontSize: 22 }}>{fileKind(attachment.type) === 'image' ? '🖼️' : fileKind(attachment.type) === 'video' ? '🎬' : '📄'}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.editBarText} numberOfLines={1}>{attachment.name}</Text>
            <Text style={styles.statusText}>{[attachmentLabel(fileKind(attachment.type)), formatFileSize(attachment.size)].filter(Boolean).join(' · ')}</Text>
          </View>
          <TouchableOpacity onPress={() => setAttachment(null)} accessibilityRole="button" accessibilityLabel="Remove attachment">
            <Text style={styles.editBarCancel}>✕</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <View style={styles.composer}>
        {!editingId ? (
          <TouchableOpacity style={styles.attachButton} onPress={() => setAttachOpen(true)} accessibilityRole="button" accessibilityLabel="Attach a photo, video or document">
            <Text style={styles.attachButtonText}>+</Text>
          </TouchableOpacity>
        ) : null}
        <TextInput
          style={styles.input}
          placeholder={editingId ? 'Edit your message' : attachment ? 'Add a caption' : 'Type a message'}
          placeholderTextColor={colors.textMuted}
          value={draft}
          onChangeText={handleDraftChange}
          multiline
          accessibilityLabel="Message"
        />
        <TouchableOpacity
          style={[styles.sendButton, ((!draft.trim() && !attachment) || isSending) && styles.sendButtonDisabled]}
          onPress={handleSend}
          disabled={(!draft.trim() && !attachment) || isSending}
          accessibilityRole="button"
          accessibilityLabel="Send"
          accessibilityState={{ disabled: (!draft.trim() && !attachment) || isSending, busy: isSending }}
        >
          {isSending ? <ActivityIndicator size="small" color={colors.white} /> : <Text style={styles.sendButtonText}>{editingId ? 'Save' : 'Send'}</Text>}
        </TouchableOpacity>
      </View>
      </>
      )}

      <OptionSheet
        visible={attachOpen}
        title="Send a file"
        subtitle="Photos and videos up to 25 MB, PDF or Word documents"
        options={[
          { id: 'library', label: 'Photo or video' },
          { id: 'camera', label: 'Take a photo' },
          { id: 'document', label: 'Document (PDF or Word)' },
        ]}
        onChoose={chooseAttachment}
        onClose={() => setAttachOpen(false)}
      />
    </KeyboardAvoidingView>
  );
}
