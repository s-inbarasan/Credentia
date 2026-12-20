/**
 * Generate an RFC 9562 UUID v4 using Web Crypto randomUUID (with CSPRNG fallback).
 */
export function generateUuidV4(): string {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = Array.from(b).map((x) => x.toString(16).padStart(2, '0'));
  return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`;
}

/**
 * Generate a time-ordered RFC 9562 UUID v7 (sortable by creation timestamp).
 */
export function generateUuidV7(timestampMs = Date.now()): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  const ts = BigInt(Math.max(0, Math.floor(timestampMs)));
  b[0] = Number((ts >> 40n) & 0xffn);
  b[1] = Number((ts >> 32n) & 0xffn);
  b[2] = Number((ts >> 24n) & 0xffn);
  b[3] = Number((ts >> 16n) & 0xffn);
  b[4] = Number((ts >> 8n) & 0xffn);
  b[5] = Number(ts & 0xffn);
  b[6] = (b[6] & 0x0f) | 0x70; // version 7
  b[8] = (b[8] & 0x3f) | 0x80; // variant RFC 4122
  const hex = Array.from(b).map((x) => x.toString(16).padStart(2, '0'));
  return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`;
}

export function generateNanoId(length = 21): string {
  const clamped = Math.max(8, Math.min(64, Math.floor(length)));
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_-';
  const buf = new Uint8Array(clamped);
  crypto.getRandomValues(buf);
  let out = '';
  for (let i = 0; i < clamped; i++) {
    out += alphabet[buf[i] & 63];
  }
  return out;
}

export function formatRelativeTime(targetMs: number, nowMs = Date.now()): string {
  const diffSec = Math.round((targetMs - nowMs) / 1000);
  const abs = Math.abs(diffSec);
  const suffix = diffSec >= 0 ? 'from now' : 'ago';
  if (abs < 5) return 'just now';
  if (abs < 60) return `${abs}s ${suffix}`;
  const mins = Math.round(abs / 60);
  if (mins < 60) return `${mins}m ${suffix}`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours}h ${suffix}`;
  const days = Math.round(hours / 24);
  if (days < 60) return `${days}d ${suffix}`;
  const years = (days / 365).toFixed(1);
  return `${years}y ${suffix}`;
}

export interface CronExplanation {
  valid: boolean;
  error?: string;
  summary: string;
  fields: Array<{ name: string; value: string; description: string }>;
  nextRuns: string[];
}

function parseCronField(expr: string, min: number, max: number): number[] | null {
  const values = new Set<number>();
  const parts = expr.split(',');
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) return null;
    const [rangePart, stepPart] = trimmed.split('/');
    const step = stepPart ? Number(stepPart) : 1;
    if (!Number.isInteger(step) || step <= 0) return null;

    if (rangePart === '*') {
      for (let v = min; v <= max; v += step) values.add(v);
    } else if (rangePart.includes('-')) {
      const [aStr, bStr] = rangePart.split('-');
      const a = Number(aStr);
      const b = Number(bStr);
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < min || b > max || a > b) return null;
      for (let v = a; v <= b; v += step) values.add(v);
    } else {
      const single = Number(rangePart);
      if (!Number.isInteger(single) || single < min || single > max) return null;
      if (stepPart) {
        for (let v = single; v <= max; v += step) values.add(v);
      } else {
        values.add(single);
      }
    }
  }
  return Array.from(values).sort((a, b) => a - b);
}

function describeField(expr: string, unit: string): string {
  if (expr === '*') return `Every ${unit}`;
  if (/^\*\/(\d+)$/.test(expr)) return `Every ${expr.slice(2)} ${unit}s`;
  if (/^\d+$/.test(expr)) return `At ${unit} ${expr}`;
  return `Matching ${expr}`;
}

export function explainCron(expression: string, fromDate = new Date()): CronExplanation {
  const parts = expression.trim().split(/\s+/);
  if (parts.length !== 5) {
    return {
      valid: false,
      error: 'Expected a standard 5-field cron schedule: minute hour day-of-month month day-of-week.',
      summary: '',
      fields: [],
      nextRuns: [],
    };
  }

  const [minStr, hourStr, domStr, monStr, dowStr] = parts;
  const mins = parseCronField(minStr, 0, 59);
  const hours = parseCronField(hourStr, 0, 23);
  const doms = parseCronField(domStr, 1, 31);
  const mons = parseCronField(monStr, 1, 12);
  const dows = parseCronField(dowStr, 0, 6);

  if (!mins || !hours || !doms || !mons || !dows) {
    return {
      valid: false,
      error: 'One or more cron fields contain invalid numbers or ranges (DOW uses 0=Sun through 6=Sat).',
      summary: '',
      fields: [],
      nextRuns: [],
    };
  }

  const minSet = new Set(mins);
  const hourSet = new Set(hours);
  const domSet = new Set(doms);
  const monSet = new Set(mons);
  const dowSet = new Set(dows);

  const nextRuns: string[] = [];
  const cursor = new Date(fromDate.getTime());
  cursor.setSeconds(0, 0);
  cursor.setMinutes(cursor.getMinutes() + 1);

  const maxIterations = 60 * 24 * 366; // up to 1 year ahead
  for (let i = 0; i < maxIterations && nextRuns.length < 5; i++) {
    if (
      monSet.has(cursor.getMonth() + 1) &&
      domSet.has(cursor.getDate()) &&
      dowSet.has(cursor.getDay()) &&
      hourSet.has(cursor.getHours()) &&
      minSet.has(cursor.getMinutes())
    ) {
      nextRuns.push(cursor.toLocaleString());
    }
    cursor.setMinutes(cursor.getMinutes() + 1);
  }

  const summary =
    expression.trim() === '* * * * *'
      ? 'Runs every minute.'
      : `Runs at ${minStr === '*' ? 'every minute' : `minute ${minStr}`}, ${hourStr === '*' ? 'every hour' : `hour ${hourStr}`}, day ${domStr}, month ${monStr}, weekday ${dowStr}.`;

  return {
    valid: true,
    summary,
    fields: [
      { name: 'Minute (0-59)', value: minStr, description: describeField(minStr, 'minute') },
      { name: 'Hour (0-23)', value: hourStr, description: describeField(hourStr, 'hour') },
      { name: 'Day of Month (1-31)', value: domStr, description: describeField(domStr, 'day') },
      { name: 'Month (1-12)', value: monStr, description: describeField(monStr, 'month') },
      { name: 'Day of Week (0-6)', value: dowStr, description: describeField(dowStr, 'weekday') },
    ],
    nextRuns,
  };
}
