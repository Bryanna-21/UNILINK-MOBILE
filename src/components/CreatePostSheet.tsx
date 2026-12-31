import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { beginActivity, endActivity } from '../utils/crashLog';
import { progressPercent, buttonLabel, uploadNote } from '../utils/uploadProgress';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api/client';
import { useColors, Radius, Spacing } from '../constants/theme';
import AudiencePicker from './AudiencePicker';
import { AudienceValue, DEFAULT_AUDIENCE, audienceFields, audienceIsComplete, audienceOption, describeAudience } from '../utils/audience';

// STATUS: REAL — the "+" post creator. Tapping + offers Text, Photo or Video; a post can
// be any mix, up to 4 attachments, and needs only SOMETHING (no title is required).
//
// Built to not lose people's work:
//   - an unsent draft survives closing the sheet and re-opening it
//   - a failed upload keeps the text and the chosen media, with a plain-language reason
//   - the Post button is disabled while uploading, so a double tap can't post twice
//
// Limits mirror the server so nobody uploads for a minute and is then rejected:
// 4 attachments, 1 video, 50 MB per file, 5000 characters.

const MAX_MEDIA_ITEMS = 4;
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_TEXT = 5000;
const UPLOAD_TIMEOUT_MS = 120000;

interface PendingAsset {
  uri: string;
  type: 'image' | 'video' | 'document';
  fileName: string;
  mimeType: string;
}

interface Props {
  visible: boolean;
  onClose: () => void;
  onPosted: () => void;
}

