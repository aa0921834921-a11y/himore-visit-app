import { serverLogout } from '../services/sync';
import type {
  AppState,
  AuditType,
  Contact,
  Customer,
  InputSource,
  AutomationLevel,
  OutboxItem,
  ProfileUpdate,
  Question,
  QuestionSet,
  RawContent,
  Schedule,
  Settings,
  Todo,
  User,
  Visit,
} from '../types';
import { pad, uid, ymd } from '../lib/util';
import { getState, setState } from './store';
import { customerVisitType, scheduleById } from './selectors';
import { buildVisitReport } from '../services/report';

const nowIso = () => new Date().toISOString();

export function audit(type: AuditType, detail: string, extra: { visitId?: string; customerId?: string } = {}) {
  const s = getState();
  setState((st) => ({
    ...st,
    audit: [{ id: uid('a'), at: nowIso(), userId: s.sessionUserId || 'system', type, detail, ...extra }, ...st.audit].slice(0, 2000),
  }));
}

// ---------- 登入 ----------
export function login(account: string, password: string): { ok: true; user: User } | { ok: false } {
  const u = getState().users.find((x) => x.account.toLowerCase() === account.trim().toLowerCase() && x.password === password && x.active);
  if (!u) return { ok: false };
  setState((s) => ({ ...s, sessionUserId: u.id }));
  audit('login', `${u.name} 登入`);
  return { ok: true, user: u };
}

export function logout() {
  serverLogout(); // 有中央資料伺服器時:先把沒上傳的資料傳完,再清除登入憑證
  setState((s) => ({ ...s, sessionUserId: undefined }));
}

export function setOnboarded() {
  setState((s) => ({
    ...s,
    onboarded: true,
    onboardedUsers: s.sessionUserId ? Array.from(new Set([...(s.onboardedUsers || []), s.sessionUserId])) : s.onboardedUsers,
  }));
}

// ---------- 拜訪紀錄 ----------
function nextVisitCode(s: AppState, at: Date): string {
  const prefix = `V${String(at.getFullYear()).slice(2)}${pad(at.getMonth() + 1)}${pad(at.getDate())}-`;
  const seq = s.visits.filter((v) => v.code.startsWith(prefix)).length + 1;
  return `${prefix}${pad(seq, 3)}`;
}

