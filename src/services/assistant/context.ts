import type { AppState, CategoryKey, Customer, User, Visit } from '../../types';
import { CATEGORIES } from '../../store/options';
import { categoriesOf, currentUser, customerById, purposeOf, questionById, userById, salesCanSee } from '../../store/selectors';
import { INSIGHT_LABEL } from '../report';
import { truncate } from '../../lib/util';
import type { Period } from './dates';
import type { Ref } from './types';

/** 這個人看得到的資料範圍:業務只看自己的客戶與拜訪,主管看全部(跟 App 其他地方一樣) */
export interface Scope {
  me: User;
  isAdmin: boolean;
  customers: Customer[];
  visits: Visit[];
}

export function scopeOf(s: AppState): Scope | null {
  const me = currentUser(s);
  if (!me) return null;
  const isAdmin = me.role === 'admin';
  return {
    me,
    isAdmin,
    customers: isAdmin ? s.customers : s.customers.filter((c) => salesCanSee(s, c.id, me.id)),
    visits: isAdmin ? s.visits : s.visits.filter((v) => v.salesId === me.id),
  };
}

// ---------------------------------------------------------------- 找客戶

const SUFFIX = /(股份)?有限公司$|公司$|企業社$|工作室$/;
const TRADE = /(塑膠|塑料|工業|精密|科技|實業|電子|企業|機械|機電|模具|製造|國際|興業|化工|材料|光電)+$/;
export const normName = (x: string) => (x || '').replace(/\s+/g, '').replace(/[()()]/g, '').replace(SUFFIX, '').toLowerCase();
/** 「宏昇塑膠有限公司」的核心名稱「宏昇」(使用者常只講這兩個字) */
export const coreName = (x: string) => {
  const n = normName(x);
  const c = n.replace(TRADE, '');
  return c.length >= 2 ? c : n;
};
export const shortCustomer = (name?: string) => (name || '未指定客戶').replace(/(股份)?有限公司$/, '');

export interface CustomerMatch {
  ids: string[];
  /** 名稱對到好幾家,要請使用者選 */
  ambiguous?: { name: string; candidates: Customer[] };
  missing: string[];
}

/** 把使用者講的客戶名稱(可以是簡稱)對應到客戶;對到好幾家時回報讓使用者選 */
export function matchCustomers(names: string[], pool: Customer[]): CustomerMatch {
  const out: CustomerMatch = { ids: [], missing: [] };
  for (const raw of names) {
    const q = normName(raw);
    if (!q) continue;
    const exact = pool.filter((c) => normName(c.name) === q || c.code?.toLowerCase() === q || c.taxId === q);
    if (exact.length === 1) {
      out.ids.push(exact[0].id);
      continue;
    }
    const qc = coreName(raw);
    const hits = pool.filter((c) => {
      const n = normName(c.name);
      return n.includes(q) || q.includes(n) || (qc.length >= 2 && (coreName(c.name) === qc || n.startsWith(qc)));
    });
    if (hits.length === 1) out.ids.push(hits[0].id);
    else if (hits.length > 1) {
      if (!out.ambiguous) out.ambiguous = { name: raw, candidates: hits.slice(0, 6) };
    } else out.missing.push(raw);
  }
  out.ids = Array.from(new Set(out.ids));
  return out;
}

/** 句子裡直接出現的客戶名稱(語言模型漏抓時用程式補) */
export function customersInText(text: string, pool: Customer[]): string[] {
  const t = normName(text);
  // 先找完整名稱(宏昇塑膠),再找簡稱(宏昇);簡稱只是某個完整名稱的一部分時不算(不會因為還有「宏昇精密」而反問)
  const full = Array.from(new Set(pool.map((c) => normName(c.name)).filter((n) => n.length >= 2 && t.includes(n))));
  const cores = pool
    .map((c) => coreName(c.name))
    .filter((k) => k.length >= 2 && t.includes(k) && !full.some((f) => f.includes(k)));
  return Array.from(new Set([...full, ...cores]));
}

export function matchSales(names: string[], users: User[]): { ids: string[]; missing: string[] } {
  const sales = users.filter((u) => u.role === 'sales');
  const ids: string[] = [];
  const missing: string[] = [];
  for (const raw of names) {
    const q = raw.replace(/\s+/g, '');
    if (!q) continue;
    const hit = sales.find((u) => u.name === q) || sales.find((u) => u.name.includes(q) || q.includes(u.name) || u.account === q);
    if (hit) ids.push(hit.id);
    else missing.push(raw);
  }
  return { ids: Array.from(new Set(ids)), missing };
}

export function salesInText(text: string, users: User[]): string[] {
  return users.filter((u) => u.role === 'sales' && u.name && text.includes(u.name)).map((u) => u.name);
}

// ---------------------------------------------------------------- 挑拜訪紀錄

export const visitDate = (v: Visit) => (v.visitAt || v.createdAt || '').slice(0, 10);
export const mdOf = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

export function selectVisits(
  sc: Scope,
  f: { customerIds?: string[]; salesIds?: string[]; period?: Period | null; statuses?: Visit['status'][] },
): Visit[] {
  const st = f.statuses || ['confirmed', 'pending_confirm'];
  return sc.visits
    .filter((v) => st.includes(v.status))
    .filter((v) => !f.customerIds?.length || (v.customerId && f.customerIds.includes(v.customerId)))
    .filter((v) => !f.salesIds?.length || f.salesIds.includes(v.salesId))
    .filter((v) => !f.period || (visitDate(v) >= f.period.from && visitDate(v) <= f.period.to))
    .sort((a, b) => (b.visitAt || '').localeCompare(a.visitAt || ''));
}

