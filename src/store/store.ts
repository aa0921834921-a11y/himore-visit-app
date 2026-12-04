import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AppState } from '../types';
import { buildSeed, DEFAULT_SETTINGS } from './seed';
import { crumb } from '../lib/crumbs';

// 本機資料庫:整份狀態存在手機本機(AsyncStorage;網頁版為瀏覽器儲存)。
// 有中央資料伺服器時,services/sync.ts 會在背景把改過的資料上傳、把別人改的下載(見 onCommit)。

const KEY = 'himore-visit-poc/v1';

let state: AppState = buildSeed();
let hydrated = false;
const listeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function emit() {
  listeners.forEach((l) => l());
}

let saveErrorHandler: (() => void) | null = null;
/** 存檔失敗時通知(網頁版瀏覽器儲存空間滿了):同步層會在下次重新完整下載 */
export function onSaveError(fn: () => void) {
  saveErrorHandler = fn;
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const json = JSON.stringify(state);
    crumb(`存檔:${Math.round(json.length / 1024)} KB`);
    AsyncStorage.setItem(KEY, json)
      .then(() => crumb('存檔:完成'))
      .catch(() => {
        crumb('存檔:失敗(空間不足?)');
        saveErrorHandler?.();
      });
  }, 250);
}

/** 每次資料改變時通知(同步層用來找出哪些資料要上傳) */
type CommitListener = (prev: AppState, next: AppState) => void;
const commitListeners = new Set<CommitListener>();
export function onCommit(fn: CommitListener) {
  commitListeners.add(fn);
  return () => {
    commitListeners.delete(fn);
  };
}

/**
 * 舊版資料升級:App 改版後,舊裝置裡的資料不會自動有新內容。
 * 這裡補上新版示範資料中「舊資料沒有的」部分(新題目、新題組、示範客戶的新欄位),不覆蓋使用者改過的內容。
 */
/** 舊示範資料(第 1 版)裡已移除的項目,只刪這些固定編號,使用者自己建立的資料不受影響 */
const OLD_DEMO = {
  questions: ['q_q7', 'q_q8', 'q_q9', 'q_q10', 'q_q11', 'q_q12', 'q_q13'],
  sets: ['qs_track', 'qs_expand'],
  customers: ['c_lm', 'c_my', 'c_ds', 'c_yq', 'c_tz'],
  visits: ['v_my_1', 'v_lm_0', 'v_yq_1'],
  schedules: ['s_2', 's_3', 's_4', 's_5'],
};

function pruneOldDemo(st: AppState): AppState {
  if ((st.seedRev || 1) >= 2) return st;
  const q = new Set(OLD_DEMO.questions);
  const sets = new Set(OLD_DEMO.sets);
  const cs = new Set(OLD_DEMO.customers);
  const vs = new Set(OLD_DEMO.visits);
  const fallbackSet = st.questionSets.find((x) => x.id === 'qs_new')?.id || st.questionSets.find((x) => !sets.has(x.id))?.id || 'qs_new';
  return {
    ...st,
    questions: st.questions.filter((x) => !q.has(x.id)),
    questionSets: st.questionSets.filter((x) => !sets.has(x.id)).map((x) => ({ ...x, items: x.items.filter((i) => !q.has(i.questionId)) })),
    customers: st.customers.filter((x) => !cs.has(x.id)),
    visits: st.visits.filter((x) => !vs.has(x.id) && !(x.customerId && cs.has(x.customerId))),
    schedules: st.schedules
      .filter((x) => !OLD_DEMO.schedules.includes(x.id) && !(x.customerId && cs.has(x.customerId)))
      .map((x) => (x.questionSetId && sets.has(x.questionSetId) ? { ...x, questionSetId: fallbackSet } : x)),
    preferences: st.preferences.filter((x) => !(x.customerId && cs.has(x.customerId))),
    todos: st.todos.filter((x) => !(x.customerId && cs.has(x.customerId))),
    seedRev: 2,
  };
}

/** 第 3 版:客戶類型、所屬產業、射出機廠牌換成哈鏌正式清單(舊的暫定清單直接替換) */
function applyRev3(st: AppState): AppState {
  if ((st.seedRev || 1) >= 3) return st;
  const options = { ...(st.settings.options || {}) };
  delete options.customerTypes;
  delete options.machineBrands;
  return {
    ...st,
    settings: { ...st.settings, industryOptions: undefined, options },
    customers: st.customers.map((c) =>
      c.id === 'c_hs' && (c.customerTypes || []).includes('直接客戶')
        ? { ...c, customerTypes: ['終端用戶-射出成型廠'], industries: ['O-家電、家庭用品'] }
        : c,
    ),
    seedRev: 3,
  };
}

