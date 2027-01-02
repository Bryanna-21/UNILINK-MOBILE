import { Alert, Linking, Share, Text, TouchableOpacity, View } from 'react-native';
import { useColors } from '../constants/theme';

export const WEB_URL = 'https://unilink-frontend.bryannamanu.workers.dev';

// Share a link to a post or a profile. Android's share sheet includes "Copy".
export function LinkRow({ path }: { path: string }) {
  const colors = useColors();
  const url = `${WEB_URL}${path}`;
  const open = (action: Promise<unknown>) => action.catch(() => Alert.alert('Could not share the link', url));
  return (
    <View style={{ flexDirection: 'row', gap: 20, paddingVertical: 8, justifyContent: 'center' }}>
      <TouchableOpacity onPress={() => open(Share.share({ message: url }))} accessibilityRole="button">
        <Text style={{ color: colors.primary }}>🔗 Copy or share link</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => open(Linking.openURL(`https://wa.me/?text=${encodeURIComponent(url)}`))} accessibilityRole="button">
        <Text style={{ color: colors.primary }}>WhatsApp</Text>
      </TouchableOpacity>
    </View>
  );
}
