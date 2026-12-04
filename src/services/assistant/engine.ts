import type { AppState, Visit } from '../../types';
import { getState } from '../../store/store';
import { CATEGORIES } from '../../store/options';
import { categoriesOf, customerById, questionById, userById, visitKindOf } from '../../store/selectors';
import { buildVisitReport, reportToText } from '../report';
import { answerStatusLabel } from '../export';
import { exportPreview, exportZipUrl, isActive as syncActive } from '../sync';
import { fmtBytes } from '../files';
import { uid } from '../../lib/util';
import { parsePeriod, periodShort, type Period } from './dates';
import {
  batches,
  coreName,
  customerDigest,
  customersInText,
  matchCustomers,
  matchSales,
  mdOf,
  refOf,
  salesInText,
  scopeOf,
  selectVisits,
  shortCustomer,
  visitDate,
  visitDigest,
  type Scope,
} from './context';
import { assistantLlm } from './llm';
import type { AssistantLlm, Block, Choice, ConfirmGroup, ConfirmItem, ContentKey, FileKey, Intent, Line, LlmLine, Ref } from './types';

type Progress = (m: string) => void;

/** 上一輪還沒問完的要求(例如客戶有兩家同名,等使用者點選) */
export interface Pending {
  intent: Intent;
  message: string;
  customerIds?: string[];
}

export interface Reply {
  blocks: Block[];
  pending: Pending | null;
}

interface Ctx {
  s: AppState;
  sc: Scope;
  llm: AssistantLlm;
  message: string;
  intent: Intent;
  customerIds: string[];
  salesIds: string[];
  period: Period | null;
  onProgress: Progress;
}

const text = (t: string, tone?: 'muted' | 'warn'): Block => ({ kind: 'text', text: t, tone });
const reply = (blocks: Block[], pending: Pending | null = null): Reply => ({ blocks, pending });
const uniqRefs = (refs: Ref[]) => refs.filter((r, i) => refs.findIndex((x) => x.visitId === r.visitId) === i);
const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.title])) as Record<string, string>;

/** 可以直接點來問的範例:不放特定客戶的名稱(要指定客戶的問法寫在說明裡,用「○○公司」代替) */
export const QUICK_EXAMPLES = ['幫我整理這週的拜訪週報', '誰提過明年要汰換機台?', '這個月有哪些商機?', '最近客戶最常提的顧慮'];
export const QUICK_EXAMPLES_ADMIN = ['這個月大家有哪些商機?', '幫我整理全組這週的週報', '誰提過明年要汰換機台?', '最近客戶最常提的顧慮'];

function helpReply(isAdmin: boolean, prefix?: string): Reply {
  const lines = [
    '問拜訪紀錄:「○○公司談過的預算和交期是多少?」',
    '整理週報:「幫我整理這週的拜訪週報」',
    '找客戶:「誰說過明年要汰換機台?」',
    '匯出內容:「匯出○○公司上週的文字補充」',
    '打包檔案:「匯出○○公司所有的錄音檔」',
    '更正紀錄:「把○○公司 12/1 的預算改成 500 萬」',
  ];
  if (isAdmin) lines.splice(1, 0, '問全組:「這個月大家有哪些商機?」');
  return reply([
    ...(prefix ? [text(prefix)] : []),
    { kind: 'lines', title: '我可以幫你:', lines: lines.map((t) => ({ text: t, refs: [] })), refs: [] },
    { kind: 'choices', options: (isAdmin ? QUICK_EXAMPLES_ADMIN : QUICK_EXAMPLES).map((x) => ({ label: x, send: x })) },
  ]);
}

/** 描述查詢範圍:「宏昇塑膠・本週」 */
function scopeLabel(c: Ctx): string {
  const parts: string[] = [];
  if (c.customerIds.length) parts.push(c.customerIds.map((id) => shortCustomer(customerById(c.s, id)?.name)).join('、'));
  if (c.salesIds.length) parts.push(c.salesIds.map((id) => userById(c.s, id)?.name || '').join('、'));
  if (c.period) parts.push(c.period.label === periodShort(c.period) ? c.period.label : `${c.period.label}(${periodShort(c.period)})`);
  return parts.join('・');
}

/**
 * 回答一句話:先讓語言模型理解要做什麼,再用程式找客戶、換算日期、挑紀錄,最後依類型處理
 * patch:使用者點了選項(例如兩家同名客戶選了其中一家),補進上一輪的要求
 */
