import { Platform } from 'react-native';

/**
 * 重新開啟時的停留頁面規則
 * - App 放到背景再切回來:停在原本的頁面(系統本來就會這樣)
 * - App 整個關掉再打開:從首頁開始(冷啟動一律進入口頁,本來就會這樣)
 * - 網頁重新整理:停在原本的頁面
 * - 網頁整個關掉(關分頁或關瀏覽器)再打開:回首頁
 *
 * 網頁版用 sessionStorage 判斷:它在重新整理時會保留,關掉分頁就清空。
 * 打開網頁時沒有這個標記,代表是「新開啟」,就把網址改回首頁再讓路由讀取。
 */
const KEY = 'himore-visit-poc/tab-open';
const ROUTE_ROOTS = ['home', 'customers', 'me', 'customer', 'visit', 'record', 'admin', 'login', 'onboarding', 'pending'];

let freshDeepOpen = false;
let freshOpen = Platform.OS !== 'web'; // App:每次冷啟動都是新開啟;網頁:由下方判斷

/** 啟動時執行一次:判斷這次是不是「新開啟網頁、而且網址停在內頁」 */
export function applyWebOpenRule(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  let fresh = true;
  try {
    fresh = !window.sessionStorage.getItem(KEY);
    window.sessionStorage.setItem(KEY, '1');
  } catch {
    return; // 無法使用 sessionStorage(例如無痕模式限制)時維持原本行為
  }
  freshOpen = fresh;
  if (!fresh) return; // 重新整理:停在原頁
  const parts = window.location.pathname.split('/').filter(Boolean);
  // GitHub Pages 網址前面有專案名稱(例如 /himore-visit-app/customer/c_hs),要略過
  const base = parts.length && !ROUTE_ROOTS.includes(parts[0]) ? 1 : 0;
  freshDeepOpen = parts.length > base;
}

/** 新開啟網頁且停在內頁時回傳 true(只會回傳一次),由最外層導回入口頁 */
export function takeFreshDeepOpen(): boolean {
  const v = freshDeepOpen;
  freshDeepOpen = false;
  return v;
}

/** 這次是不是「新開啟」(App 冷啟動,或網頁關掉後重新打開);重新整理、從背景切回來都不是 */
export function isFreshOpen(): boolean {
  return freshOpen;
}
