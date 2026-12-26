// Pure helpers for sending photos, videos and documents in a chat. No React, no network, so they are tested on their own.

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024; // the server's limit as well

export type AttachmentKind = 'image' | 'video' | 'document';

export interface Attachment {
  uri: string;
  name: string;
  type: string; // mime type
  size?: number | null;
}

const DOCUMENT_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

export function fileKind(mime?: string | null): AttachmentKind {
  const type = String(mime || '').toLowerCase();
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('video/')) return 'video';
  return 'document';
}

export function isAllowedType(mime?: string | null): boolean {
  const type = String(mime || '').toLowerCase();
  return type.startsWith('image/') || type.startsWith('video/') || DOCUMENT_TYPES.includes(type);
}

export function attachmentLabel(kind: AttachmentKind): string {
  return kind === 'image' ? 'Photo' : kind === 'video' ? 'Video' : 'Document';
}

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes < 0 || !Number.isFinite(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

// Why this file cannot be sent, in words for the person, or null when it is fine.
export function checkAttachment(a: Pick<Attachment, 'type' | 'size'>): string | null {
  if (!isAllowedType(a.type)) return 'That file type cannot be sent. Choose a photo, a video, a PDF or a Word document.';
  if (a.size && a.size > MAX_ATTACHMENT_BYTES) return `That file is too large (${formatFileSize(a.size)}). The limit is 25 MB.`;
  return null;
}

function nameFromUri(uri: string): string {
  const last = String(uri || '').split('?')[0].split('/').pop() || '';
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

// What the photo picker hands back, turned into one shape.
export function fromImageAsset(asset: { uri: string; fileName?: string | null; mimeType?: string | null; type?: string | null; fileSize?: number | null }): Attachment {
  const isVideo = asset.type === 'video' || String(asset.mimeType || '').startsWith('video/');
  const type = asset.mimeType || (isVideo ? 'video/mp4' : 'image/jpeg');
  const fallback = isVideo ? 'video.mp4' : 'photo.jpg';
  return { uri: asset.uri, name: (asset.fileName || nameFromUri(asset.uri) || fallback).slice(0, 100), type, size: asset.fileSize ?? null };
}

// What the document picker hands back.
export function fromDocumentAsset(asset: { uri: string; name?: string | null; mimeType?: string | null; size?: number | null }): Attachment {
  return { uri: asset.uri, name: (asset.name || nameFromUri(asset.uri) || 'document').slice(0, 100), type: asset.mimeType || 'application/octet-stream', size: asset.size ?? null };
}

// A smaller copy of a photo for the chat bubble, so a conversation does not eat the person's data. Only Cloudinary photo links
// without a transformation already in them are changed; anything else (videos, documents, other hosts) is returned as it is.
export function resizedImageUrl(url: string | null | undefined, width: number): string {
  const link = String(url || '');
  const marker = '/image/upload/';
  if (!/^https:\/\/res\.cloudinary\.com\//.test(link) || !link.includes(marker)) return link;
  const [head, tail] = [link.slice(0, link.indexOf(marker) + marker.length), link.slice(link.indexOf(marker) + marker.length)];
  const firstPart = tail.split('/')[0];
  if (/^[a-z]{1,3}_[^/]+(,[a-z]{1,3}_[^/]+)*$/i.test(firstPart) && !/^v\d+$/.test(firstPart)) return link; // already transformed
  return `${head}w_${Math.round(width)},q_auto,f_auto/${tail}`;
}
