import { Asset } from 'expo-asset';
import { Image as XImage } from 'expo-image';
import { Platform } from 'react-native';
import * as A from '../assets';
import { warmImageCache } from './webImageCache';

/**
 * App 一打開(開場動畫播放的同時)就把所有介面圖片先載入並解碼好,
 * 之後切換頁面、打開面板時圖片已在記憶體裡,不會「頓一下」才出現。
 */
function collect(v: unknown, out: Set<number | string>) {
  if (typeof v === 'number') out.add(v);
  else if (typeof v === 'string' && /^(https?:|\/|data:)/.test(v)) out.add(v);
  else if (Array.isArray(v)) v.forEach((x) => collect(x, out));
  else if (v && typeof v === 'object') Object.values(v as Record<string, unknown>).forEach((x) => collect(x, out));
}

/** 手機瀏覽器(iPhone Safari、Android Chrome):記憶體比電腦少很多 */
function mobileWeb(): boolean {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return false;
  return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
}

let started = false;
export function preloadUiImages() {
  if (started) return;
  started = true;
  const set = new Set<number | string>();
  Object.values(A).forEach((v) => collect(v, set));
  // 只取圖片模組(比例等數字不是圖片,會被略過)
  const assets: Asset[] = [];
  const ids: number[] = [];
  for (const x of set) {
    if (typeof x !== 'number' || !Number.isInteger(x)) continue;
    ids.push(x);
    try {
      assets.push(Asset.fromModule(x));
    } catch {
      // 不是圖片模組
    }
  }
  // 網頁版:登記進 <Image> 的已載入清單,頁面出現時圖片跟文字同時顯示
  // 手機瀏覽器不預先解碼:全部介面圖片解碼後約 100MB 以上,iPhone Safari 打開「選檔案」時
  // 會因記憶體不足把網頁重新載入(畫面閃白、退回上一步)。手機只先下載到快取,顯示時再解碼。
  const mobile = mobileWeb();
  if (Platform.OS === 'web' && !mobile) warmImageCache(ids);
  Promise.all(assets.map((a) => a.downloadAsync().catch(() => a)))
    .then(() => {
      // 網頁版:下載後再讓瀏覽器先解碼,第一次顯示時就不用等
      if (Platform.OS === 'web' && !mobile) {
        const uris = assets.map((a) => a.localUri || a.uri).filter(Boolean) as string[];
        XImage.prefetch(uris, 'memory-disk').catch(() => {});
        for (const u of uris) {
          const img = new window.Image();
          img.src = u;
          img.decode?.().catch(() => {});
        }
      }
    })
    .catch(() => {});
}
