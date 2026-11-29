import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AppState } from '../types';
import { buildSeed, DEFAULT_SETTINGS } from './seed';

// 本機資料庫:整份狀態存在手機本機(AsyncStorage;網頁版為瀏覽器儲存)。
// POC 沒有伺服器,所以不同手機之間的資料不會互通;正式版改接後端時,只需替換這一層。

const KEY = 'himore-visit-poc/v1';

let state: AppState = buildSeed();
let hydrated = false;
const listeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function emit() {
  listeners.forEach((l) => l());
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
  }, 250);
}

/**
 * 舊版資料升級:App 改版後,舊裝置裡的資料不會自動有新內容。
 * 這裡補上新版示範資料中「舊資料沒有的」部分(新題目、新題組、示範客戶的新欄位),不覆蓋使用者改過的內容。
 */
function upgrade(st: AppState): AppState {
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
      state = upgrade({ ...buildSeed(), ...parsed, settings: { ...DEFAULT_SETTINGS, ...parsed.settings } });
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
  state = updater(state);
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
  return useSyncExternalStore(subscribe, () => state, () => state);
}

export function useHydrated(): boolean {
  return useSyncExternalStore(subscribe, () => hydrated, () => hydrated);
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