export function CreatePostSheet({ visible, onClose, onPosted }: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<'choose' | 'compose'>('choose');
  const [text, setText] = useState('');
  const [assets, setAssets] = useState<PendingAsset[]>([]);
  const [isPosting, setIsPosting] = useState(false);
  const [progress, setProgress] = useState<number | null>(null); // percent of the upload sent so far
  const [error, setError] = useState<string | null>(null);
  // Who the post is for. A new post is for the author's university until they choose otherwise.
  const [audience, setAudience] = useState<AudienceValue>(DEFAULT_AUDIENCE);
  const [pickerOpen, setPickerOpen] = useState(false);

  const hasDraft = text.trim().length > 0 || assets.length > 0;
  const hasVideo = assets.some((a) => a.type === 'video');
  const hasDocument = assets.some((a) => a.type === 'document');
  const canPost = hasDraft && !isPosting && audienceIsComplete(audience);

  // Opening the sheet: an unsent draft goes straight back to composing.
  useEffect(() => {
    if (visible) {
      setError(null);
      setStep(hasDraft ? 'compose' : 'choose');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
        sheet: {
          backgroundColor: colors.background,
          borderTopLeftRadius: 22,
          borderTopRightRadius: 22,
          paddingHorizontal: Spacing.lg,
          paddingTop: Spacing.md,
          maxHeight: '88%',
        },
        grabber: {
          alignSelf: 'center',
          width: 44,
          height: 5,
          borderRadius: 3,
          backgroundColor: colors.border,
          marginBottom: Spacing.md,
        },
        headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.md },
        title: { fontSize: 20, fontWeight: '800', color: colors.text },
        closeText: { fontSize: 22, color: colors.textMuted, paddingHorizontal: Spacing.sm },
        optionsRow: { flexDirection: 'row', gap: Spacing.sm },
        option: {
          flex: 1,
          alignItems: 'center',
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: Radius.md,
          paddingVertical: Spacing.lg,
          paddingHorizontal: Spacing.xs,
        },
        optionIcon: { fontSize: 30 },
        optionLabel: { marginTop: Spacing.xs, fontSize: 15, fontWeight: '700', color: colors.text },
        optionHint: { marginTop: 2, fontSize: 11, color: colors.textMuted, textAlign: 'center' },
        input: {
          minHeight: 110,
          maxHeight: 220,
          fontSize: 16,
          color: colors.text,
          textAlignVertical: 'top',
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: Radius.md,
          padding: Spacing.md,
        },
        audienceRow: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: Spacing.sm,
          marginTop: Spacing.md,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: Radius.md,
          paddingVertical: Spacing.sm,
          paddingHorizontal: Spacing.md,
        },
        audienceLabel: { fontSize: 12, color: colors.textMuted },
        audienceValue: { fontSize: 15, fontWeight: '700', color: colors.text },
        audienceChange: { fontSize: 13, fontWeight: '800', color: colors.primary },
        counter: { alignSelf: 'flex-end', marginTop: 4, fontSize: 11, color: colors.textMuted },
        previewRow: { marginTop: Spacing.sm },
        thumbWrap: { marginRight: Spacing.sm, position: 'relative' },
        thumb: { width: 84, height: 84, borderRadius: Radius.sm, backgroundColor: colors.border },
        videoThumb: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
        videoGlyph: { fontSize: 26, color: colors.textMuted },
        videoLabel: { fontSize: 10, color: colors.textMuted, marginTop: 2 },
        documentThumb: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingHorizontal: Spacing.xs },
        documentGlyph: { fontSize: 26, color: colors.textMuted },
        documentLabel: { fontSize: 10, color: colors.textMuted, marginTop: 2, textAlign: 'center' },
        removeButton: {
          position: 'absolute',
          top: -6,
          right: -6,
          width: 24,
          height: 24,
          borderRadius: 12,
          backgroundColor: colors.danger,
          alignItems: 'center',
          justifyContent: 'center',
        },
        removeText: { color: colors.white, fontSize: 12, fontWeight: '800' },
        addRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md },
        addButton: {
          flex: 1,
          alignItems: 'center',
          paddingVertical: 11,
          borderRadius: Radius.md,
          borderWidth: 1,
          borderColor: colors.primary,
        },
        addButtonText: { color: colors.primary, fontWeight: '700', fontSize: 14 },
        disabled: { opacity: 0.4 },
        error: { color: colors.danger, fontSize: 13, marginTop: Spacing.sm, lineHeight: 18 },
        postButton: {
          backgroundColor: colors.primary,
          borderRadius: Radius.md,
          paddingVertical: 15,
          alignItems: 'center',
          marginTop: Spacing.md,
        },
        postButtonText: { color: colors.white, fontSize: 16, fontWeight: '800' },
        discard: { alignItems: 'center', paddingVertical: Spacing.md },
        discardText: { color: colors.textMuted, fontSize: 13 },
        uploadingNote: { marginTop: Spacing.sm, fontSize: 12, color: colors.textMuted, textAlign: 'center' },
      }),
    [colors]
  );

  const handleClose = () => {
    if (isPosting) return; // never abandon an upload halfway
    onClose();
  };

  const pickMedia = async () => {
    setError(null);
    if (hasDocument) {
      setError('A document cannot be combined with photos or videos.');
      return;
    }
    const remaining = MAX_MEDIA_ITEMS - assets.length;
    if (remaining <= 0) {
      setError(`You can attach up to ${MAX_MEDIA_ITEMS} items per post.`);
      return;
    }
    try {
      // The system picker needs no storage permission, so there is no permission prompt
      // to get denied and dead-end the user.
      await beginActivity('choosing photos or videos for a post');
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: true,
        selectionLimit: remaining,
        quality: 0.7,
      });
      await endActivity();
      if (result.canceled || !result.assets?.length) return;

      const accepted: PendingAsset[] = [];
      let skippedLarge = false;
      let skippedVideo = false;
      for (const asset of result.assets) {
        if (asset.fileSize && asset.fileSize > MAX_FILE_BYTES) {
          skippedLarge = true;
          continue;
        }
        const isVideo = asset.type === 'video';
        if (isVideo && (hasVideo || accepted.some((item) => item.type === 'video'))) {
          skippedVideo = true;
          continue;
        }
        accepted.push({
          uri: asset.uri,
          type: isVideo ? 'video' : 'image',
          fileName: asset.fileName || `upload-${Date.now()}-${accepted.length}.${isVideo ? 'mp4' : 'jpg'}`,
          mimeType: asset.mimeType || (isVideo ? 'video/mp4' : 'image/jpeg'),
        });
      }
      if (skippedLarge) setError('A file larger than 50 MB was skipped. Pick a smaller one.');
      else if (skippedVideo) setError('Only one video can be attached per post.');
      if (accepted.length > 0) {
        setAssets((prev) => [...prev, ...accepted].slice(0, MAX_MEDIA_ITEMS));
        setStep('compose');
      }
    } catch {
      setError('Could not open your gallery. Please try again.');
    }
  };

  const pickDocument = async () => {
    setError(null);
    if (assets.length > 0) {
      setError('A document cannot be combined with photos or videos.');
      return;
    }
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'application/pdf',
          'application/msword',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        ],
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) return;

      const document = result.assets[0];
      if (document.size && document.size > MAX_FILE_BYTES) {
        setError('That document is larger than 50 MB. Pick a smaller file.');
        return;
      }

      const extension = document.name.split('.').pop()?.toLowerCase();

      const mimeType =
        document.mimeType ||
        (extension === 'pdf'
          ? 'application/pdf'
          : extension === 'doc'
            ? 'application/msword'
            : extension === 'docx'
              ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
              : 'application/octet-stream');

      if (mimeType === 'application/octet-stream') {
        setError('Unsupported document type. Please choose a PDF, DOC or DOCX file.');
        return;
      }

      setAssets([
        {
          uri: document.uri,
          type: 'document',
          fileName: document.name,
          mimeType,
        },
      ]);
      setStep('compose');
    } catch {
      setError('Could not open your documents. Please try again.');
    }
  };

  const removeAsset = (index: number) => setAssets((prev) => prev.filter((_, i) => i !== index));

  const discard = () => {
    setText('');
    setAssets([]);
    setError(null);
    setAudience(DEFAULT_AUDIENCE);
    setStep('choose');
  };

  const submit = async () => {
    if (isPosting) return;
    const content = text.trim();
    if (!content && assets.length === 0) {
      setError('Add some text, a photo, a video or a document first.');
      return;
    }
    setIsPosting(true);
    setError(null);
    await beginActivity(assets.length === 0 ? 'posting text' : `posting with ${assets.length} attachment${assets.length === 1 ? '' : 's'}`);
    try {
      if (assets.length === 0) {
        await api.post('/posts/create', { content, ...audienceFields(audience) });
      } else {
        const formData = new FormData();
        if (content) formData.append('content', content);
        Object.entries(audienceFields(audience)).forEach(([key, val]) => formData.append(key, val));

        assets.forEach((asset) => {
          formData.append(
            'media',
            {
              uri: asset.uri,
              name: asset.fileName,
              type: asset.mimeType,
            } as any
          );
        });

        // Use the shared API client so the normal auth interceptor
        // attaches the current Bearer token. Do not manually set
        // Content-Type here; Axios/React Native must add the multipart
        // boundary automatically.
        await api.post('/posts/create', formData, {
          timeout: UPLOAD_TIMEOUT_MS,
          onUploadProgress: (event) => setProgress(progressPercent(event.loaded, event.total)),
        });
      }
      setText('');
      setAssets([]);
      setAudience(DEFAULT_AUDIENCE);
      setStep('choose');
      onPosted();
      onClose();
    } catch (err: any) {
      const status = err?.response?.status;
      if (status === 401) setError('Your session expired. Please log in again.');
      else if (err?.code === 'ECONNABORTED') setError('The upload took too long. Check your connection and try again. Your post is still here.');
      else if (!err?.response) setError('No connection. Your post is still here; try again when you are back online.');
      else setError(err.response.data?.message || 'Could not create the post. Please try again.');
    } finally {
      await endActivity();
      setProgress(null);
      setIsPosting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <KeyboardAvoidingView style={styles.overlay} behavior="padding">
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} accessibilityLabel="Close" accessibilityRole="button" />

        <View style={[styles.sheet, { paddingBottom: Spacing.lg + insets.bottom }]}>
          <View style={styles.grabber} />

          {step === 'choose' ? (
            <>
              <View style={styles.headerRow}>
                <Text style={styles.title} accessibilityRole="header">Create post</Text>
                <TouchableOpacity onPress={handleClose} accessibilityRole="button" accessibilityLabel="Close">
                  <Text style={styles.closeText}>✕</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.optionsRow}>
                <TouchableOpacity style={styles.option} onPress={() => setStep('compose')} accessibilityRole="button" accessibilityLabel="Write something">
                  <Text style={styles.optionIcon}>✏️</Text>
                  <Text style={styles.optionLabel}>Write something</Text>
                  <Text style={styles.optionHint}>Share a thought</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.option} onPress={() => pickMedia()} accessibilityRole="button" accessibilityLabel="Photo or video">
                  <Text style={styles.optionIcon}>🖼️</Text>
                  <Text style={styles.optionLabel}>Photo or video</Text>
                  <Text style={styles.optionHint}>Up to {MAX_MEDIA_ITEMS} items</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.option} onPress={pickDocument} accessibilityRole="button" accessibilityLabel="Document">
                  <Text style={styles.optionIcon}>📄</Text>
                  <Text style={styles.optionLabel}>Document</Text>
                  <Text style={styles.optionHint}>PDF, DOC or DOCX</Text>
                </TouchableOpacity>
              </View>
              {error ? <Text style={styles.error}>{error}</Text> : null}
            </>
          ) : (
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View style={styles.headerRow}>
                <Text style={styles.title} accessibilityRole="header">New post</Text>
                <TouchableOpacity onPress={handleClose} disabled={isPosting} accessibilityRole="button" accessibilityLabel="Close">
                  <Text style={styles.closeText}>✕</Text>
                </TouchableOpacity>
              </View>

              <TextInput
                style={styles.input}
                placeholder={hasDocument ? "Add a caption (optional)" : "What's happening on campus?"}
                placeholderTextColor={colors.textMuted}
                value={text}
                onChangeText={setText}
                multiline
                maxLength={MAX_TEXT}
                editable={!isPosting}
                autoFocus={assets.length === 0}
                accessibilityLabel="Post text"
              />
              <Text style={styles.counter}>{text.length}/{MAX_TEXT}</Text>

              {assets.length > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.previewRow} keyboardShouldPersistTaps="handled">
                  {assets.map((asset, index) => (
                    <View key={`${asset.uri}-${index}`} style={styles.thumbWrap} accessibilityLabel={`Attachment ${index + 1}, ${asset.type}`}>
                      {asset.type === 'video' ? (
                        <View style={[styles.thumb, styles.videoThumb]}>
                          <Text style={styles.videoGlyph}>▶</Text>
                          <Text style={styles.videoLabel}>Video</Text>
                        </View>
                      ) : asset.type === 'document' ? (
                        <View style={[styles.thumb, styles.documentThumb]}>
                          <Text style={styles.documentGlyph}>📄</Text>
                          <Text style={styles.documentLabel} numberOfLines={3}>{asset.fileName}</Text>
                        </View>
                      ) : (
                        <Image source={{ uri: asset.uri }} style={styles.thumb} />
                      )}
                      <TouchableOpacity
                        style={styles.removeButton}
                        onPress={() => removeAsset(index)}
                        disabled={isPosting}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove attachment ${index + 1}`}
                      >
                        <Text style={styles.removeText}>✕</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </ScrollView>
              )}

              <TouchableOpacity
                style={styles.audienceRow}
                onPress={() => setPickerOpen(true)}
                disabled={isPosting}
                accessibilityRole="button"
                accessibilityLabel={`Who can see this: ${describeAudience(audience)}. Tap to change`}
              >
                <Text style={{ fontSize: 22 }}>{audienceOption(audience.kind).icon}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.audienceLabel}>Who can see this</Text>
                  <Text style={styles.audienceValue} numberOfLines={1}>{describeAudience(audience)}</Text>
                </View>
                <Text style={styles.audienceChange}>Change</Text>
              </TouchableOpacity>

              <View style={styles.addRow}>
                <TouchableOpacity
                  style={[styles.addButton, (isPosting || hasDocument || assets.length >= MAX_MEDIA_ITEMS) && styles.disabled]}
                  onPress={() => pickMedia()}
                  disabled={isPosting || hasDocument || assets.length >= MAX_MEDIA_ITEMS}
                  accessibilityRole="button"
                  accessibilityLabel="Add photo or video"
                >
                  <Text style={styles.addButtonText}>🖼️ Photo or video</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.addButton, (isPosting || assets.length > 0) && styles.disabled]}
                  onPress={pickDocument}
                  disabled={isPosting || assets.length > 0}
                  accessibilityRole="button"
                  accessibilityLabel="Add document"
                >
                  <Text style={styles.addButtonText}>📄 Document</Text>
                </TouchableOpacity>
              </View>

              {error ? <Text style={styles.error}>{error}</Text> : null}

              <TouchableOpacity
                style={[styles.postButton, !canPost && styles.disabled]}
                onPress={submit}
                disabled={!canPost}
                accessibilityRole="button"
                accessibilityLabel="Post"
                accessibilityState={{ disabled: !canPost, busy: isPosting }}
              >
                {isPosting ? (buttonLabel(progress) ? <Text style={styles.postButtonText}>{buttonLabel(progress)}</Text> : <ActivityIndicator color={colors.white} />) : <Text style={styles.postButtonText}>Post</Text>}
              </TouchableOpacity>
              {isPosting && assets.length > 0 ? (
                <Text style={styles.uploadingNote}>{uploadNote(progress)}</Text>
              ) : null}

              {hasDraft && !isPosting ? (
                <TouchableOpacity style={styles.discard} onPress={discard} accessibilityRole="button" accessibilityLabel="Discard draft">
                  <Text style={styles.discardText}>Discard draft</Text>
                </TouchableOpacity>
              ) : null}
            </ScrollView>
          )}
        </View>
      </KeyboardAvoidingView>
      <AudiencePicker visible={pickerOpen} value={audience} onChange={setAudience} onClose={() => setPickerOpen(false)} />
    </Modal>
  );
}
