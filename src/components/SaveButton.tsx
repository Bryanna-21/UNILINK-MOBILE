import { useState } from 'react';
import { Alert, Text, TouchableOpacity } from 'react-native';
import * as Sharing from 'expo-sharing';
import { downloadFile } from '../utils/fileDownload';
import { useColors } from '../constants/theme';

// Downloads a file, then opens Android's sheet so it can be saved to the gallery or Files.
export function SaveButton({ url, name, color }: { url: string; name?: string | null; color?: string }) {
  const colors = useColors();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const title = `${(name || 'unilink').replace(/\.[a-z0-9]+$/i, '')}-${url.split('/').pop()?.split('.')[0]?.slice(-8) ?? ''}`;
      const file = await downloadFile(title, url);
      await Sharing.shareAsync(file.uri);
    } catch {
      Alert.alert('Download failed', 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <TouchableOpacity onPress={save} disabled={busy} style={{ paddingVertical: 6 }} accessibilityRole="button" accessibilityLabel="Download">
      <Text style={{ color: color ?? colors.primary }}>{busy ? 'Downloading…' : '⬇ Download'}</Text>
    </TouchableOpacity>
  );
}
