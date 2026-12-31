// The picture shown for a post in a profile grid: the photo, a frame of the video, or page 1 of the document.
type M = { type: string; url: string; pages?: { page: number; url: string }[] };

const shrink = (url: string, extra = '') => url.replace('/upload/', `/upload/${extra}w_400,c_limit,q_auto/`);

export function postThumb(media?: M[]): string | null {
  const first = media?.[0];
  if (!first?.url) return null;
  if (first.type === 'image') return shrink(first.url);
  if (first.type === 'video') {
    if (!first.url.includes('/video/upload/')) return null;
    return shrink(first.url, 'so_0,').replace(/\.[a-z0-9]+(\?.*)?$/i, '.jpg');
  }
  const page = [...(first.pages ?? [])].sort((a, b) => a.page - b.page)[0];
  return page ? shrink(page.url) : null;
}