export async function runAssistant(message: string, history: { role: string; text: string }[], pending: Pending | null, patch: Choice['patch'] | null, onProgress: Progress): Promise<Reply> {
  const s = getState();
  const sc = scopeOf(s);
  if (!sc) return reply([text('請先登入。')]);
  const llm = assistantLlm();

  let intent: Intent;
  let fixedCustomers: string[] | undefined;
  if (patch && pending) {
    const { customerIds, ...rest } = patch;
    intent = { ...pending.intent, ...rest };
    fixedCustomers = customerIds || pending.customerIds;
    message = pending.message;
  } else {
    // 「/all」「/help」這類指令、或只打了幾個英文字母:不送去理解,直接說明可以怎麼問
    // (否則語言模型會沿用上一題的客戶,回答上一題的內容)
    const m = message.trim();
    if (/^[/\uFF0F]/.test(m)) {
      return /^[/\uFF0F]\s*(help|h|\?|\uFF1F|說明|幫助|指令)?\s*$/i.test(m) ? helpReply(sc.isAdmin) : helpReply(sc.isAdmin, 'AI 助理不用打指令,直接用一句話說你要做什麼就好。');
    }
    if (!/[\u4e00-\u9fff\d]/.test(m) && m.length <= 6) return helpReply(sc.isAdmin, '我不太確定你要做什麼,可以這樣問:');
    // 問行程(「今天有安排行程嗎」「明天排了哪些拜訪」):直接查行程,不送去語言模型(它會誤判成「幫我排行程」)
    if (isScheduleQuestion(m)) return scheduleReply(s, sc, m);
    onProgress('理解問題中');
    intent = await llm.intent(message, history, sc.isAdmin, onProgress);
  }
  if (intent.intent === 'help') return helpReply(sc.isAdmin);
  if (intent.intent === 'other') return helpReply(sc.isAdmin, '這件事我還不能幫你做(排行程、刪除資料、改設定請直接在畫面上操作)。');

  // 客戶:語言模型抓到的名稱+句子裡直接出現的名稱,一律用程式對應到客戶
  let customerIds = fixedCustomers || [];
  if (!fixedCustomers) {
    const names = Array.from(new Set([...intent.customers, ...customersInText(message, sc.customers)]));
    const m = matchCustomers(names, sc.customers);
    if (m.ambiguous) {
      return reply(
        [
          text(`「${m.ambiguous.name}」有 ${m.ambiguous.candidates.length} 家,是哪一家?`),
          { kind: 'choices', options: m.ambiguous.candidates.map((c) => ({ label: shortCustomer(c.name), patch: { customerIds: [...m.ids, c.id] } })) },
        ],
        { intent, message },
      );
    }
    if (m.missing.length && !m.ids.length) {
      return reply([text(`找不到「${m.missing.join('、')}」這家客戶${sc.isAdmin ? '' : '(只會找你負責的客戶)'},可以換個寫法或打完整的公司名稱。`)]);
    }
    customerIds = m.ids;
  }
  // 業務(主管才能指定)
  let salesIds: string[] = [];
  if (sc.isAdmin) {
    const r = matchSales(Array.from(new Set([...intent.sales, ...salesInText(message, s.users)])), s.users);
    salesIds = r.ids;
  }
  // 日期:用程式換算(更正時新的值可能也有日期,要先拿掉)
  const msgForDate = intent.intent === 'correct' ? message.replace(intent.new_value, '').replace(intent.old_value, '') : message;
  const period = parsePeriod(intent.date) || parsePeriod(msgForDate);

  const c: Ctx = { s, sc, llm, message, intent, customerIds, salesIds, period, onProgress };
  // 問「拜訪幾次」:直接數紀錄回答(語言模型常把「幫我找…」誤判成找客戶)
  if (isCountQuestion(message) && (customerIds.length || salesIds.length || period) && !['export_text', 'export_files', 'correct'].includes(intent.intent)) {
    return countReply(c);
  }
  // 指定了客戶卻被判成「找客戶」(例:「幫我找晉昌的拜訪紀錄」):改成問這家客戶的紀錄
  if (intent.intent === 'find_customers' && customerIds.length && !/哪些客戶|哪幾家|哪家|哪些公司|有誰/.test(message)) {
    return ask(c);
  }
  switch (intent.intent) {
    case 'find_customers':
      return findCustomers(c);
    case 'weekly':
      return weekly(c);
    case 'export_text':
      return exportText(c);
    case 'export_files':
      return exportFiles(c);
    case 'correct':
      return correct(c);
    default:
      return ask(c);
  }
}

// ---------------------------------------------------------------- 拜訪次數(程式直接回答)

export function isCountQuestion(m: string): boolean {
  return /(幾次|幾筆|幾趟|多少次|多少筆|多少趟|次數|拜訪過幾|總共.{0,6}(拜訪|紀錄))/.test(m);
}

function countReply(c: Ctx): Reply {
  const { s, sc } = c;
  const vs = selectVisits(sc, { customerIds: c.customerIds, salesIds: c.salesIds, period: c.period });
  const where = scopeLabel(c);
  if (!vs.length) return reply([text(`${where || '目前'}沒有拜訪紀錄。`)]);
  const byCust = new Map<string, Visit[]>();
  vs.forEach((v) => byCust.set(v.customerId || '', [...(byCust.get(v.customerId || '') || []), v]));
  const multiSales = new Set(vs.map((v) => v.salesId)).size > 1;
  const lines: Line[] = Array.from(byCust.entries()).map(([cid, list]) => {
    const conf = list.filter((v) => v.status === 'confirmed');
    const eff = conf.filter((v) => visitKindOf(v) === 'effective').length;
    const draft = list.length - conf.length;
    const parts = [`有效 ${eff}、一般 ${conf.length - eff}`, draft ? `未確認 ${draft}` : ''].filter(Boolean).join(',');
    return {
      text: `${shortCustomer(customerById(s, cid)?.name)}:共 ${list.length} 次(${parts})`, // 日期由後面的出處標籤顯示
      refs: uniqRefs(list.slice().sort((a, b) => (a.visitAt || '').localeCompare(b.visitAt || '')).map((v) => refOf(s, v, { withSales: sc.isAdmin && multiSales, withCustomer: false }))),
    };
  });
  const head = byCust.size === 1 ? `${where || ''}總共拜訪 ${vs.length} 次。` : `${where ? `${where}・` : ''}共 ${byCust.size} 家客戶、${vs.length} 次拜訪:`;
  return reply([text(head), { kind: 'lines', lines, refs: uniqRefs(lines.flatMap((l) => l.refs)) }]);
}

// ---------------------------------------------------------------- 查行程(程式直接回答)

/** 是在「問」行程,不是要「排」行程 */
export function isScheduleQuestion(m: string): boolean {
  if (/幫我(排|安排|新增|加)|排入|改到|取消|刪除/.test(m)) return false;
  return /行程|有(安排|排)|排了|安排了|要拜訪|要去(哪|拜訪)|拜訪(哪|誰)/.test(m) && /嗎|什麼|哪些|哪幾|幾(個|筆|家)|有沒有|看|\?|？|列出|查/.test(m);
}

