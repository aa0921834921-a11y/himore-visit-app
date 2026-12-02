import { addDays, ymd } from '../../lib/util';

/** 期間:YYYY-MM-DD(含頭尾)與顯示用文字 */
export interface Period {
  from: string;
  to: string;
  label: string;
}

const CN: Record<string, number> = { 零: 0, 〇: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

/** 「三」「十二」「兩」「12」→ 數字 */
export function cnNum(x: string): number | null {
  if (/^\d+$/.test(x)) return Number(x);
  if (!x || ![...x].every((c) => c in CN)) return null;
  if (x === '十') return 10;
  if (x.startsWith('十')) return 10 + (CN[x[1]] ?? 0);
  if (x.length === 2 && x[1] === '十') return CN[x[0]] * 10;
  if (x.length === 3 && x[1] === '十') return CN[x[0]] * 10 + CN[x[2]];
  return x.length === 1 ? CN[x] : null;
}

const md = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}`;
const monday = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));
const range = (a: Date, b: Date, label: string): Period => ({ from: ymd(a), to: ymd(b), label });
const day = (d: Date, label?: string): Period => range(d, d, label || md(d));
const monthRange = (y: number, m: number, label: string): Period => range(new Date(y, m, 1), new Date(y, m + 1, 0), label);

/**
 * 把「今天、上週、11月、12/1、最近三個月、2026-11-03」這類說法換成日期區間。
 * 用程式算,不交給語言模型猜(模型常算錯星期幾)。找不到就回傳 null。
 * 沒寫年份的日期:比今天晚一個月以上,就當作去年(問的是過去的拜訪)。
 */
export function parsePeriod(text: string, today = new Date()): Period | null {
  const t = (text || '').replace(/\s+/g, '');
  if (!t) return null;
  const y = today.getFullYear();
  const pastYear = (m: number, d = 1) => (new Date(y, m, d).getTime() - today.getTime() > 31 * 86400000 ? y - 1 : y);
  let m: RegExpExecArray | null;

  // 期間:12/1~12/5、12/1到12/5
  if ((m = /(\d{1,2})[/月](\d{1,2})[日號]?(?:~|～|-|–|到|至)(?:(\d{1,2})[/月])?(\d{1,2})[日號]?/.exec(t))) {
    const m1 = Number(m[1]) - 1;
    const yy = pastYear(m1, Number(m[2]));
    const a = new Date(yy, m1, Number(m[2]));
    const b = new Date(yy, m[3] ? Number(m[3]) - 1 : m1, Number(m[4]));
    if (b >= a) return range(a, b, `${md(a)}–${md(b)}`);
  }
  if ((m = /(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/.exec(t))) return day(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if ((m = /(\d{4})年(\d{1,2})月(?!\d)/.exec(t))) return monthRange(Number(m[1]), Number(m[2]) - 1, `${m[1]}年${Number(m[2])}月`);
  if ((m = /(?<!\d)(\d{1,2})[/月](\d{1,2})[日號]?/.exec(t))) {
    const mm = Number(m[1]) - 1;
    const dd = Number(m[2]);
    if (mm >= 0 && mm < 12 && dd >= 1 && dd <= 31) return day(new Date(pastYear(mm, dd), mm, dd));
  }
  if (/今天|今日/.test(t)) return day(today, '今天');
  if (/昨天|昨日/.test(t)) return day(addDays(today, -1), '昨天');
  if (/前天/.test(t)) return day(addDays(today, -2), '前天');

  if ((m = /(?:最近|近|過去)([0-9一二兩三四五六七八九十]+)(天|日|週|周|個?禮拜|個?星期|個?月|年)/.exec(t))) {
    const n = cnNum(m[1]) || 1;
    const u = m[2];
    let from: Date;
    if (/天|日/.test(u)) from = addDays(today, -(n - 1));
    else if (/週|周|禮拜|星期/.test(u)) from = addDays(today, -7 * n + 1);
    else if (/月/.test(u)) from = new Date(y, today.getMonth() - n, today.getDate() + 1);
    else from = new Date(y - n, today.getMonth(), today.getDate() + 1);
    return range(from, today, `最近${m[1]}${u}`);
  }
  if (/上上(週|周|禮拜|星期)/.test(t)) {
    const a = addDays(monday(today), -14);
    return range(a, addDays(a, 6), '上上週');
  }
  if (/上(個)?(週|周|禮拜|星期)/.test(t)) {
    const a = addDays(monday(today), -7);
    return range(a, addDays(a, 6), '上週');
  }
  if (/下(個)?(週|周|禮拜|星期)/.test(t)) {
    const a = addDays(monday(today), 7);
    return range(a, addDays(a, 6), '下週');
  }
  if (/(這|本|今)(個)?(週|周|禮拜|星期)|週報|周報/.test(t)) {
    const a = monday(today);
    return range(a, addDays(a, 6), '本週');
  }
  if (/上(個)?月/.test(t)) return monthRange(today.getMonth() === 0 ? y - 1 : y, (today.getMonth() + 11) % 12, '上個月');
  if (/(這|本)(個)?月|月報/.test(t)) return monthRange(y, today.getMonth(), '本月');
  if ((m = /(?<![\d/])([0-9一二三四五六七八九十]{1,3})月(?![\d份]?[日號])/.exec(t))) {
    const n = cnNum(m[1]);
    if (n && n >= 1 && n <= 12) return monthRange(pastYear(n - 1), n - 1, `${n}月`);
  }
  if (/去年/.test(t)) return range(new Date(y - 1, 0, 1), new Date(y - 1, 11, 31), '去年');
  if (/今年|本年/.test(t)) return range(new Date(y, 0, 1), new Date(y, 11, 31), '今年');
  return null;
}

/** 日期區間的短標籤:12/1、12/1–12/7 */
export function periodShort(p: Period): string {
  const f = (s: string) => `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}`;
  return p.from === p.to ? f(p.from) : `${f(p.from)}–${f(p.to)}`;
}
