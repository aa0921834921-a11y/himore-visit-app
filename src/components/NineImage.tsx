import React, { useLayoutEffect, useRef, useState } from 'react';
import { Image, ImageSourcePropType, Platform, StyleSheet, View } from 'react-native';
import { Asset } from 'expo-asset';

type Sides = number | [number, number, number, number]; // 上、右、下、左
const four = (x: Sides): [number, number, number, number] => (Array.isArray(x) ? x : [x, x, x, x]);

/**
 * 一整張外框圖當九宮格伸縮(四個角不變形)
 * - 網頁版:CSS border-image,由瀏覽器一次畫完,不會有拼接細線
 * - 手機 App:同一張圖切成九塊顯示(每塊用裁切+縮放,角不變形)
 * slice:原圖四邊切線的像素(上、右、下、左,或一個數字代表四邊相同)
 * width:顯示時四邊的寬度(pt)
 */
export function NineImage({ src, slice, width }: { src: ImageSourcePropType; slice: Sides; width: Sides }) {
  const ref = useRef<unknown>(null);
  const s4 = four(slice);
  const w4 = four(width);
  const key = `${s4.join(',')}|${w4.join(',')}`;
  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = ref.current as HTMLElement | null;
    if (!el?.style) return;
    let uri = '';
    try {
      uri = Asset.fromModule(src as number).uri;
    } catch {
      uri = (src as { uri?: string })?.uri || '';
    }
    const [st, sr, sb, sl] = key.split('|')[0].split(',');
    const ws = key
      .split('|')[1]
      .split(',')
      .map((x) => `${x}px`)
      .join(' ');
    const css = el.style;
    css.boxSizing = 'border-box';
    css.borderStyle = 'solid';
    css.borderColor = 'transparent';
    css.borderWidth = ws;
    css.borderImageSource = `url("${uri}")`;
    css.borderImageSlice = `${st} ${sr} ${sb} ${sl} fill`;
    css.borderImageWidth = ws;
    css.borderImageRepeat = 'stretch';
  }, [src, key]);
  if (Platform.OS !== 'web') return <NativeNine src={src} s4={s4} w4={w4} />;
  return <View ref={ref as never} style={StyleSheet.absoluteFill} pointerEvents="none" />;
}

/** 手機:九塊,每塊是一個裁切框,裡面放整張圖並縮放到「這一塊對應的原圖範圍」剛好填滿 */
function NativeNine({ src, s4, w4 }: { src: ImageSourcePropType; s4: [number, number, number, number]; w4: [number, number, number, number] }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const meta = Image.resolveAssetSource(src);
  const SW = meta?.width || 0;
  const SH = meta?.height || 0;
  const [t, r, b, l] = s4;
  let [wt, wr, wb, wl] = w4;
  const pieces: React.ReactNode[] = [];
  if (size && SW && SH) {
    // 框比四邊加起來還小時,等比例縮小四邊(和 CSS border-image 一樣)
    const f = Math.min(1, size.w / Math.max(1, wl + wr), size.h / Math.max(1, wt + wb));
    [wt, wr, wb, wl] = [wt * f, wr * f, wb * f, wl * f];
    const cols = [
      [0, wl, 0, l],
      [wl, size.w - wl - wr, l, SW - l - r],
      [size.w - wr, wr, SW - r, r],
    ];
    const rows = [
      [0, wt, 0, t],
      [wt, size.h - wt - wb, t, SH - t - b],
      [size.h - wb, wb, SH - b, b],
    ];
    rows.forEach(([dy, dh, sy, sh], ri) =>
      cols.forEach(([dx, dw, sx, sw], ci) => {
        if (dw <= 0 || dh <= 0 || sw <= 0 || sh <= 0) return;
        const kx = dw / sw;
        const ky = dh / sh;
        pieces.push(
          <View key={`${ri}${ci}`} style={{ position: 'absolute', left: dx, top: dy, width: dw, height: dh, overflow: 'hidden' }}>
            <Image source={src} resizeMode="stretch" style={{ position: 'absolute', left: -sx * kx, top: -sy * ky, width: SW * kx, height: SH * ky }} />
          </View>,
        );
      }),
    );
  }
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {pieces}
    </View>
  );
}