function scheduleReply(s: AppState, sc: Scope, m: string): Reply {
  const today = new Date();
  const f = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const period = parsePeriod(m) || { from: f(today), to: f(today), label: '今天' };
  const sales = sc.isAdmin ? matchSales(salesInText(m, s.users), s.users).ids : [sc.me.id];
  const list = s.schedules
    .filter((x) => x.status !== 'cancelled' && x.date >= period.from && x.date <= period.to && (!sales.length || sales.includes(x.salesId)))
    .sort((p, q) => (p.date + p.time).localeCompare(q.date + q.time));
  const label = period.from === period.to ? (period.from === f(today) ? '今天' : mdOf(period.from)) : periodShort(period);
  const who = sc.isAdmin ? (sales.length ? sales.map((id) => userById(s, id)?.name).join('、') : '全組') : '';
  if (!list.length) return reply([text(`${label}${who}沒有安排拜訪。`)]);
  const multiDay = period.from !== period.to;
  const lines = list.slice(0, 30).map((x) => {
    const done = x.visitId ? s.visits.find((v) => v.id === x.visitId) : undefined;
    const st = done ? (done.status === 'confirmed' ? '(已記錄)' : '(記錄中)') : '';
    return `・${multiDay ? `${mdOf(x.date)} ` : ''}${x.time} ${shortCustomer(customerById(s, x.customerId)?.name)}${x.purpose ? `:${x.purpose}` : ''}${sc.isAdmin && sales.length !== 1 ? `(${userById(s, x.salesId)?.name || ''})` : ''}${st}`;
  });
  return reply([text(`${label}${who}共 ${list.length} 個拜訪行程:\n${lines.join('\n')}`)]);
}

// ---------------------------------------------------------------- 1、7 問拜訪紀錄(主管可問全組)

async function ask(c: Ctx): Promise<Reply> {
  const { s, sc } = c;
  const visits = selectVisits(sc, { customerIds: c.customerIds, salesIds: c.salesIds, period: c.period });
  const where = scopeLabel(c);
  if (!visits.length) return reply([text(`${where ? `${where}` : '目前'}沒有已整理好的拜訪紀錄,所以回答不了。`)]);
  const LIMIT = 40;
  const used = visits.slice(0, LIMIT);
  const multiCust = new Set(used.map((v) => v.customerId)).size > 1;
  const multiSales = new Set(used.map((v) => v.salesId)).size > 1;
  const tags = used.map((v, i) => ({ v, tag: `V${i + 1}` }));
  const byTag = new Map(tags.map((t) => [t.tag, t.v]));
  const transcript = used.length <= 2 ? 2500 : 0;
  const digests = tags.map((t) => ({ ...t, text: visitDigest(s, t.v, t.tag, { transcript, max: 1600 }) }));
  const groups = batches(digests, (d) => d.text.length + 2, 7000);
  const question = (c.intent.topic || c.message) + (multiCust ? '(每一點開頭先寫客戶簡稱)' : '');
  const all: LlmLine[] = [];
  for (let i = 0; i < groups.length; i++) {
    const label = groups.length > 1 ? `整理回答 ${i + 1}/${groups.length}` : '整理回答';
    c.onProgress(`查到 ${used.length} 筆拜訪,${label}中`);
    const r = await c.llm.answer(question, groups[i].map((d) => d.text).join('\n\n'), c.onProgress, label);
    all.push(...(r.lines || []));
  }
  let lines = all;
  if (groups.length > 1 && all.length > 4) {
    c.onProgress('合併回答中');
    lines = (await c.llm.merge(question, all, c.onProgress)).lines;
  }
  const toRef = (v: Visit) => refOf(s, v, { withSales: sc.isAdmin && multiSales, withCustomer: multiCust });
  const out: Line[] = lines.map((l) => ({
    text: l.text,
    refs: uniqRefs(
      (l.refs || [])
        .map((r) => byTag.get(String(r).toUpperCase()))
        .filter((v): v is Visit => !!v)
        .map(toRef),
    ),
  }));
  const blocks: Block[] = [];
  if (!out.length) blocks.push(text(`${where ? `${where}的 ` : ''}${used.length} 筆拜訪紀錄裡,沒有提到這件事。`));
  else blocks.push({ kind: 'lines', title: `${where ? `${where}・` : ''}根據 ${used.length} 筆拜訪紀錄:`, lines: out, refs: uniqRefs(out.flatMap((l) => l.refs)) });
  if (visits.length > LIMIT) blocks.push(text(`紀錄很多,只看了最近 ${LIMIT} 筆;可以加上客戶或期間(例如「11 月」)縮小範圍。`, 'muted'));
  if (!sc.isAdmin && c.intent.team) blocks.push(text('只能看你自己的拜訪紀錄,全組的情況請主管在後台問。', 'muted'));
  return reply(blocks);
}

// ---------------------------------------------------------------- 4 用內容找客戶

