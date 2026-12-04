import { Platform } from 'react-native';

/**
 * 手機網頁「閃白/當掉」診斷:每個關鍵步驟記一筆到 localStorage(同步寫入,網頁當掉也留得住)。
 * 下次開網頁時,如果上次沒有正常離開,就把最後幾步送到 AI 伺服器,印在 start.bat 視窗(「[手機紀錄]」)。
 */
const KEY = 'himore-crumbs';
const ALIVE = 'himore-alive';
const BEAT = 'himore-beat';
const web = Platform.OS === 'web' && typeof window !== 'undefined' && typeof localStorage !== 'undefined';

/** 時:分:秒.十分之一秒 */
function stamp(t: Date) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(t.getHours())}:${p(t.getMinutes())}:${p(t.getSeconds())}.${Math.floor(t.getMilliseconds() / 100)}`;
}

export function crumb(msg: string) {
  if (!web) return;
  try {
    const list: string[] = JSON.parse(localStorage.getItem(KEY) || '[]');
    const t = new Date();
    list.push(`${stamp(t)} ${location.pathname.replace('/himore-visit-app', '')} ${msg}`);
    localStorage.setItem(KEY, JSON.stringify(list.slice(-40)));
  } catch {
    // 忽略
  }
}

/** App 開啟時呼叫:回傳上次異常結束前的步驟(沒有就回傳 null),並開始這次的紀錄 */
export function startCrumbs(): string[] | null {
  if (!web) return null;
  let prev: string[] | null = null;
  try {
    const crashed = localStorage.getItem(ALIVE) === '1';
    const list: string[] = JSON.parse(localStorage.getItem(KEY) || '[]');
    if (crashed && list.length) prev = [...list, `(最後心跳 ${localStorage.getItem(BEAT) || '—'})`];
    localStorage.setItem(KEY, '[]');
    localStorage.setItem(ALIVE, '1');
    const ua = navigator.userAgent.replace(/\s+/g, ' ').slice(0, 160);
    crumb(`開啟 ${ua}`);
    // 正常離開(關分頁、切走)時標記,下次就不會誤報
    window.addEventListener('pagehide', () => {
      try {
        crumb('離開(pagehide)');
        localStorage.setItem(ALIVE, '0');
      } catch {
        // 忽略
      }
    });
    document.addEventListener('visibilitychange', () => {
      try {
        // 打開「選檔案」時網頁也會進背景,這時被系統關掉也要算異常,所以這裡只記錄、不改標記
        crumb(document.visibilityState === 'hidden' ? '切到背景' : '回到前景');
      } catch {
        // 忽略
      }
    });
    // 心跳:每 0.5 秒記下時間,當掉後可以知道最後活著的時間點
    setInterval(() => {
      try {
        localStorage.setItem(BEAT, stamp(new Date()));
      } catch {
        // 忽略
      }
    }, 500);
    window.addEventListener('error', (e) => crumb(`錯誤 ${String((e as ErrorEvent).message || '').slice(0, 120)}`));
    window.addEventListener('unhandledrejection', (e) => crumb(`錯誤(promise) ${String((e as PromiseRejectionEvent).reason || '').slice(0, 120)}`));
  } catch {
    // 忽略
  }
  return prev;
}