function upgrade(input: AppState): AppState {
  const st = applyRev3(pruneOldDemo(input));
  const seed = buildSeed();
  const qIds = new Set(st.questions.map((q) => q.id));
  const questions = [...st.questions, ...seed.questions.filter((q) => !qIds.has(q.id))].map((q) => {
    const sq = seed.questions.find((x) => x.id === q.id);
    return sq && !q.hint && sq.hint ? { ...q, hint: sq.hint } : q;
  });
  const setIds = new Set(st.questionSets.map((x) => x.id));
  const newSets = seed.questionSets.filter((x) => !setIds.has(x.id));
  const hasDefault = st.questionSets.some((x) => x.defaultFirstVisit);
  const questionSets = [...(hasDefault ? st.questionSets : st.questionSets.map((x) => ({ ...x, defaultFirstVisit: false }))), ...newSets.map((x) => (hasDefault ? { ...x, defaultFirstVisit: false } : x))];
  const customers = st.customers.map((c) => {
    const sc = seed.customers.find((x) => x.id === c.id);
    if (!sc) return c;
    const filled = { ...c } as Record<string, unknown>;
    for (const [k, v] of Object.entries(sc)) {
      const cur = filled[k];
      if (k === 'contacts' || k === 'id') continue;
      if (cur === undefined || cur === '' || (Array.isArray(cur) && cur.length === 0)) filled[k] = v;
    }
    if (filled.addr && filled.address) delete filled.address;
    return filled as unknown as typeof c;
  });
  return { ...st, questions, questionSets, customers };
}

export async function hydrate(): Promise<void> {
  if (hydrated) return;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppState;
      // seedRev 以舊資料本身為準(沒有就是第 1 版),不能被新版示範資料的值蓋過
      state = upgrade({ ...buildSeed(), ...parsed, seedRev: parsed.seedRev, settings: { ...DEFAULT_SETTINGS, ...parsed.settings } });
      scheduleSave();
    } else {
      state = buildSeed();
      scheduleSave();
    }
  } catch {
    state = buildSeed();
  }
  hydrated = true;
  emit();
}

export function isHydrated() {
  return hydrated;
}

export function getState(): AppState {
  return state;
}

export function setState(updater: (s: AppState) => AppState) {
  const prev = state;
  state = updater(state);
  if (state === prev) return; // 沒有改變:不存檔、不重畫
  commitListeners.forEach((l) => l(prev, state));
  scheduleSave();
  emit();
}

/** 直接換掉整份資料(同步層第一次登入時用),不觸發上傳 */
export function replaceState(next: AppState) {
  state = next;
  scheduleSave();
  emit();
}

export async function resetDemoData() {
  state = buildSeed();
  await AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
  emit();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** 取得整份狀態;狀態改變時元件重新繪製。 */
export function useAppState(): AppState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
}

export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => hydrated,
    () => hydrated,
  );
}

// ---- 暫時性事件(不存檔):提示訊息 ----
export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'warn' | 'error';
  action?: { label: string; href: string };
}

let toasts: Toast[] = [];
const toastListeners = new Set<() => void>();
let toastSeq = 1;

export function showToast(text: string, tone: Toast['tone'] = 'info', action?: Toast['action'], ms = 3800) {
  const t: Toast = { id: toastSeq++, text, tone, action };
  toasts = [...toasts, t];
  toastListeners.forEach((l) => l());
  setTimeout(() => dismissToast(t.id), ms);
}

export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  toastListeners.forEach((l) => l());
}

export function useToasts(): Toast[] {
  return useSyncExternalStore(
    (l) => {
      toastListeners.add(l);
      return () => {
        toastListeners.delete(l);
      };
    },
    () => toasts,
    () => toasts,
  );
}

// ---- 網路狀態(不存檔)----
let online = true;
let wifi = true;
const netListeners = new Set<() => void>();
export function setNetwork(isOnline: boolean, isWifi: boolean) {
  if (online === isOnline && wifi === isWifi) return;
  online = isOnline;
  wifi = isWifi;
  netListeners.forEach((l) => l());
}
export function isOnline() {
  return online;
}
/** 是否可以上傳:有網路,且若設定為「僅 Wi-Fi 上傳」時需連在 Wi-Fi */
export function canUpload() {
  return online && (!state.settings.uploadOnWifiOnly || wifi);
}
export function useOnline(): boolean {
  return useSyncExternalStore(
    (l) => {
      netListeners.add(l);
      return () => {
        netListeners.delete(l);
      };
    },
    () => online,
    () => online,
  );
}
