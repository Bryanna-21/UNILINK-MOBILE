// The words and numbers shown while a post uploads. Pure, so it is tested on its own.

export function progressPercent(loaded?: number | null, total?: number | null): number | null {
  const l = Number(loaded);
  const t = Number(total);
  if (!(t > 0) || !Number.isFinite(l) || l < 0) return null;
  return Math.min(100, Math.round((l / t) * 100));
}

// On the Post button. At 100% the phone has sent everything, but the server still has to store the files, so say so.
export function buttonLabel(progress: number | null): string | null {
  if (progress === null) return null;
  return progress >= 100 ? 'Finishing…' : `${progress}%`;
}

export function uploadNote(progress: number | null): string {
  if (progress === null) return 'Uploading. Attachments can take a minute on a slow connection.';
  if (progress >= 100) return 'Almost done. The server is saving your files.';
  return `Uploading ${progress}%. Attachments can take a minute on a slow connection.`;
}
