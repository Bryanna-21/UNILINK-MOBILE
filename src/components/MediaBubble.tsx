import { SaveButton } from './SaveButton';
import { useMemo, useState } from 'react';
import { View, Text, Image, TouchableOpacity, Modal, ActivityIndicator, Linking, StyleSheet } from 'react-native';
import { useColors, Radius, Spacing } from '../constants/theme';
import { FeedVideo } from './SafeVideo';
import { fileKind, formatFileSize, resizedImageUrl } from '../utils/chatMedia';

// The picture, video or document inside a chat bubble. A file still on this phone (sending) shows from the phone itself;
// one the server has shows from its link, photos in a smaller size to save data.
interface Props {
  fileUrl?: string | null;
  fileName?: string | null;
  fileType?: string | null;
  fileSize?: number | null;
  local?: { uri: string; name: string; type: string; size?: number | null };
  sending?: boolean;
  onMine: boolean;
}

const WIDTH = 230;

export function MediaBubble({ fileUrl, fileName, fileType, fileSize, local, sending, onMine }: Props) {
  const colors = useColors();
  const [viewing, setViewing] = useState(false);
  const [broken, setBroken] = useState(false);
  const styles = useMemo(
    () =>
      StyleSheet.create({
        image: { width: WIDTH, height: WIDTH * 0.75, borderRadius: Radius.md, backgroundColor: colors.border },
        overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)', borderRadius: Radius.md },
        card: { width: WIDTH, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, padding: Spacing.sm, borderRadius: Radius.md, backgroundColor: onMine ? 'rgba(255,255,255,0.16)' : colors.background },
        cardIcon: { fontSize: 26 },
        cardName: { color: onMine ? colors.white : colors.text, fontSize: 14, fontWeight: '600' },
        cardMeta: { color: onMine ? colors.white : colors.textMuted, fontSize: 12, opacity: 0.85, marginTop: 1 },
        viewer: { flex: 1, backgroundColor: '#000', justifyContent: 'center' },
        viewerImage: { width: '100%', height: '100%' },
        close: { position: 'absolute', top: 40, right: 20, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
        closeText: { color: '#fff', fontSize: 22 },
      }),
    [colors, onMine]
  );

  const type = fileType || local?.type;
  const name = fileName || local?.name || 'file';
  const size = fileSize ?? local?.size ?? null;
  const kind = fileKind(type);

  if (kind === 'image') {
    const source = local && !fileUrl ? local.uri : resizedImageUrl(fileUrl, 480);
    return (
      <View>
        <TouchableOpacity activeOpacity={0.9} onPress={() => !sending && !broken && setViewing(true)} accessibilityRole="imagebutton" accessibilityLabel={`Photo ${name}. Tap to view`}>
          {broken ? (
            <View style={[styles.image, { alignItems: 'center', justifyContent: 'center' }]}>
              <Text style={{ color: colors.textMuted }}>Photo unavailable</Text>
            </View>
          ) : (
            <Image source={{ uri: source }} style={styles.image} resizeMode="cover" onError={() => setBroken(true)} />
          )}
          {fileUrl && !sending && !broken ? <SaveButton url={fileUrl} name={fileName} overlay /> : null}
          {sending ? (
            <View style={styles.overlay}>
              <ActivityIndicator color="#fff" />
            </View>
          ) : null}
        </TouchableOpacity>
        <Modal visible={viewing} transparent={false} animationType="fade" onRequestClose={() => setViewing(false)}>
          <View style={styles.viewer}>
            <Image source={{ uri: local && !fileUrl ? local.uri : resizedImageUrl(fileUrl, 1600) }} style={styles.viewerImage} resizeMode="contain" />
            {fileUrl ? <SaveButton url={fileUrl} name={fileName} color="#fff" /> : null}
            <TouchableOpacity style={styles.close} onPress={() => setViewing(false)} accessibilityRole="button" accessibilityLabel="Close photo">
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>
        </Modal>
      </View>
    );
  }

  if (kind === 'video' && fileUrl && !sending) {
    return (
      <View style={{ width: WIDTH }}>
        <FeedVideo uri={fileUrl} height={WIDTH * 0.75} />
        <SaveButton url={fileUrl} name={fileName} overlay />
      </View>
    );
  }

  // A document, or a video that is still on this phone: a card.
  const icon = kind === 'video' ? '🎬' : '📄';
  const canOpen = !!fileUrl && !sending;
  return (
    <View>
    <TouchableOpacity
      style={styles.card}
      disabled={!canOpen}
      onPress={() => fileUrl && Linking.openURL(fileUrl).catch(() => {})}
      accessibilityRole="button"
      accessibilityLabel={`${kind === 'video' ? 'Video' : 'Document'} ${name}${canOpen ? '. Tap to open' : ''}`}
    >
      <Text style={styles.cardIcon}>{icon}</Text>
      <View style={{ flex: 1 }}>
        <Text style={styles.cardName} numberOfLines={1}>{name}</Text>
        <Text style={styles.cardMeta}>{[formatFileSize(size), sending ? 'Sending…' : canOpen ? 'Tap to open' : ''].filter(Boolean).join(' · ')}</Text>
      </View>
      {sending ? <ActivityIndicator color={onMine ? '#fff' : colors.primary} /> : null}
    </TouchableOpacity>
    {canOpen && fileUrl ? <SaveButton url={fileUrl} name={name} color={onMine ? '#fff' : undefined} /> : null}
    </View>
  );
}
