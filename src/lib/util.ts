export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function pad(n: number, w = 2): string {
  return String(n).padStart(w, '0');
}

export function ymd(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** 2025/01/21 */
export function fmtDate(iso?: string): string {
  if (!iso) return '—';
  const d = iso.length === 10 ? parseYmd(iso) : new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
}

/** 1/27 */
export function fmtShortDate(iso?: string): string {
  if (!iso) return '';
  const d = iso.length === 10 ? parseYmd(iso) : new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

/** 2025/01/21 14:30 */
export function fmtDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return `${fmtDate(iso)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtTime(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
export function weekday(dateYmd: string): string {
  return WEEK[parseYmd(dateYmd).getDay()];
}

/** 00:08:26 */
export function fmtClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

export function fmtHours(ms: number): string {
  return `${(ms / 3600000).toFixed(1)} 小時`;
}

export function pct(n: number, d: number): string {
  if (!d) return '—';
  return `${((n / d) * 100).toFixed(1)}%`;
}

export function isSameDay(iso: string, dateYmd: string): boolean {
  return ymd(new Date(iso)) === dateYmd;
}

export function daysBetween(a: Date, b: Date): number {
  const A = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
  const B = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
  return Math.round((B - A) / 86400000);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export function truncate(s: string, n: number): string {
  const t = s.trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

export function shortName(name: string): string {
  return name.replace(/(股份)?有限公司$/, '').replace(/工業$|精密$/, (m) => m);
}

export function csvEscape(v: string | number | undefined | null): string {
  const s = v === undefined || v === null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: (string | number | undefined | null)[][]): string {
  return '﻿' + rows.map((r) => r.map(csvEscape).join(',')).join('\r\n');
}

/** 簡易 CSV 解析:支援引號、逗號、換行與 BOM */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

/** 距今幾天(今天=0);沒有日期回傳 null */
export function daysAgo(iso?: string): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const a = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const n = new Date();
  const b = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
  return Math.max(0, Math.round((b - a) / 86400000));
}

/**
 * 電話統一格式:區碼-號碼#分機(例:02-27883232#1516、03-4780200#8307);手機 0912-345-678
 * 接受名片上常見寫法:「03-478-0200 轉 8307」「(02)2788-3232 分機 1516」「02 2788 3232 ext.1516」
 */
export function normalizePhone(input?: string): string {
  const raw = (input || '').trim();
  if (!raw) return '';
  const m = raw.match(/^(.*?)(?:\s*(?:轉|分機|ext\.?|EXT\.?|Ext\.?|x|#)\s*(\d{1,6}))\s*$/);
  const main = (m ? m[1] : raw).replace(/^\+886\s*-?\s*/, '0').replace(/[^\d]/g, '');
  const ext = m ? m[2] : '';
  if (!main) return raw;
  let out = main;
  if (/^09\d{8}$/.test(main)) out = `${main.slice(0, 4)}-${main.slice(4, 7)}-${main.slice(7)}`;
  else if (main.startsWith('0')) {
    // 台灣區碼:02、03、04…;037、049、089、082 是三碼;0826、0836 是四碼
    const area = /^08(26|36)/.test(main) ? 4 : /^0(37|49|89|82)/.test(main) ? 3 : 2;
    out = `${main.slice(0, area)}-${main.slice(area)}`;
  }
  return ext ? `${out}#${ext}` : out;
}
