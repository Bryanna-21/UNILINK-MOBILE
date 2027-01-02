import { useState } from 'react';
import { Alert, Text, TouchableOpacity } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { useColors } from '../constants/theme';

const MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  mp4: 'video/mp4', mov: 'video/quicktime', m4a: 'audio/mp4', mp3: 'audio/mpeg', pdf: 'application/pdf',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

// The folder chosen this session, so the person is asked only once.
let folder: Directory | null = null;

const extensionOf = (value: string) => /\.([a-z0-9]{2,5})(?:\?|$)/i.exec(value)?.[1]?.toLowerCase();

export function SaveButton({ url, name, color }: { url: string; name?: string | null; color?: string }) {
  const colors = useColors();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      if (!folder) folder = await Directory.pickDirectoryAsync();
      const ext = extensionOf(name || '') || extensionOf(url) || 'bin';
      const base = (name || 'UniLink').replace(/\.[a-z0-9]+$/i, '').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 50);
      const temp = await File.downloadFileAsync(url, new File(Paths.cache, `download.${ext}`), { idempotent: true });
      const target = folder.createFile(`${base}_${Date.now()}.${ext}`, MIME[ext] ?? 'application/octet-stream');
      target.write(await temp.bytes());
      temp.delete();
      Alert.alert('Saved', 'The file is in the folder you chose.');
    } catch (e: any) {
      folder = null;
      if (!/cancel/i.test(String(e?.message))) Alert.alert('Download failed', String(e?.message ?? e).slice(0, 200));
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
