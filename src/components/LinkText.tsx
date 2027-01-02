import { Alert, Linking, Text, TextProps } from 'react-native';
import { router } from 'expo-router';
import { WEB_URL } from './LinkRow';

const LINK = /(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])/g;
const OWN = new RegExp(`^${WEB_URL.replace(/[.]/g, '\\.')}/(post|user)/([a-f0-9]{24})$`, 'i');

// Text with tappable links. UniLink post and profile links open inside the app.
export function LinkText({ children, ...props }: TextProps & { children: string }) {
  const go = (url: string) => {
    const own = OWN.exec(url);
    if (own) router.push(`/${own[1]}/${own[2]}` as any);
    else Linking.openURL(url).catch(() => Alert.alert('Could not open the link', url));
  };
  return (
    <Text {...props}>
      {String(children).split(LINK).map((part, i) =>
        i % 2 ? (
          <Text key={i} style={{ textDecorationLine: 'underline' }} onPress={() => go(part)} accessibilityRole="link">
            {part}
          </Text>
        ) : (
          part
        )
      )}
    </Text>
  );
}