/** 出處標籤:業務端「12/1 拜訪」;主管端或多家客戶時「王大明・宏昇・12/1」 */
export function refOf(s: AppState, v: Visit, opts: { withSales?: boolean; withCustomer?: boolean }): Ref {
  const parts: string[] = [];
  if (opts.withSales) parts.push(userById(s, v.salesId)?.name || '未指派');
  if (opts.withCustomer) parts.push(coreName(customerById(s, v.customerId)?.name || '未指定'));
  const d = mdOf(visitDate(v));
  return { visitId: v.id, label: parts.length ? `${parts.join('・')}・${d}` : `${d} 拜訪` };
}

// ---------------------------------------------------------------- 給語言模型看的摘要

const CAT_TITLE = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.title])) as Record<CategoryKey, string>;
const join = (xs: (string | undefined)[]) => xs.map((x) => (x || '').trim()).filter(Boolean).join(';');

/** 一筆拜訪濃縮成幾行(七大分類、題庫回覆、其他資訊、待辦、業務補充;逐字稿只有要求時才附) */
export function visitDigest(s: AppState, v: Visit, tag: string, opts: { transcript?: number; max?: number } = {}): string {
  const c = customerById(s, v.customerId);
  const u = userById(s, v.salesId);
  const L: string[] = [];
  L.push(`[${tag}] ${visitDate(v)} ${shortCustomer(c?.name)}|業務:${u?.name || '—'}${v.status === 'confirmed' ? '' : '|(未確認的草稿)'}`);
  const purpose = purposeOf(v, s);
  if (purpose) L.push(`拜訪目的:${purpose}`);
  const cats = categoriesOf(v);
  (Object.keys(CAT_TITLE) as CategoryKey[]).forEach((k) => {
    const items = cats[k] || [];
    if (items.length) L.push(`${CAT_TITLE[k]}:${join(items.map((it) => `${it.aspect ? `${it.aspect}:` : ''}${it.text}${it.infoTime ? `(${it.infoTime})` : ''}${it.status === 'possible' ? '(可能)' : it.status === 'pending' ? '(待確認)' : ''}`))}`);
  });
  const ans = (v.ai?.answers || []).filter((a) => a.answer && (a.status === 'answered' || a.status === 'partial'));
  if (ans.length) L.push(`題庫回覆:${join(ans.map((a) => `${truncate(questionById(s, a.questionId)?.text || '題目', 24)}→${a.answer}`))}`);
  const ins = v.ai?.insights || [];
  if (ins.length) L.push(join(ins.map((i) => `${INSIGHT_LABEL[i.kind]}:${i.text}`)));
  const todos = (v.ai?.todos || []).filter((t) => t.keep && t.content.trim());
  if (todos.length) L.push(`待辦:${join(todos.map((t) => `${t.content}${t.due ? `(${t.due})` : ''}`))}`);
  const sups = (v.raw.supplements || []).map((x) => x.text).filter(Boolean);
  if (sups.length) L.push(`業務補充:${join(sups)}`);
  if (v.ai?.generalNotes?.length) L.push(`一般拜訪說明:${join(v.ai.generalNotes)}`);
  if (v.review?.comment) L.push(`主管審閱意見:${v.review.comment}`);
  let out = L.join('\n');
  if (opts.max && out.length > opts.max) out = truncate(out, opts.max);
  if (opts.transcript) {
    const segs = (v.raw.segments || []).map((g) => `${g.speaker ? `${g.speaker}:` : ''}${g.text}`).join('\n');
    if (segs) out += `\n逐字稿:\n${truncate(segs, opts.transcript)}`;
  }
  return out;
}

/** 一家客戶濃縮成幾行(找客戶用:基本資料+最近幾次拜訪重點) */
export function customerDigest(s: AppState, c: Customer, tag: string, visits: { v: Visit; tag: string }[]): string {
  const addr = [c.addr?.city, c.addr?.district].filter(Boolean).join('') || (c.address || '').slice(0, 8);
  const machines = (c.machines || []).map((m) => `${m.brand || ''}${m.tonnage ? ` ${m.tonnage}T` : ''}${m.qty ? `×${m.qty}台` : ''}`.trim()).filter(Boolean);
  const head = [
    `[${tag}] ${shortCustomer(c.name)}`,
    addr,
    c.category && `客戶狀態:${c.category}`,
    c.customerTypes?.length && `類型:${c.customerTypes.join('、')}`,
    (c.industries?.length || c.industry) && `產業:${(c.industries || [c.industry]).join('、')}`,
    c.products?.length && `射出產品:${c.products.join('、')}`,
    c.markets?.length && `應用市場:${c.markets.join('、')}`,
    machines.length && `射出機:${machines.join('、')}`,
    c.automation?.level && `自動化:${c.automation.level}`,
    c.evaluatingSeries && `評估系列:${c.evaluatingSeries}`,
    c.employeeScale && `員工:${c.employeeScale}`,
  ].filter(Boolean);
  const L = [head.join('|')];
  for (const { v, tag: vt } of visits) {
    const d = visitDigest(s, v, vt, { max: 420 }).split('\n').slice(1).join(';');
    if (d) L.push(`  ${vt} ${mdOf(visitDate(v))}:${d}`);
  }
  return L.join('\n');
}

/** 依字數分批(本機 7B 模型一次看不了太多) */
export function batches<T>(items: T[], size: (x: T) => number, limit: number): T[][] {
  const out: T[][] = [];
  let cur: T[] = [];
  let n = 0;
  for (const it of items) {
    const k = size(it);
    if (cur.length && n + k > limit) {
      out.push(cur);
      cur = [];
      n = 0;
    }
    cur.push(it);
    n += k;
  }
  if (cur.length) out.push(cur);
  return out;
}
