// What the "the app closed unexpectedly" report says. Pure (no React, no storage), so it is tested on its own. It contains the
// technical error, the screen and what the app was doing, and nothing about the person or what they typed.

export interface CrashRecord {
  kind: 'js-error' | 'closed-while-busy';
  at: string;
  screen?: string;
  activity?: string; // what the app was in the middle of, for example "posting with 2 photos"
  message?: string;
  stack?: string;
  fatal?: boolean;
}

export const REPORT_MAX = 1900; // the server accepts 2000; keep room

const clip = (text: string, max: number) => (text.length > max ? text.slice(0, max - 1) + '…' : text);

export function describeCrash(record: CrashRecord): string {
  const doing = record.activity ? ` while ${record.activity}` : '';
  return record.kind === 'closed-while-busy'
    ? `UniLink closed${doing}.`
    : `UniLink hit an error${doing}.`;
}

export function formatCrashReport(record: CrashRecord, info: { appVersion: string; platform: string }): string {
  const lines = [
    'Automatic report: the app closed unexpectedly.',
    `When: ${record.at}`,
    `App version: ${info.appVersion} (${info.platform})`,
    `Screen: ${record.screen || 'unknown'}`,
    `Doing: ${record.activity || 'unknown'}`,
    `Kind: ${record.kind === 'js-error' ? 'error in the app' : 'closed with no error recorded (possibly the phone ran out of memory)'}`,
  ];
  if (record.message) lines.push(`Error: ${clip(record.message, 300)}`);
  let report = lines.join('\n');
  if (record.stack) {
    const stack = record.stack
      .split('\n')
      .slice(0, 25)
      .map((line) => clip(line.trim(), 160))
      .join('\n');
    report += `\nStack:\n${stack}`;
  }
  return clip(report, REPORT_MAX);
}

// A "busy" marker older than this is from a phone that was simply switched off or swiped away, not a crash worth reporting.
export const BUSY_MAX_AGE_MS = 10 * 60 * 1000;

export function busyMarkerIsFresh(at: string | undefined, now: number = Date.now()): boolean {
  const t = at ? Date.parse(at) : NaN;
  return Number.isFinite(t) && now - t >= 0 && now - t <= BUSY_MAX_AGE_MS;
}
