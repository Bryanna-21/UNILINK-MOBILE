import { useEffect, useMemo, useState } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, Pressable, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useColors, Radius, Spacing } from '../constants/theme';

// Give someone a nickname that only YOU see. Saving an empty box removes it.
interface Props {
  visible: boolean;
  name: string; // their real name
  initial: string; // the current nickname, if any
  onSave: (nickname: string) => void; // '' removes it
  onClose: () => void;
}

export function NicknameDialog({ visible, name, initial, onSave, onClose }: Props) {
  const colors = useColors();
  const [value, setValue] = useState(initial);
  useEffect(() => {
    if (visible) setValue(initial);
  }, [visible, initial]);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: Spacing.lg },
        card: { backgroundColor: colors.surface, borderRadius: Radius.lg, padding: Spacing.lg },
        title: { color: colors.text, fontSize: 17, fontWeight: '700' },
        note: { color: colors.textMuted, fontSize: 13, marginTop: 4, marginBottom: Spacing.md },
        input: { borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, color: colors.text, backgroundColor: colors.background, fontSize: 16 },
        count: { color: colors.textMuted, fontSize: 11, alignSelf: 'flex-end', marginTop: 4 },
        actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.lg, marginTop: Spacing.md },
        action: { paddingVertical: Spacing.xs, paddingHorizontal: Spacing.xs },
        actionText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
        remove: { color: colors.danger, fontSize: 14, fontWeight: '600', marginTop: Spacing.md },
      }),
    [colors]
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.overlay} onPress={onClose}>
          <Pressable style={styles.card} onPress={() => {}}>
            <Text style={styles.title} numberOfLines={1}>Nickname for {name}</Text>
            <Text style={styles.note}>Only you will see this name. {name} will not be told.</Text>
            <TextInput
              style={styles.input}
              value={value}
              onChangeText={setValue}
              placeholder="Nickname"
              placeholderTextColor={colors.textMuted}
              maxLength={40}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={() => onSave(value.trim())}
              accessibilityLabel={`Nickname for ${name}`}
            />
            <Text style={styles.count}>{value.length}/40</Text>
            <View style={styles.actions}>
              <TouchableOpacity style={styles.action} onPress={onClose} accessibilityRole="button" accessibilityLabel="Cancel">
                <Text style={[styles.actionText, { color: colors.textMuted }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.action} onPress={() => onSave(value.trim())} accessibilityRole="button" accessibilityLabel="Save nickname">
                <Text style={styles.actionText}>Save</Text>
              </TouchableOpacity>
            </View>
            {initial ? (
              <TouchableOpacity onPress={() => onSave('')} accessibilityRole="button" accessibilityLabel="Remove nickname">
                <Text style={styles.remove}>Remove nickname</Text>
              </TouchableOpacity>
            ) : null}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