async function findCustomers(c: Ctx): Promise<Reply> {
  const { s, sc } = c;
  const topic = c.intent.topic || c.message;
  let pool = sc.customers;
  if (c.customerIds.length) pool = pool.filter((x) => c.customerIds.includes(x.id));
  if (c.salesIds.length) pool = pool.filter((x) => c.salesIds.includes(x.ownerId));
  const visits = selectVisits(sc, { salesIds: c.salesIds, period: c.period, statuses: ['confirmed'] });
  if (c.period) pool = pool.filter((x) => visits.some((v) => v.customerId === x.id));
  if (!pool.length) return reply([text('沒有可以查的客戶。')]);
  const LIMIT = 300;
  const usedPool = pool.slice(0, LIMIT);
  let vi = 0;
  const units = usedPool.map((cu, i) => {
    const vs = visits
      .filter((v) => v.customerId === cu.id)
      .slice(0, 3)
      .map((v) => ({ v, tag: `V${++vi}` }));
    const tag = `C${i + 1}`;
    return { cu, tag, vs, text: customerDigest(s, cu, tag, vs) };
  });
  const byC = new Map(units.map((u) => [u.tag, u]));
  const groups = batches(units, (u) => u.text.length + 1, 6000);
  const found = new Map<string, { customerId: string; name: string; reason: string; refs: Ref[] }>();
  for (let i = 0; i < groups.length; i++) {
    const label = groups.length > 1 ? `篩選客戶 ${i + 1}/${groups.length}` : '篩選客戶';
    c.onProgress(`共 ${usedPool.length} 家客戶,${label}中`);
    const r = await c.llm.screen(topic, groups[i].map((u) => u.text).join('\n'), c.onProgress, label);
    for (const m of r.matches || []) {
      const u = byC.get(String(m.customer).toUpperCase());
      if (!u || found.has(u.cu.id)) continue;
      const vmap = new Map(u.vs.map((x) => [x.tag, x.v]));
      const refs = (m.refs || [])
        .map((t) => vmap.get(String(t).toUpperCase()))
        .filter((v): v is Visit => !!v)
        .map((v) => refOf(s, v, { withSales: sc.isAdmin }));
      found.set(u.cu.id, { customerId: u.cu.id, name: shortCustomer(u.cu.name), reason: m.reason, refs });
    }
  }
  const items = [...found.values()];
  const blocks: Block[] = items.length ? [text(`找到 ${items.length} 家符合「${topic}」的客戶:`), { kind: 'customers', items }] : [text(`查了 ${usedPool.length} 家客戶,沒有找到符合「${topic}」的。`)];
  if (pool.length > LIMIT) blocks.push(text(`客戶很多,只查了前 ${LIMIT} 家;可以加上期間或業務縮小範圍。`, 'muted'));
  return reply(blocks);
}

// ---------------------------------------------------------------- 3 週報/月報

