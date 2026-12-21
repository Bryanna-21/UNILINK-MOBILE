import { useMemo } from 'react';
import { Modal, View, Text, TouchableOpacity, Pressable, StyleSheet } from 'react-native';
import { useColors, Radius, Spacing } from '../constants/theme';
import { REACTION_EMOJIS, type MessageAction } from '../utils/chatUi';

// The menu that opens when you press and hold a message: react with an emoji, then the things you can do with it.
// Which actions appear is decided by availableActions() in utils/chatUi.ts; this component only draws them.

type Choice = Exclude<MessageAction, 'react'>;

const LABELS: Record<Choice, string> = {
  share: 'Copy or share',
  edit: 'Edit',
  unsend: 'Unsend for everyone',
  delete: 'Delete for me',
  report: 'Report',
};
const DESTRUCTIVE: Choice[] = ['unsend', 'delete', 'report'];

interface Props {
  visible: boolean;
  actions: MessageAction[];
  myReaction: string | null;
  onClose: () => void;
  onReact: (emoji: string) => void;
  onChoose: (choice: Choice) => void;
}

export function MessageActionSheet({ visible, actions, myReaction, onClose, onReact, onChoose }: Props) {
  const colors = useColors();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
        sheet: {
          backgroundColor: colors.surface,
          borderTopLeftRadius: Radius.lg,
          borderTopRightRadius: Radius.lg,
          paddingBottom: Spacing.xl,
          paddingTop: Spacing.sm,
        },
        handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: Spacing.sm },
        reactions: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm },
        reaction: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
        reactionOn: { backgroundColor: colors.background, borderWidth: 2, borderColor: colors.primary },
        reactionText: { fontSize: 26 },
        row: { paddingVertical: Spacing.md, paddingHorizontal: Spacing.lg, borderTopWidth: 1, borderTopColor: colors.border },
        rowText: { color: colors.text, fontSize: 16, fontWeight: '600' },
        rowTextDanger: { color: colors.danger },
        cancelText: { color: colors.textMuted, fontSize: 16, fontWeight: '700', textAlign: 'center' },
      }),
    [colors]
  );

  const choices = actions.filter((a): a is Choice => a !== 'react');

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose} accessibilityLabel="Close message options">
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />
          {actions.includes('react') ? (
            <View style={styles.reactions}>
              {REACTION_EMOJIS.map((emoji) => (
                <TouchableOpacity
                  key={emoji}
                  style={[styles.reaction, myReaction === emoji && styles.reactionOn]}
                  onPress={() => onReact(emoji)}
                  accessibilityRole="button"
                  accessibilityLabel={myReaction === emoji ? `Remove your ${emoji} reaction` : `React with ${emoji}`}
                >
                  <Text style={styles.reactionText}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
          {choices.map((choice) => (
            <TouchableOpacity
              key={choice}
              style={styles.row}
              onPress={() => onChoose(choice)}
              accessibilityRole="button"
              accessibilityLabel={LABELS[choice]}
            >
              <Text style={[styles.rowText, DESTRUCTIVE.includes(choice) && styles.rowTextDanger]}>{LABELS[choice]}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity style={styles.row} onPress={onClose} accessibilityRole="button" accessibilityLabel="Cancel">
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
