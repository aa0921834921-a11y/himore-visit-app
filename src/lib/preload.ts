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
  if (Platform.OS === 'web') warmImageCache(ids);
  Promise.all(assets.map((a) => a.downloadAsync().catch(() => a)))
    .then(() => {
      // 網頁版:下載後再讓瀏覽器先解碼,第一次顯示時就不用等
      if (Platform.OS === 'web') {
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