async function weekly(c: Ctx): Promise<Reply> {
  const { s, sc } = c;
  const per = c.period || (parsePeriod('本週') as Period);
  const salesFilter = sc.isAdmin ? c.salesIds : [sc.me.id];
  const visits = selectVisits(sc, { period: per, salesIds: salesFilter, customerIds: c.customerIds }).reverse();
  const who = sc.isAdmin ? (salesFilter.length ? salesFilter.map((id) => userById(s, id)?.name).join('、') : '全組') : '';
  const titleBase = per.label === '本週' || per.label === '上週' || per.label === '上上週' ? `${per.label}拜訪週報` : per.label.endsWith('月') ? `${per.label}拜訪月報` : `${per.label}拜訪總結`;
  const title = `${who ? `${who}・` : ''}${titleBase} ${periodShort(per)}`;
  if (!visits.length) return reply([text(`${who ? `${who}` : ''}${per.label}(${periodShort(per)})沒有拜訪紀錄,沒辦法整理${titleBase.slice(-2)}。`)]);

  const multiSales = new Set(visits.map((v) => v.salesId)).size > 1;
  const tags = visits.map((v, i) => ({ v, tag: `V${i + 1}` }));
  const byTag = new Map(tags.map((t) => [t.tag, t.v]));
  const digests = tags.map((t) => ({ ...t, text: visitDigest(s, t.v, t.tag, { max: 1400 }) }));
  const groups = batches(digests, (d) => d.text.length + 2, 7000);
  const acc: Record<'highlights' | 'concerns' | 'competitors' | 'followups', LlmLine[]> = { highlights: [], concerns: [], competitors: [], followups: [] };
  for (let i = 0; i < groups.length; i++) {
    const label = groups.length > 1 ? `整理週報 ${i + 1}/${groups.length}` : '整理週報';
    c.onProgress(`${visits.length} 筆拜訪,${label}中`);
    const r = await c.llm.weekly(`${per.label} ${per.from}~${per.to}`, groups[i].map((d) => d.text).join('\n\n'), c.onProgress, label);
    (Object.keys(acc) as (keyof typeof acc)[]).forEach((k) => acc[k].push(...(r[k] || [])));
  }
  const toRef = (v: Visit) => refOf(s, v, { withSales: sc.isAdmin && multiSales, withCustomer: true });
  const toLines = (xs: LlmLine[], cap = 8): Line[] => {
    const seen = new Set<string>();
    return xs
      .filter((x) => x.text && !seen.has(x.text) && seen.add(x.text))
      .slice(0, cap)
      .map((x) => ({
        text: x.text,
        refs: uniqRefs(
          (x.refs || [])
            .map((t) => byTag.get(String(t).toUpperCase()))
            .filter((v): v is Visit => !!v)
            .map(toRef),
        ),
      }));
  };

  // 程式整理的部分:拜訪了哪些客戶、下週行程、未完成待辦(不需要語言模型)
  const byCust = new Map<string, Visit[]>();
  visits.forEach((v) => byCust.set(v.customerId || '-', [...(byCust.get(v.customerId || '-') || []), v]));
  const visited: Line[] = [...byCust.entries()].map(([cid, vs]) => ({
    text: `${shortCustomer(customerById(s, cid)?.name)}(${vs.map((v) => mdOf(visitDate(v))).join('、')}${sc.isAdmin && multiSales ? `,${Array.from(new Set(vs.map((v) => userById(s, v.salesId)?.name))).join('、')}` : ''})`,
    refs: vs.map(toRef),
  }));
  const owners = sc.isAdmin ? salesFilter : [sc.me.id];
  const next: Line[] = [];
  const todayStr = new Date().toISOString().slice(0, 10);
  if (per.to >= todayStr) {
    const a = new Date(`${per.to}T00:00:00`);
    a.setDate(a.getDate() + 1);
    const b = new Date(a);
    b.setDate(b.getDate() + 6);
    const f = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    s.schedules
      .filter((x) => x.status !== 'cancelled' && x.date >= f(a) && x.date <= f(b) && (!owners.length || owners.includes(x.salesId)))
      .sort((p, q) => (p.date + p.time).localeCompare(q.date + q.time))
      .slice(0, 10)
      .forEach((x) =>
        next.push({
          text: `${mdOf(x.date)} ${x.time} ${shortCustomer(customerById(s, x.customerId)?.name)}${x.purpose ? `:${x.purpose}` : ''}${sc.isAdmin && owners.length !== 1 ? `(${userById(s, x.salesId)?.name || ''})` : ''}`,
          refs: [],
        }),
      );
  }
  const custIds = new Set(visits.map((v) => v.customerId));
  const todos: Line[] = s.todos
    .filter((t) => !t.done && (!owners.length || owners.includes(t.ownerId)) && t.customerId && custIds.has(t.customerId))
    .sort((p, q) => (p.due || '9').localeCompare(q.due || '9'))
    .slice(0, 8)
    .map((t) => ({ text: `${coreName(customerById(s, t.customerId)?.name || '')}:${t.content}${t.due ? `(${mdOf(t.due)} 前)` : ''}`, refs: [] }));

  const sections = [
    { title: `拜訪 ${byCust.size} 家・${visits.length} 次`, lines: visited },
    { title: '商機重點', lines: toLines(acc.highlights) },
    { title: '客戶顧慮與要求', lines: toLines(acc.concerns) },
    { title: '競品與市場', lines: toLines(acc.competitors) },
    { title: '接下來要跟進', lines: toLines(acc.followups) },
    { title: '未完成待辦', lines: todos },
    { title: '下週行程', lines: next },
  ].filter((x) => x.lines.length);
  const body = sections.map((sec) => [`【${sec.title}】`, ...sec.lines.map((l) => `・${l.text}${l.refs.length ? `(${l.refs.map((r) => r.label).join('、')})` : ''}`)].join('\n')).join('\n\n');
  const name = `${who ? `${who}_` : ''}${titleBase}_${per.from}_${per.to}.txt`.replace(/[\\/:*?"<>|\s]/g, '');
  return reply([{ kind: 'doc', title, sections, filename: name, text: `${title}\n\n${body}\n` }]);
}

// ---------------------------------------------------------------- 2 匯出指定內容(文字)

const CONTENT_LABEL: Record<ContentKey, string> = {
  supplement_text: '文字補充',
  supplement_voice: '口述補充',
  summary: '摘要',
  answers: '題庫回覆',
  todos: '待辦',
  transcript: '逐字稿',
  purpose: '拜訪目的與結果',
  needs: '採購需求',
  factory: '工廠現況',
  contacts: '接洽人資訊',
  competitors: '競品資訊',
  concerns: '客戶考量',
  next_steps: '後續行動',
  report: '拜訪報告',
};
const CAT_OF: Partial<Record<ContentKey, string>> = { purpose: 'c1', needs: 'c2', factory: 'c3', contacts: 'c4', competitors: 'c5', concerns: 'c6', next_steps: 'c7' };

function contentLines(s: AppState, v: Visit, k: ContentKey): string[] {
  const ai = v.ai;
  if (k === 'report') return reportToText(buildVisitReport(s, v)).split('\n');
  if (k === 'supplement_text') return (v.raw.supplements || []).filter((x) => x.kind === 'text' && x.text.trim()).map((x) => x.text.trim());
  if (k === 'supplement_voice') {
    const segs = (v.raw.segments || []).filter((g) => g.speaker === '業務補充' && g.source === 'dictation').map((g) => g.text);
    return segs.length ? segs : (v.raw.supplements || []).filter((x) => x.kind === 'dictation' && x.text.trim()).map((x) => x.text.trim());
  }
  if (k === 'transcript') return (v.raw.segments || []).map((g) => `${g.speaker ? `${g.speaker}:` : ''}${g.text}`);
  if (k === 'answers')
    return (ai?.answers || []).map((a) => `${questionById(s, a.questionId)?.code || ''} ${questionById(s, a.questionId)?.text || '題目'}:${a.answer || answerStatusLabel(a.status)}`);
  if (k === 'todos') return (ai?.todos || []).filter((t) => t.keep && t.content.trim()).map((t) => `${t.content}${t.due ? `(${t.due})` : ''}`);
  const cats = categoriesOf(v);
  if (k === 'summary') return Object.entries(cats).flatMap(([ck, items]) => (items || []).map((it) => `【${CAT[ck]}】${it.text}`));
  const ck = CAT_OF[k];
  return ck ? ((cats as Record<string, { text: string }[] | undefined>)[ck] || []).map((it) => it.text) : [];
}

async function exportText(c: Ctx): Promise<Reply> {
  const { s, sc } = c;
  const contents: ContentKey[] = c.intent.contents.length ? c.intent.contents : ['report'];
  const all = selectVisits(sc, { customerIds: c.customerIds, salesIds: c.salesIds, period: c.period }).reverse();
  if (!all.length) return reply([text(`${scopeLabel(c) || '目前'}沒有拜訪紀錄可以匯出。`)]);
  const LIMIT = 80;
  const visits = all.slice(-LIMIT);
  const multiSales = sc.isAdmin && new Set(visits.map((v) => v.salesId)).size > 1;
  const sections = visits
    .map((v) => {
      const lines: string[] = [];
      for (const k of contents) {
        const xs = contentLines(s, v, k).filter((x) => x.trim());
        if (!xs.length) continue;
        if (contents.length > 1 && k !== 'report') lines.push(`〔${CONTENT_LABEL[k]}〕`);
        lines.push(...xs);
      }
      return { v, lines };
    })
    .filter((x) => x.lines.length);
  const what = contents.length === 2 && contents.includes('supplement_text') && contents.includes('supplement_voice') ? '補充紀錄' : contents.map((k) => CONTENT_LABEL[k]).join('、');
  if (!sections.length) return reply([text(`找到 ${visits.length} 筆拜訪,但都沒有${what}。`)]);
  const custLabel = c.customerIds.length ? c.customerIds.map((id) => shortCustomer(customerById(s, id)?.name)).join('、') : '';
  const title = [custLabel, c.period ? periodShort(c.period) : '', what].filter(Boolean).join(' ');
  const docSections = sections.map(({ v, lines }) => ({
    title: `${visitDate(v).replace(/-/g, '/')} ${shortCustomer(customerById(s, v.customerId)?.name)}${multiSales ? `・${userById(s, v.salesId)?.name || ''}` : ''}${v.status === 'confirmed' ? '' : '(未確認)'}`,
    lines: lines.map((t) => ({ text: t, refs: [] as Ref[] })),
  }));
  const body = docSections.map((sec) => [`■ ${sec.title}`, ...sec.lines.map((l) => (l.text.startsWith('〔') ? l.text : `  ${l.text}`))].join('\n')).join('\n\n');
  const stamp = new Date();
  const mmdd = `${String(stamp.getMonth() + 1).padStart(2, '0')}${String(stamp.getDate()).padStart(2, '0')}`;
  const filename = `${custLabel || '拜訪紀錄'}_${what}_${mmdd}.txt`.replace(/[\\/:*?"<>|\s、]/g, '');
  const blocks: Block[] = [{ kind: 'doc', title, sections: docSections, filename, text: `${title}\n共 ${sections.length} 筆拜訪\n\n${body}\n` }];
  if (all.length > LIMIT) blocks.push(text(`紀錄很多,只匯出最近 ${LIMIT} 筆;可以加上客戶或期間縮小範圍。`, 'muted'));
  return reply([text(`找到 ${sections.length} 筆拜訪有${what},整理好了:`), ...blocks]);
}

// ---------------------------------------------------------------- 2 打包檔案(錄音、照片、附件)

const FILE_LABEL: Record<FileKey, string> = { audio: '錄音', photo: '照片', file: '附件', report: '報告' };

async function exportFiles(c: Ctx): Promise<Reply> {
  const { s, sc } = c;
  if (!syncActive()) return reply([text('錄音、照片這些檔案存在中央資料伺服器上,這台裝置要連上中央資料伺服器才能打包。可以先把文字內容匯出(例如「匯出○○公司的拜訪報告」)。')]);
  const files: FileKey[] = c.intent.files.length ? c.intent.files : ['audio', 'photo', 'file', 'report'];
  if (!c.customerIds.length && !c.period && !c.salesIds.length) {
    return reply([text('要打包哪一家客戶、或哪段期間的檔案?例如「○○公司所有的錄音」「11 月的照片」。')]);
  }
  const visits = selectVisits(sc, { customerIds: c.customerIds, salesIds: c.salesIds, period: c.period, statuses: ['confirmed', 'pending_confirm', 'processing', 'failed'] });
  if (!visits.length) return reply([text(`${scopeLabel(c)}沒有拜訪紀錄。`)]);
  const q =
    visits.length <= 150 ? { visits: visits.map((v) => v.id) } : { customers: c.customerIds, from: c.period?.from, to: c.period?.to, owner: c.salesIds.length === 1 ? c.salesIds[0] : undefined };
  c.onProgress('計算檔案數量中');
  const pv = await exportPreview({ ...q, kinds: files });
  const custLabel = c.customerIds.length ? c.customerIds.map((id) => shortCustomer(customerById(s, id)?.name)).join('、') : c.salesIds.map((id) => userById(s, id)?.name).join('、');
  const what = files.length === 4 ? '全部檔案' : files.map((k) => `${FILE_LABEL[k]}${k === 'audio' ? '檔' : ''}`).join('、');
  const keep = pv.keep_days || 30;
  const expiredWarn = pv.expired.length
    ? `${pv.expired
        .slice(0, 3)
        .map((x) => mdOf(x.date))
        .join('、')}${pv.expired.length > 3 ? ` 等 ${pv.expired.length} 筆` : ''}拜訪的錄音已超過 ${keep} 天,無法匯出`
    : undefined;
  const nFiles = pv.audio + pv.photo + pv.file;
  if (!nFiles && !files.includes('report')) {
    return reply([text(`找到 ${pv.visits} 筆拜訪,但沒有可以匯出的${what}。${expiredWarn ? `(${expiredWarn})` : ''}`)]);
  }
  const d = new Date();
  const mmdd = `${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const base = `${custLabel || (c.period ? periodShort(c.period).replace(/\//g, '') : '拜訪')}_${what}_${mmdd}`.replace(/[\\/:*?"<>|\s、]/g, '');
  const parts = [
    `${pv.visits} 筆拜訪`,
    pv.audio && `${pv.audio} 個錄音`,
    pv.photo && `${pv.photo} 張照片`,
    pv.file && `${pv.file} 個附件`,
    pv.report && '含報告摘要',
    pv.bytes && `約 ${fmtBytes(pv.bytes)}`,
  ].filter(Boolean);
  const url = exportZipUrl({ ...q, kinds: files, name: base });
  const found = [pv.audio && `${pv.audio} 個錄音檔`, pv.photo && `${pv.photo} 張照片`, pv.file && `${pv.file} 個附件`].filter(Boolean).join('、');
  return reply([text(`找到 ${pv.visits} 筆拜訪${found ? `、${found}` : ''},已準備好壓縮檔:`), { kind: 'file', filename: `${base}.zip`, summary: parts.join('・'), warn: expiredWarn, url }]);
}

// ---------------------------------------------------------------- 5 一句話更正

const NUM = /(\d[\d,]*(?:\.\d+)?)(\s*)(萬元|萬|億元|億|千元|千|元|台|部|噸|[Tt](?![a-zA-Z])|人|位|個月|個|組|套|片|顆|%|%|天|週|月)?/g;
const MONEY_UNITS = /^(萬元|萬|億元|億|千元|千|元)$/;
const GENERIC_MONEY = /^(金額|價錢|錢|費用|數字)$/;
const MONEY_FIELD = /預算|報價|價格|售價|單價|價錢|金額|費用/;
const FIELD_ALIAS: Record<string, string[]> = {
  預算: ['預算'],
  報價: ['報價', '價格', '售價', '單價'],
  價格: ['價格', '報價', '售價', '單價', '價錢'],
  台數: ['台數', '台'],
  數量: ['數量', '台', '組', '套'],
  噸數: ['噸數', '噸'],
  交期: ['交期', '交貨', '到機', '出貨'],
};

interface TextRef {
  visit: Visit;
  path: string;
  label: string;
  text: string;
}

/** 一筆拜訪裡可以更正的文字(AI 整理的結果;逐字稿不改) */
function editableTexts(s: AppState, v: Visit): TextRef[] {
  const out: TextRef[] = [];
  const ai = v.ai;
  if (!ai) return out;
  const push = (path: string, label: string, t?: string) => t && t.trim() && out.push({ visit: v, path, label, text: t });
  if (v.purpose) push('purpose', '拜訪目的', v.purpose);
  else push('ai.purpose', '拜訪目的', ai.purpose);
  if (ai.categories) {
    for (const cat of CATEGORIES) for (const it of ai.categories[cat.key] || []) push(`cat.${cat.key}.${it.id}`, `摘要・${cat.title}`, it.text);
  } else {
    const names: Record<string, string> = { keyPoints: '重點', needs: '需求', competitors: '競品', objections: '疑慮', nextSteps: '下一步' };
    Object.entries(ai.summary || {}).forEach(([k, f]) => push(`sum.${k}`, `摘要・${names[k] || k}`, f?.text));
  }
  for (const a of ai.answers || []) {
    const q = questionById(s, a.questionId)?.text || '題目';
    push(`ans.${a.questionId}`, `題庫回覆・${q.length > 12 ? `${q.slice(0, 11)}…` : q}`, a.answer);
  }
  for (const t of ai.todos || []) if (t.keep) push(`todo.${t.id}`, '待辦', t.content);
  for (const i of ai.insights || []) push(`ins.${i.id}`, '其他資訊', i.text);
  for (const f of ai.facts || []) push(`fact.${f.id}`, '重點數字', f.text);
  if (v.status !== 'confirmed') for (const p of ai.profileUpdates || []) push(`pu.${p.id}`, '客戶資料更新建議', p.value);
  return out;
}

interface Tok {
  start: number;
  end: number;
  num: string;
  space: string;
  unit: string;
}

function tokens(t: string): Tok[] {
  const out: Tok[] = [];
  NUM.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = NUM.exec(t))) {
    if (m.index > 0 && /[\d.]/.test(t[m.index - 1])) continue;
    out.push({ start: m.index, end: m.index + m[0].length, num: m[1], space: m[2] || '', unit: m[3] || '' });
  }
  return out;
}

const numEq = (a: string, b: string) => Number(a.replace(/,/g, '')) === Number(b.replace(/,/g, ''));
const unitEq = (a: string, b: string) => a.replace(/元$/, '') === b.replace(/元$/, '');

/** 依原句的寫法套上新的值:「50 萬」改「500 萬」;使用者只說「500」就沿用原本的單位 */
function formatNew(tok: Tok, nv: string): string {
  const m = /^\s*(\d[\d,]*(?:\.\d+)?)\s*(.*?)\s*$/.exec(nv);
  if (!m) return nv.trim();
  const unit = m[2] || tok.unit;
  return `${m[1]}${unit ? tok.space : ''}${unit}`;
}

interface Hit {
  ref: TextRef;
  tok?: Tok;
  oldText: string;
  after: string;
  highlight: string;
}

function findHits(cands: TextRef[], field: string, oldV: string, newV: string): Hit[] {
  const hits: Hit[] = [];
  const oldTok = tokens(oldV)[0];
  if (oldV) {
    for (const r of cands) {
      if (oldTok) {
        const ts = tokens(r.text).filter((t) => numEq(t.num, oldTok.num) && (!oldTok.unit || !t.unit || unitEq(t.unit, oldTok.unit)));
        if (!ts.length) continue;
        const tk = ts[0];
        const nv = formatNew(tk, newV);
        hits.push({ ref: r, tok: tk, oldText: r.text.slice(tk.start, tk.end).trim(), after: r.text.slice(0, tk.start) + nv + r.text.slice(tk.end), highlight: nv });
      } else if (r.text.includes(oldV)) {
        hits.push({ ref: r, oldText: oldV, after: r.text.split(oldV).join(newV.trim()), highlight: newV.trim() });
      }
    }
    return hits;
  }
  if (!/\d/.test(newV)) return hits; // 不是數字的更正(例如人名)要說原本的值
  const generic = GENERIC_MONEY.test(field);
  const keys = FIELD_ALIAS[field] || [field];
  // 只換單位相符的數字:「預算 8 台約 300 萬」改成 320 萬時,要換的是「300 萬」不是「8 台」
  const newUnit = tokens(newV)[0]?.unit || '';
  const moneyField = MONEY_FIELD.test(field);
  const fits = (t: Tok) =>
    newUnit ? (MONEY_UNITS.test(newUnit) ? MONEY_UNITS.test(t.unit) : unitEq(t.unit, newUnit) || (newUnit === '噸' && /^[Tt]$/.test(t.unit))) : !moneyField || !t.unit || MONEY_UNITS.test(t.unit);
  for (const r of cands) {
    const ts = tokens(r.text);
    if (!ts.length) continue;
    let tk: Tok | undefined;
    if (generic) tk = ts.find((t) => MONEY_UNITS.test(t.unit));
    else {
      const unitField = keys.filter((k) => k.length === 1); // 台、噸:看單位
      const words = keys.filter((k) => k.length > 1);
      const pool = ts.filter(fits);
      for (const w of words) {
        const at = r.text.indexOf(w);
        if (at < 0) continue;
        const after = pool.find((t) => t.start >= at + w.length && t.start - (at + w.length) <= 16);
        const before = [...pool].reverse().find((t) => t.end <= at && at - t.end <= 10);
        tk = after || before;
        if (tk) break;
      }
      if (!tk && unitField.length) tk = ts.find((t) => unitField.some((u) => t.unit === u || (u === '噸' && /^[Tt]$/.test(t.unit))));
    }
    if (!tk) continue;
    const nv = formatNew(tk, newV);
    if (r.text.slice(tk.start, tk.end).trim() === nv) continue; // 已經是新的值
    hits.push({ ref: r, tok: tk, oldText: r.text.slice(tk.start, tk.end).trim(), after: r.text.slice(0, tk.start) + nv + r.text.slice(tk.end), highlight: nv });
  }
  return hits;
}

async function correct(c: Ctx): Promise<Reply> {
  const { s, sc, intent } = c;
  const field = intent.field.trim();
  const oldV = intent.old_value.trim();
  const newV = intent.new_value.trim();
  if (!newV) return reply([text('要改成什麼?例如「把○○公司 12/1 的預算改成 500 萬」。')]);
  if (!field && !oldV) return reply([text(`要把哪一項改成「${newV}」?例如「預算改成 ${newV}」,或說原本的值「把 50 萬改成 ${newV}」。`)]);
  if (!c.customerIds.length) return reply([text('要改哪一家客戶的拜訪紀錄?例如「把○○公司 12/1 的預算改成 500 萬」。')]);
  const visits = selectVisits(sc, { customerIds: c.customerIds, salesIds: c.salesIds, period: c.period }).filter((v) => v.ai);
  const where = scopeLabel(c);
  if (!visits.length) return reply([text(`${where}沒有已整理好的拜訪紀錄可以修改。`)]);
  if (!oldV && !/\d/.test(newV)) return reply([text(`原本寫的是什麼?例如「把張經理改成${newV}」,我才找得到要改哪裡。`)]);
  const cands = visits.flatMap((v) => editableTexts(s, v));

  // 只說「金額」又有好幾種金額時,先問要改哪一個
  if (!oldV && GENERIC_MONEY.test(field)) {
    const seen = new Map<string, string>();
    for (const r of cands) {
      for (const t of tokens(r.text).filter((x) => MONEY_UNITS.test(x.unit))) {
        const k = r.text.slice(t.start, t.end).trim();
        if (!seen.has(k))
          seen.set(
            k,
            r.text
              .slice(Math.max(0, t.start - 6), t.start)
              .replace(/[,,;:]/g, '')
              .trim(),
          );
      }
    }
    if (seen.size > 1) {
      return reply(
        [
          text(`${where}的紀錄裡有 ${seen.size} 個金額,要改哪一個?`),
          { kind: 'choices', options: [...seen.entries()].slice(0, 6).map(([k, ctx]) => ({ label: `${k}${ctx ? `(${ctx})` : ''}`, patch: { old_value: k, customerIds: c.customerIds } })) },
        ],
        { intent, message: c.message, customerIds: c.customerIds },
      );
    }
  }

  const hits = findHits(cands, field, oldV, newV);
  if (!hits.length) {
    return reply([text(`${where}的拜訪紀錄裡找不到${oldV ? `「${oldV}」` : `「${field}」的數字`}。可以說原本的值,例如「把 50 萬改成 ${newV}」。`)]);
  }
  const byVisit = new Map<string, Hit[]>();
  hits.forEach((h) => byVisit.set(h.ref.visit.id, [...(byVisit.get(h.ref.visit.id) || []), h]));
  const ordered = [...byVisit.entries()].sort((a, b) => (b[1][0].ref.visit.visitAt || '').localeCompare(a[1][0].ref.visit.visitAt || ''));
  const onlyLatest = ordered.length > 1 && !c.period && !oldV;
  const groups: ConfirmGroup[] = ordered.map(([vid, hs], gi) => {
    const v = hs[0].ref.visit;
    return {
      visitId: vid,
      label: `${mdOf(visitDate(v))} ${shortCustomer(customerById(s, v.customerId)?.name)}${sc.isAdmin ? `・${userById(s, v.salesId)?.name || ''}` : ''}(${v.status === 'confirmed' ? '已入庫' : '未確認'})`,
      items: hs.map((h): ConfirmItem => ({
        id: uid('ci'),
        visitId: vid,
        path: h.ref.path,
        label: h.ref.label,
        before: h.ref.text,
        after: h.after,
        highlight: h.highlight,
        checked: !onlyLatest || gi === 0,
        oldValue: h.oldText,
      })),
    };
  });
  const n = hits.length;
  const what = field || oldV;
  const lead =
    ordered.length === 1
      ? `${groups[0].label.replace(/\([^)]*\)$/, '')}那筆拜訪,「${what}」出現在 ${n} 個地方:`
      : onlyLatest
        ? `${where}有 ${ordered.length} 次拜訪提到「${what}」,先幫你勾了最近一次;其他次也要改的話請勾選:`
        : `${where}有 ${ordered.length} 次拜訪提到「${what}」,共 ${n} 個地方:`;
  return reply([
    text(lead),
    {
      kind: 'confirm',
      id: uid('cf'),
      title: '確認修改',
      note: `逐字稿保留原話,不會修改${groups.some((g) => g.label.includes('已入庫')) ? ';已入庫的紀錄會標示「業務更正」' : ''}`,
      groups,
      status: 'pending',
    },
  ]);
}
