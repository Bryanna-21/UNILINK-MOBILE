import { useMemo, type ReactNode } from 'react';
import { Modal, View, Text, TouchableOpacity, Pressable, StyleSheet } from 'react-native';
import { useColors, Radius, Spacing } from '../constants/theme';

// A simple bottom sheet with a title and a list of choices. Used for the chat-list long-press menu and the attach menu.
export interface SheetOption {
  id: string;
  label: string;
  hint?: string;
  destructive?: boolean;
}

interface Props {
  visible: boolean;
  title?: string;
  subtitle?: string;
  avatar?: ReactNode;
  options: SheetOption[];
  onChoose: (id: string) => void;
  onClose: () => void;
}

export function OptionSheet({ visible, title, subtitle, avatar, options, onChoose, onClose }: Props) {
  const colors = useColors();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
        sheet: { backgroundColor: colors.surface, borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg, paddingBottom: Spacing.xl, paddingTop: Spacing.sm },
        handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: Spacing.sm },
        header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md, gap: Spacing.md },
        headerText: { flex: 1 },
        title: { color: colors.text, fontSize: 17, fontWeight: '700' },
        subtitle: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
        row: { paddingVertical: Spacing.md, paddingHorizontal: Spacing.lg, borderTopWidth: 1, borderTopColor: colors.border },
        rowText: { color: colors.text, fontSize: 16, fontWeight: '600' },
        rowTextDanger: { color: colors.danger },
        hint: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
        cancelText: { color: colors.textMuted, fontSize: 16, fontWeight: '700', textAlign: 'center' },
      }),
    [colors]
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose} accessibilityLabel="Close menu">
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />
          {title ? (
            <View style={styles.header}>
              {avatar}
              <View style={styles.headerText}>
                <Text style={styles.title} numberOfLines={1}>{title}</Text>
                {subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
              </View>
            </View>
          ) : null}
          {options.map((option) => (
            <TouchableOpacity key={option.id} style={styles.row} onPress={() => onChoose(option.id)} accessibilityRole="button" accessibilityLabel={option.label}>
              <Text style={[styles.rowText, option.destructive && styles.rowTextDanger]}>{option.label}</Text>
              {option.hint ? <Text style={styles.hint}>{option.hint}</Text> : null}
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