export function createDraftVisit(opts: { scheduleId?: string; customerId?: string; questionSetId?: string; source: InputSource; visitAt?: string }): Visit {
  const s = getState();
  const sch = scheduleById(s, opts.scheduleId);
  const at = opts.visitAt ? new Date(opts.visitAt) : new Date();
  const customerId = sch?.customerId || opts.customerId;
  const v: Visit = {
    id: uid('v'),
    code: nextVisitCode(s, at),
    scheduleId: sch?.id,
    customerId,
    salesId: s.sessionUserId || '',
    visitAt: at.toISOString(),
    visitType: sch?.visitType || customerVisitType(s, customerId),
    questionSetId: sch?.questionSetId || opts.questionSetId,
    purpose: sch?.purpose,
    source: opts.source,
    status: 'draft',
    upload: 'pending',
    stage: 0,
    raw: {},
    editCount: 0,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  setState((st) => ({
    ...st,
    visits: [v, ...st.visits],
    schedules: sch ? st.schedules.map((x) => (x.id === sch.id ? { ...x, visitId: v.id } : x)) : st.schedules,
  }));
  return v;
}

export function patchVisit(id: string, patch: Partial<Visit> | ((v: Visit) => Visit)) {
  setState((s) => ({
    ...s,
    visits: s.visits.map((v) => (v.id === id ? { ...(typeof patch === 'function' ? patch(v) : { ...v, ...patch }), updatedAt: nowIso() } : v)),
  }));
}

export function patchRaw(id: string, raw: Partial<RawContent>) {
  patchVisit(id, (v) => ({ ...v, raw: { ...v.raw, ...raw } }));
}

export function discardDraft(id: string) {
  setState((s) => ({
    ...s,
    visits: s.visits.filter((v) => v.id !== id),
    schedules: s.schedules.map((x) => (x.visitId === id ? { ...x, visitId: undefined } : x)),
  }));
}

export function recordConsent(visitId: string, external = false) {
  const s = getState();
  const text = external ? `【外部錄音匯入】業務確認錄音前已依下列聲明取得客戶同意。\n${s.settings.consentText}` : s.settings.consentText;
  patchRaw(visitId, {
    consent: { at: nowIso(), byUserId: s.sessionUserId || '', version: s.settings.consentVersion, text },
  });
  audit('consent', `${external ? '匯入錄音,確認已取得同意' : '取得錄音同意'}(${s.settings.consentVersion})`, { visitId });
}

/** 收集完成:轉為處理中,交給處理流程 */
export function markSubmitted(visitId: string) {
  patchVisit(visitId, { status: 'processing', stage: 1, upload: 'pending', error: undefined });
}

/** 確認並入庫:確認後才寫入客戶檔案(偏好與避免事項、待辦) */
export function confirmVisit(visitId: string) {
  const s = getState();
  const v = s.visits.find((x) => x.id === visitId);
  if (!v || !v.ai) return;
  const at = nowIso();
  // 偏好與避免事項:沒有按「略過」的都寫入客戶檔案(之前只寫「已採用」的,沒逐張確認就會漏掉)
  const prefs = v.ai.prefs.filter((p) => p.decision !== 'skipped' && v.customerId);
  const todos = v.ai.todos.filter((t) => t.keep && t.content.trim());
  const updates = (v.ai.profileUpdates || []).filter(isAcceptedUpdate);
  setState((st) => ({
    ...st,
    customers: v.customerId && updates.length ? st.customers.map((c) => (c.id === v.customerId ? applyProfileUpdates(c, updates, v, st.sessionUserId || '', at) : c)) : st.customers,
    visits: st.visits.map((x) => (x.id === visitId ? { ...x, status: 'confirmed', confirmedAt: at, confirmedBy: st.sessionUserId, updatedAt: at, ai: x.ai ? { ...x.ai, prefs: x.ai.prefs.map((p) => (p.decision === 'pending' ? { ...p, decision: 'accepted' } : p)) } : x.ai } : x)),
    preferences: [
      ...prefs.map((p) => ({
        id: uid('pref'),
        customerId: v.customerId as string,
        type: p.type,
        content: p.content,
        target: p.target,
        targetName: p.targetName,
        sensitivity: p.sensitivity,
        sourceVisitId: v.id,
        sourceText: p.sourceText,
        createdAt: at,
      })),
      ...st.preferences,
    ],
    todos: [
      ...todos.map(
        (t): Todo => ({ id: uid('todo'), customerId: v.customerId, visitId: v.id, content: t.content, ownerId: t.ownerId, due: t.due, done: false, createdAt: at }),
      ),
      ...st.todos,
    ],
  }));
  audit('confirm', `確認入庫 ${v.code}${updates.length ? `,更新客戶資料 ${updates.length} 筆` : ''}`, { visitId, customerId: v.customerId });
  if (getState().settings.integration?.trigger === 'on_confirm') enqueueOutbox(visitId, 'visit.confirmed');
}

/** 客戶資料更新建議:業務採用的才寫入;未處理時「明確表示」預設採用,「可能/待確認」預設不採用 */
export function isAcceptedUpdate(u: ProfileUpdate): boolean {
  return u.decision === 'accepted' || (u.decision === 'pending' && u.status === 'explicit');
}

/** 把採用的更新寫進客戶檔案,並記錄來源(哪次拜訪、何時、誰確認、原句) */
export function applyProfileUpdates(c: Customer, updates: ProfileUpdate[], v: Visit, by: string, at: string): Customer {
  const x: Customer = { ...c, contacts: [...c.contacts], fieldSources: { ...(c.fieldSources || {}) } };
  // 來源原句:從 AI 標的段落(標錯時改從整段逐字稿)找出真的提到這個值的那一句,不要只截段落開頭(常常是打招呼)
  const quote = (u: ProfileUpdate) => {
    const segs = v.raw.segments || [];
    const keys = u.value
      .replace(/^[A-Z]-/, '')
      .split(/[、,,\/\s()()]+/)
      .map((k) => k.trim())
      .filter((k) => k.length >= 2);
    const score = (txt: string) => keys.filter((k) => txt.includes(k) || (k.length > 2 && txt.includes(k.slice(0, 2)))).length;
    const cited = segs.filter((sg) => u.sourceSegmentIds.includes(sg.id));
    const pool = cited.some((sg) => score(sg.text) > 0) ? cited : segs;
    const best = pool.reduce<{ t: string; n: number } | null>((acc, sg) => {
      const n = score(sg.text);
      return n > (acc?.n || 0) ? { t: sg.text, n } : acc;
    }, null);
    if (!best) return cited[0]?.text;
    const sentences = best.t.split(/[。!?!?;;,,]/).map((x) => x.trim()).filter(Boolean);
    const hit = sentences.reduce((a, b) => (score(b) > score(a) ? b : a), sentences[0] || best.t);
    return hit;
  };
  const mark = (key: string, u: ProfileUpdate) => {
    x.fieldSources![key] = { visitId: v.id, at, by, quote: quote(u) };
  };
  const addTo = (arr: string[] | undefined, val: string) => (arr?.includes(val) ? arr : [...(arr || []), val]);
  updates.forEach((u) => {
    const val = u.value.trim();
    switch (u.field) {
      case 'principal':
      case 'phone':
      case 'website':
      case 'employeeScale':
        x[u.field] = val;
        mark(u.field, u);
        break;
      case 'address':
        x.address = val;
        x.addr = undefined;
        mark('address', u);
        break;
      case 'customerTypes':
      case 'industries':
      case 'products':
      case 'markets':
        x[u.field] = addTo(x[u.field], val);
        mark(u.field, u);
        break;
      case 'automationLevel':
        if (['傳統人工', '半自動化', '全自動化'].includes(val)) x.automation = { processes: [], ...x.automation, level: val as AutomationLevel };
        mark('automation', u);
        break;
      case 'automationProcess':
        x.automation = { ...x.automation, processes: addTo(x.automation?.processes, val) };
        mark('automation', u);
        break;
      case 'machine': {
        const m = u.machine || {};
        const list = [...(x.machines || [])];
        const i = list.findIndex((y) => y.tonnage && y.tonnage === m.tonnage && (!m.brand || !y.brand || y.brand === m.brand));
        if (i >= 0) list[i] = { ...list[i], brand: m.brand || list[i].brand, qty: m.qty ?? list[i].qty };
        else list.push({ id: uid('m'), brand: m.brand, tonnage: m.tonnage, qty: m.qty });
        x.machines = list;
        mark('machines', u);
        break;
      }
      case 'contact': {
        const ct = u.contact;
        if (!ct?.name) break;
        const i = x.contacts.findIndex((y) => y.name === ct.name);
        const merged = { title: ct.title, department: ct.department, phone: ct.phone, email: ct.email, decisionRole: ct.role };
        if (i >= 0) x.contacts[i] = { ...x.contacts[i], ...Object.fromEntries(Object.entries(merged).filter(([, val2]) => val2)) };
        else x.contacts.push({ id: uid('ct'), name: ct.name, ...merged });
        mark(`contact:${ct.name}`, u);
        break;
      }
    }
  });
  return x;
}

// ---------- 客戶 ----------
function nextCustomerCode(s: AppState): string {
  const max = s.customers.reduce((m, c) => {
    const n = Number(c.code.replace(/\D/g, ''));
    return isNaN(n) ? m : Math.max(m, n);
  }, 100000);
  return `C${max + 1}`;
}

export function addCustomer(input: Partial<Customer> & { name: string }): Customer {
  const s = getState();
  const c: Customer = {
    ...input,
    id: uid('c'),
    code: input.code?.trim() || nextCustomerCode(s),
    name: input.name.trim(),
    ownerId: input.ownerId || s.sessionUserId || '',
    contacts: (input.contacts || []).map((x) => ({ ...x, id: x.id || uid('ct') })),
    createdAt: nowIso(),
  };
  setState((st) => ({ ...st, customers: [c, ...st.customers] }));
  return c;
}

export function updateCustomer(id: string, patch: Partial<Customer>) {
  setState((s) => ({ ...s, customers: s.customers.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
}

export function addContact(customerId: string, contact: Omit<Contact, 'id'>) {
  setState((s) => ({
    ...s,
    customers: s.customers.map((c) => (c.id === customerId ? { ...c, contacts: [...c.contacts, { ...contact, id: uid('ct') }] } : c)),
  }));
}

/** 聯絡人改到另一家客戶 */
export function moveContact(fromId: string, toId: string, contact: Contact) {
  setState((s) => ({
    ...s,
    customers: s.customers.map((c) =>
      c.id === fromId ? { ...c, contacts: c.contacts.filter((x) => x.id !== contact.id) } : c.id === toId ? { ...c, contacts: [...c.contacts, contact] } : c,
    ),
  }));
}

export function updateContact(customerId: string, contact: Contact) {
  setState((s) => ({
    ...s,
    customers: s.customers.map((c) => (c.id === customerId ? { ...c, contacts: c.contacts.map((x) => (x.id === contact.id ? contact : x)) } : c)),
  }));
}

export function removeContact(customerId: string, contactId: string) {
  setState((s) => ({
    ...s,
    customers: s.customers.map((c) => (c.id === customerId ? { ...c, contacts: c.contacts.filter((x) => x.id !== contactId) } : c)),
  }));
}

export interface CustomerImportRow {
  name: string;
  taxId?: string;
  address?: string;
  website?: string;
  category?: string;
  owner?: string;
  industries?: string[];
  principal?: string;
  phone?: string;
  addr?: { city?: string; district?: string; street?: string };
  customerTypes?: string[];
  products?: string[];
  contact?: Omit<Contact, 'id'>;
}

export function importCustomers(rows: CustomerImportRow[]): { added: number; skipped: number; contacts: number } {
  const s = getState();
  let added = 0;
  let skipped = 0;
  let contacts = 0;
  let seq = Number(nextCustomerCode(s).slice(1));
  const existing = new Set(s.customers.map((c) => c.name));
  const fresh = new Map<string, Customer>();
  rows.forEach((r) => {
    const name = r.name.trim();
    const ct = r.contact?.name?.trim() ? { ...r.contact, name: r.contact.name.trim(), id: uid('ct') } : undefined;
    // 同一公司多列:第一列建立公司,後面的列只加聯絡人
    const same = fresh.get(name);
    if (same) {
      if (ct) {
        same.contacts.push(ct);
        contacts++;
      }
      return;
    }
    if (!name || existing.has(name)) {
      skipped++;
      return;
    }
    const owner = s.users.find((u) => u.name === r.owner?.trim() || u.account === r.owner?.trim());
    fresh.set(name, {
      id: uid('c'),
      code: `C${seq++}`,
      name,
      taxId: r.taxId?.trim() || undefined,
      address: r.address?.trim() || undefined,
      website: r.website?.trim() || undefined,
      category: r.category?.trim() || undefined,
      industries: r.industries?.length ? r.industries : undefined,
      principal: r.principal?.trim() || undefined,
      phone: r.phone?.trim() || undefined,
      addr: r.addr && (r.addr.city || r.addr.district || r.addr.street) ? r.addr : undefined,
      customerTypes: r.customerTypes?.length ? r.customerTypes : undefined,
      products: r.products?.length ? r.products : undefined,
      ownerId: owner?.id || '',
      contacts: ct ? [ct] : [],
      createdAt: nowIso(),
    });
    if (ct) contacts++;
    added++;
  });
  setState((st) => ({ ...st, customers: [...Array.from(fresh.values()), ...st.customers] }));
  audit('import', `匯入客戶 ${added} 筆、聯絡人 ${contacts} 位,略過 ${skipped} 筆`);
  return { added, skipped, contacts };
}

// ---------- 待辦與偏好 ----------
export function toggleTodo(id: string) {
  setState((s) => ({ ...s, todos: s.todos.map((t) => (t.id === id ? { ...t, done: !t.done, doneAt: !t.done ? ymd() : undefined } : t)) }));
}

export function deletePreference(id: string) {
  setState((s) => ({ ...s, preferences: s.preferences.filter((p) => p.id !== id) }));
}

// ---------- 後台 ----------
export function upsertQuestion(q: Partial<Question> & { text: string }) {
  setState((s) => {
    if (q.id && s.questions.some((x) => x.id === q.id)) {
      return { ...s, questions: s.questions.map((x) => (x.id === q.id ? { ...x, ...q } as Question : x)) };
    }
    const n = s.questions.reduce((m, x) => Math.max(m, Number(x.code.replace(/\D/g, '')) || 0), 0) + 1;
    const nq: Question = { id: uid('q'), code: `Q${n}`, text: q.text, hint: q.hint, category: q.category || '其他', active: true };
    return { ...s, questions: [...s.questions, nq] };
  });
}

export function upsertQuestionSet(set: Partial<QuestionSet> & { name: string }) {
  setState((s) => {
    if (set.id && s.questionSets.some((x) => x.id === set.id)) {
      return { ...s, questionSets: s.questionSets.map((x) => (x.id === set.id ? { ...x, ...set } as QuestionSet : x)) };
    }
    const ns: QuestionSet = { scope: 'template', ...set, id: set.id || uid('qs'), name: set.name, items: set.items || [], active: true };
    return { ...s, questionSets: [...s.questionSets, ns] };
  });
}

/** 設定初次拜訪預設套用的共用模板(只會有一個) */
export function setDefaultFirstVisit(setId: string) {
  setState((s) => ({ ...s, questionSets: s.questionSets.map((x) => ({ ...x, defaultFirstVisit: x.id === setId })) }));
}

/** 主管審閱:寫下審閱意見;依設定排入串接佇列 */
export function reviewVisit(visitId: string, comment: string) {
  const at = nowIso();
  setState((s) => ({
    ...s,
    visits: s.visits.map((v) => (v.id === visitId ? { ...v, review: { ...v.review, by: s.sessionUserId || '', at, comment } } : v)),
  }));
  if (getState().settings.integration?.trigger === 'on_review') enqueueOutbox(visitId, 'visit.reviewed');
}

/**
 * 主管依這次拜訪設計下次訪談:新題目加入題庫(分類「客製追問」),
 * 建立客戶專屬題組,並可直接排入複訪行程。
 */
export function createFollowupPlan(opts: {
  visitId: string;
  name: string;
  note?: string;
  items: { questionId?: string; text?: string; required: boolean }[];
  schedule?: { date: string; time: string; salesId: string; purpose?: string };
}): { setId: string; scheduleId?: string } {
  const s = getState();
  const v = s.visits.find((x) => x.id === opts.visitId);
  const at = nowIso();
  let n = s.questions.reduce((m, x) => Math.max(m, Number(x.code.replace(/\D/g, '')) || 0), 0);
  const newQs: Question[] = [];
  const items = opts.items.map((it) => {
    if (it.questionId) return { questionId: it.questionId, required: it.required };
    n += 1;
    const q: Question = { id: uid('q'), code: `Q${n}`, text: (it.text || '').trim(), category: '客製追問', active: true };
    newQs.push(q);
    return { questionId: q.id, required: it.required };
  });
  const setId = uid('qs');
  const set: QuestionSet = { id: setId, name: opts.name, items, active: true, scope: 'customer', customerId: v?.customerId, fromVisitId: opts.visitId, note: opts.note };
  const scheduleId = opts.schedule && v?.customerId ? uid('s') : undefined;
  setState((st) => ({
    ...st,
    questions: [...st.questions, ...newQs],
    questionSets: [...st.questionSets, set],
    schedules:
      scheduleId && opts.schedule && v?.customerId
        ? [...st.schedules, { id: scheduleId, ...opts.schedule, customerId: v.customerId, visitType: '複訪', questionSetId: setId, note: opts.note, createdBy: st.sessionUserId || '', createdAt: at }]
        : st.schedules,
    visits: st.visits.map((x) => (x.id === opts.visitId ? { ...x, review: { by: x.review?.by || st.sessionUserId || '', at: x.review?.at || at, comment: x.review?.comment || '', nextSetId: setId, nextScheduleId: scheduleId } } : x)),
  }));
  return { setId, scheduleId };
}

/** 串接佇列(預留):產生標準 JSON 報告;串接未啟用時狀態為「保留」 */
export function enqueueOutbox(visitId: string, event: OutboxItem['event']) {
  const s = getState();
  const v = s.visits.find((x) => x.id === visitId);
  if (!v) return;
  const cfg = s.settings.integration;
  const item: OutboxItem = {
    id: uid('ob'),
    visitId,
    target: cfg?.name || '未設定',
    event,
    status: 'held',
    payload: JSON.stringify(buildVisitReport(s, v), null, 2),
    createdAt: nowIso(),
  };
  setState((st) => ({ ...st, outbox: [item, ...(st.outbox || [])].slice(0, 200) }));
}

export function upsertSchedule(x: Omit<Schedule, 'id' | 'createdAt' | 'createdBy'> & { id?: string }) {
  setState((s) => {
    if (x.id && s.schedules.some((y) => y.id === x.id)) {
      return { ...s, schedules: s.schedules.map((y) => (y.id === x.id ? { ...y, ...x } as Schedule : y)) };
    }
    const ns: Schedule = { ...x, id: uid('s'), createdAt: nowIso(), createdBy: s.sessionUserId || '' };
    return { ...s, schedules: [...s.schedules, ns] };
  });
}

/** 取消行程(保留紀錄,主管在後台看得到取消原因) */
export function cancelSchedule(id: string, reason: string) {
  setState((s) => ({
    ...s,
    schedules: s.schedules.map((x) => (x.id === id ? { ...x, status: 'cancelled', cancelReason: reason, cancelledAt: nowIso(), cancelledBy: s.sessionUserId } : x)),
  }));
}

/**
 * 業務拖拉調整當天的拜訪順序:時段不動,客戶依新順序填進去。
 * 例:09:30 宏昇、14:00 瑞峰 → 把瑞峰拉到第一個 → 09:30 瑞峰、14:00 宏昇(各自保留原本的拜訪長度)
 */
export function reorderSchedules(orderedIds: string[]) {
  setState((s) => {
    const items = orderedIds.map((id) => s.schedules.find((x) => x.id === id)).filter(Boolean) as Schedule[];
    const slots = [...items].sort((a, b) => a.time.localeCompare(b.time)).map((x) => x.time);
    const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    const fmt = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    const next = new Map<string, Schedule>();
    items.forEach((x, i) => {
      const len = x.endTime ? toMin(x.endTime) - toMin(x.time) : 0;
      const start = slots[i];
      next.set(x.id, { ...x, time: start, endTime: x.endTime ? fmt(toMin(start) + Math.max(len, 0)) : undefined });
    });
    return { ...s, schedules: s.schedules.map((x) => next.get(x.id) || x) };
  });
}

export function deleteSchedule(id: string) {
  setState((s) => ({ ...s, schedules: s.schedules.filter((x) => x.id !== id) }));
}

// ---------- AI 助理:一句話更正 ----------

export interface CorrectionInput {
  visitId: string;
  path: string;
  label: string;
  before: string;
  after: string;
  oldValue?: string;
  newValue?: string;
}

/** 依路徑改掉 AI 整理結果裡的一句話(逐字稿不改);內容已經被別人改過(對不上 before)就不動 */
function patchVisitText(v: Visit, it: CorrectionInput): Visit | null {
  const ai = v.ai;
  const [kind, a, b] = it.path.split('.');
  const swap = <T,>(xs: T[] | undefined, get: (x: T) => string, set: (x: T) => T, id: (x: T) => string, key: string) => {
    let hit = false;
    const out = (xs || []).map((x) => {
      if (id(x) !== key || get(x) !== it.before) return x;
      hit = true;
      return set(x);
    });
    return hit ? out : null;
  };
  if (kind === 'purpose') return v.purpose === it.before ? { ...v, purpose: it.after } : null;
  if (!ai) return null;
  if (kind === 'ai' && a === 'purpose') return ai.purpose === it.before ? { ...v, ai: { ...ai, purpose: it.after } } : null;
  if (kind === 'cat') {
    const k = a as keyof NonNullable<typeof ai.categories>;
    const xs = swap(ai.categories?.[k], (x) => x.text, (x) => ({ ...x, text: it.after }), (x) => x.id, b);
    return xs ? { ...v, ai: { ...ai, categories: { ...ai.categories, [k]: xs } } } : null;
  }
  if (kind === 'sum') {
    const k = a as keyof typeof ai.summary;
    return ai.summary[k]?.text === it.before ? { ...v, ai: { ...ai, summary: { ...ai.summary, [k]: { ...ai.summary[k], text: it.after } } } } : null;
  }
  if (kind === 'ans') {
    const xs = swap(ai.answers, (x) => x.answer, (x) => ({ ...x, answer: it.after }), (x) => x.questionId, a);
    return xs ? { ...v, ai: { ...ai, answers: xs } } : null;
  }
  if (kind === 'todo') {
    const xs = swap(ai.todos, (x) => x.content, (x) => ({ ...x, content: it.after }), (x) => x.id, a);
    return xs ? { ...v, ai: { ...ai, todos: xs } } : null;
  }
  if (kind === 'ins') {
    const xs = swap(ai.insights, (x) => x.text, (x) => ({ ...x, text: it.after }), (x) => x.id, a);
    return xs ? { ...v, ai: { ...ai, insights: xs } } : null;
  }
  if (kind === 'fact') {
    const xs = swap(ai.facts, (x) => x.text, (x) => ({ ...x, text: it.after }), (x) => x.id, a);
    return xs ? { ...v, ai: { ...ai, facts: xs } } : null;
  }
  if (kind === 'pu') {
    const xs = swap(ai.profileUpdates, (x) => x.value, (x) => ({ ...x, value: it.after }), (x) => x.id, a);
    return xs ? { ...v, ai: { ...ai, profileUpdates: xs } } : null;
  }
  return null;
}

/**
 * 套用 AI 助理的更正(使用者在確認卡片勾選、按「確認修改」後才呼叫)
 * - 已入庫的紀錄也可以改,但每一處都留下修改紀錄(報告標「業務更正」),並寫入稽核紀錄
 * - 已入庫的待辦清單同步改掉
 * 回傳實際改到的數量
 */
export function applyCorrections(items: CorrectionInput[]): number {
  const s = getState();
  const at = nowIso();
  const by = s.sessionUserId || '';
  let done = 0;
  const applied: CorrectionInput[] = [];
  const visits = s.visits.map((v) => {
    const mine = items.filter((i) => i.visitId === v.id);
    if (!mine.length) return v;
    let cur = v;
    const ok: CorrectionInput[] = [];
    for (const it of mine) {
      const next = patchVisitText(cur, it);
      if (next) {
        cur = next;
        ok.push(it);
      }
    }
    if (!ok.length) return v;
    done += ok.length;
    applied.push(...ok);
    return {
      ...cur,
      corrections: [...(cur.corrections || []), ...ok.map((it) => ({ id: uid('cor'), path: it.path, label: it.label, before: it.before, after: it.after, oldValue: it.oldValue, newValue: it.newValue, by, at }))],
      updatedAt: at,
    };
  });
  if (!done) return 0;
  const todoFix = applied.filter((i) => i.path.startsWith('todo.'));
  setState((st) => ({
    ...st,
    visits,
    todos: todoFix.length ? st.todos.map((t) => {
      const it = todoFix.find((i) => i.visitId === t.visitId && i.before === t.content);
      return it ? { ...t, content: it.after } : t;
    }) : st.todos,
  }));
  const byVisit = new Map<string, CorrectionInput[]>();
  applied.forEach((i) => byVisit.set(i.visitId, [...(byVisit.get(i.visitId) || []), i]));
  byVisit.forEach((xs, vid) => {
    const v = s.visits.find((x) => x.id === vid);
    const vals = Array.from(new Set(xs.map((x) => (x.oldValue && x.newValue ? `${x.oldValue}→${x.newValue}` : '')).filter(Boolean)));
    audit('correct', `AI 助理更正 ${v?.code || vid}${v?.status === 'confirmed' ? '(已入庫)' : ''}:${xs.length} 處${vals.length ? `,${vals.join('、')}` : ''}`, { visitId: vid, customerId: v?.customerId });
  });
  return done;
}

export function upsertUser(u: Partial<User> & { name: string; account: string }) {
  setState((s) => {
    if (u.id && s.users.some((x) => x.id === u.id)) {
      return { ...s, users: s.users.map((x) => (x.id === u.id ? { ...x, ...u } as User : x)) };
    }
    const nu: User = {
      id: uid('u'),
      account: u.account.trim(),
      password: u.password || '1234',
      name: u.name.trim(),
      team: u.team || '',
      role: u.role || 'sales',
      active: true,
      createdAt: nowIso(),
    };
    return { ...s, users: [...s.users, nu] };
  });
}

export function updateSettings(patch: Partial<Settings>) {
  setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
}

/** 補救:之前確認入庫時沒逐張確認的偏好沒有寫進客戶檔案,打開客戶檔案時補進去 */
export function backfillPrefs(customerId: string) {
  const s = getState();
  const miss = s.visits.filter(
    (v) => v.customerId === customerId && v.status === 'confirmed' && v.ai?.prefs.some((p) => p.decision === 'pending') && !s.preferences.some((p) => p.sourceVisitId === v.id),
  );
  if (!miss.length) return;
  const at = nowIso();
  setState((st) => ({
    ...st,
    preferences: [
      ...miss.flatMap((v) =>
        (v.ai?.prefs || [])
          .filter((p) => p.decision !== 'skipped')
          .map((p) => ({ id: uid('pref'), customerId, type: p.type, content: p.content, target: p.target, targetName: p.targetName, sensitivity: p.sensitivity, sourceVisitId: v.id, sourceText: p.sourceText, createdAt: at })),
      ),
      ...st.preferences,
    ],
    visits: st.visits.map((x) => (miss.some((m) => m.id === x.id) && x.ai ? { ...x, updatedAt: at, ai: { ...x.ai, prefs: x.ai.prefs.map((p) => (p.decision === 'pending' ? { ...p, decision: 'accepted' } : p)) } } : x)),
  }));
}

/** 管理者刪除一筆拜訪紀錄:連同這次拜訪產生的待辦、偏好與避免事項一起刪除,行程改回未記錄;寫入稽核紀錄 */
export function deleteVisit(visitId: string, opts: { withDerived: boolean }) {
  const s = getState();
  const v = s.visits.find((x) => x.id === visitId);
  if (!v) return;
  const me = s.users.find((u) => u.id === s.sessionUserId);
  if (me?.role !== 'admin') return;
  const cust = s.customers.find((c) => c.id === v.customerId);
  audit('delete', `刪除拜訪紀錄 ${v.code}(${cust?.name || '未指定客戶'}、${(v.visitAt || v.createdAt || '').slice(0, 10)})`, { visitId: v.id, customerId: v.customerId });
  setState((st) => ({
    ...st,
    visits: st.visits.filter((x) => x.id !== visitId),
    todos: opts.withDerived ? st.todos.filter((t) => t.visitId !== visitId) : st.todos,
    preferences: opts.withDerived ? st.preferences.filter((p) => p.sourceVisitId !== visitId) : st.preferences,
    schedules: st.schedules.map((x) => (x.visitId === visitId ? { ...x, visitId: undefined } : x)),
  }));
}

/** 管理者刪除客戶:連同這家客戶的拜訪紀錄、行程、待辦、偏好與避免事項一起刪除;寫入稽核紀錄 */
export function deleteCustomer(customerId: string) {
  const s = getState();
  const c = s.customers.find((x) => x.id === customerId);
  const me = s.users.find((u) => u.id === s.sessionUserId);
  if (!c || me?.role !== 'admin') return;
  const nv = s.visits.filter((v) => v.customerId === customerId).length;
  audit('delete', `刪除客戶 ${c.name}(${c.code || ''}${nv ? `,含拜訪紀錄 ${nv} 筆` : ''})`, { customerId });
  setState((st) => ({
    ...st,
    customers: st.customers.filter((x) => x.id !== customerId),
    visits: st.visits.filter((v) => v.customerId !== customerId),
    schedules: st.schedules.filter((x) => x.customerId !== customerId),
    todos: st.todos.filter((x) => x.customerId !== customerId),
    preferences: st.preferences.filter((x) => x.customerId !== customerId),
  }));
}
