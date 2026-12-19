// Small pure helpers for the Privacy Notice screens (the same rules as the web app's utils/legalUi.js).

export type LinkPart = { type: 'text' | 'link'; value: string };

// Splits text into plain pieces and https:// links so a link in the notice can be tapped. Only https links are made
// tappable; everything is drawn as text, so notice text can never inject anything.
export function linkify(text: unknown): LinkPart[] {
  const parts: LinkPart[] = [];
  const re = /(https:\/\/[^\s<>"')]+[^\s<>"').,;:!?])/g;
  const s = String(text == null ? '' : text);
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    if (m.index > last) parts.push({ type: 'text', value: s.slice(last, m.index) });
    parts.push({ type: 'link', value: m[0] });
    last = m.index + m[0].length;
  }
  if (last < s.length) parts.push({ type: 'text', value: s.slice(last) });
  return parts;
}

export interface LegalStatus {
  currentVersion: string;
  acknowledgedVersion: string | null;
  needsAcknowledgement: boolean;
}

// The prompt shows only when the server says this person has not confirmed the current version. If the status could
// not be loaded (offline, server down) nobody is blocked: an outage must never lock people out of their account.
export const needsGate = (status: LegalStatus | null | undefined): boolean => !!status && status.needsAcknowledgement === true;

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

// What the notice screens draw. The server (GET /api/legal/privacy) answers { version, effectiveDate, reviewStatus,
// complete, openItems, notice: { title, intro, sections } }: the text sits one level down, inside `notice`. This turns that
// into a flat, always-safe shape. Anything missing or malformed becomes an empty list, never a crash: a notice that cannot
// be drawn must not take the app down.
export interface NormalizedNotice {
  version: string;
  effectiveDate: string;
  intro?: string;
  sections: { id: string; number: number | string; title: string; blocks: { p?: string; ul?: string[] }[] }[];
  isDraft: boolean;
  missing: string[];
}

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

export function normalizePrivacyNotice(raw: unknown): NormalizedNotice {
  const outer: Record<string, any> = isObj(raw) ? raw : {};
  const body: Record<string, any> = isObj(outer.notice) ? outer.notice : outer;
  const sections = (Array.isArray(body.sections) ? body.sections : []).filter(isObj).map((s: Record<string, any>, i: number) => ({
    id: String(s.id ?? `section-${i}`),
    number: typeof s.number === 'number' || typeof s.number === 'string' ? s.number : i + 1,
    title: String(s.title ?? ''),
    blocks: (Array.isArray(s.blocks) ? s.blocks : []).filter(isObj).flatMap((b: Record<string, any>): { p?: string; ul?: string[] }[] => {
      if (Array.isArray(b.ul)) return [{ ul: b.ul.filter((x: unknown) => typeof x === 'string') as string[] }];
      if (typeof b.p === 'string') return [{ p: b.p }];
      return [];
    }),
  }));
  return {
    version: String(outer.version ?? body.version ?? ''),
    effectiveDate: String(outer.effectiveDate ?? body.effectiveDate ?? ''),
    intro: typeof body.intro === 'string' ? body.intro : undefined,
    sections,
    isDraft: typeof outer.reviewStatus === 'string' ? outer.reviewStatus !== 'reviewed' : outer.isDraft === true,
    missing: Array.isArray(outer.openItems) ? outer.openItems.filter((x: unknown) => typeof x === 'string') : [],
  };
}
