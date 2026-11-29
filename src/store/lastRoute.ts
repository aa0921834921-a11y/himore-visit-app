import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * 記住最後停留的頁面:App 或網頁整個關掉再打開時,回到上次的頁面,而不是首頁。
 * 只存在這台裝置;登出或換人登入不會套用;超過 24 小時就回首頁。
 */
const KEY = 'himore-visit-poc/last-route';
const MAX_AGE = 24 * 60 * 60 * 1000;

type Saved = { path: string; userId: string; at: number };

let boot: Saved | null = null;
let lastSaved = '';

/** 不還原的頁面:登入、引導、錄音與記錄流程(中途狀態無法接續)、完成頁 */
function restorable(path: string): boolean {
  if (!path || path === '/' || path === '/home' || path === '/admin') return false;
  return !/^\/(login|onboarding|pending|record)(\/|$)/.test(path) && !/\/done$/.test(path);
}

export async function loadLastRoute(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    boot = raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    boot = null;
  }
}

/** 啟動時取一次(取完就清掉,之後回到首頁不會再被導走) */
export function takeBootRoute(userId: string, isAdmin: boolean): string | null {
  const b = boot;
  boot = null;
  if (!b || b.userId !== userId || Date.now() - b.at > MAX_AGE || !restorable(b.path)) return null;
  const adminPath = b.path.startsWith('/admin');
  return adminPath === isAdmin ? b.path : null;
}

export function saveLastRoute(path: string, userId?: string): void {
  if (!userId) return;
  const key = `${userId}|${path}`;
  if (key === lastSaved) return;
  lastSaved = key;
  AsyncStorage.setItem(KEY, JSON.stringify({ path, userId, at: Date.now() } satisfies Saved)).catch(() => {});
}

export function clearLastRoute(): void {
  boot = null;
  lastSaved = '';
  AsyncStorage.removeItem(KEY).catch(() => {});
}
