import { Image, PixelRatio } from 'react-native';

// 網頁版的 <Image> 自己有一份「已載入」清單:不在清單裡的圖,每次畫面出現都要重新載入+解碼,
// 會比文字晚 0.5~1 秒才出來。這裡把所有介面圖片用 <Image> 同一套機制預先載入,登記進清單,
// 之後任何頁面一出現圖片就直接顯示。

/* eslint-disable @typescript-eslint/no-require-imports */
// 清單預設只記 256 張,介面圖片比這多,放大避免舊的被擠掉(ESM、CJS 兩份都設)
for (const load of [() => require('react-native-web/dist/modules/ImageLoader'), () => require('react-native-web/dist/cjs/modules/ImageLoader')]) {
  try {
    const m = load();
    const C = m.ImageUriCache || m.default?.ImageUriCache;
    if (C) C._maximumEntries = 5000;
  } catch {
    // 忽略
  }
}
/* eslint-enable @typescript-eslint/no-require-imports */

type RegAsset = { httpServerLocation: string; name: string; type: string; scales: number[] };

/** 跟 react-native-web <Image> 一樣的方式算出圖片網址(要完全相同才對得上清單) */
function uriOf(id: number): string | null {
  const reg = (globalThis as unknown as Record<symbol, RegAsset[]>)[Symbol.for('react-native-web.AssetRegistry')];
  const a = reg?.[id - 1];
  if (!a) return null;
  let scale = a.scales[0];
  if (a.scales.length > 1) {
    const pref = PixelRatio.get();
    scale = a.scales.reduce((p, c) => (Math.abs(c - pref) < Math.abs(p - pref) ? c : p));
  }
  return `${a.httpServerLocation}/${a.name}${scale !== 1 ? `@${scale}x` : ''}.${a.type}`;
}

export function warmImageCache(ids: number[]) {
  // 同時最多 6 張,依序載入
  const uris = ids.map(uriOf).filter((u): u is string => !!u);
  let i = 0;
  const next = (): Promise<void> | void => {
    const u = uris[i++];
    if (!u) return;
    return Image.prefetch(u)
      .catch(() => {})
      .then(next);
  };
  for (let k = 0; k < 6; k++) next();
}
