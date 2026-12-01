import React, { useLayoutEffect, useRef, useState } from 'react';
import { Image, ImageSourcePropType, PixelRatio, Platform, Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Asset } from 'expo-asset';
import { FRAME, FRAME_FULL } from '../assets';

// 玻璃框:GPT 畫的卡片框切成九宮格,四角固定大小、四邊與中間依卡片大小伸縮。
// 每一塊的位置都對齊螢幕像素,放大看也不會出現接縫。
// 框圖外圍有一圈青色光暈(glow),元件用負 margin 把光暈推到原本版面外,卡片「看得到的邊」仍對齊版面。

type Kind = keyof typeof FRAME;
const SPEC: Record<Kind, { corner: number; glowX: number; glowY: number; radius: number }> = {
  big: { corner: 34.7, glowX: 7.5, glowY: 9.3, radius: 20 }, // 今日拜訪等大卡片
  mini: { corner: 32, glowX: 8.8, glowY: 9, radius: 18 }, // 待確認、上傳狀態
  row: { corner: 36.45, glowX: 14.3, glowY: 15.4, radius: 16 }, // 清單列(今日待辦)
  rowOn: { corner: 36.45, glowX: 5.1, glowY: 8.1, radius: 18 }, // 選中的清單列(橘色)
};

/** 對齊到螢幕實際像素,相鄰小圖剛好接在一起(不留縫、也不重疊) */
const px = (v: number) => PixelRatio.roundToNearestPixel(v);

/** 網頁版:整張框圖用 CSS border-image 九宮格伸縮,由瀏覽器一次畫完,不會有拼接細線 */
function WebFrame({ kind, c }: { kind: Kind; c: number }) {
  const ref = useRef<unknown>(null);
  useLayoutEffect(() => {
    const el = ref.current as unknown as HTMLElement | null;
    if (!el || !el.style) return;
    const f = FRAME_FULL[kind];
    let uri = '';
    try {
      uri = Asset.fromModule(f.src).uri;
    } catch {
      uri = typeof f.src === 'string' ? f.src : (f.src as { uri?: string })?.uri || '';
    }
    const st = el.style as CSSStyleDeclaration & Record<string, string>;
    st.boxSizing = 'border-box';
    st.borderStyle = 'solid';
    st.borderColor = 'transparent';
    st.borderWidth = `${c}px`;
    st.borderImageSource = `url("${uri}")`;
    st.borderImageSlice = `${f.slice} fill`;
    st.borderImageWidth = `${c}px`;
    st.borderImageRepeat = 'stretch';
  }, [kind, c]);
  return <View ref={ref as never} style={StyleSheet.absoluteFill} pointerEvents="none" />;
}

function Slices({ src, c }: { src: Record<string, ImageSourcePropType>; c: number }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const k = px(c);
  const W = size ? px(size.w) : 0;
  const H = size ? px(size.h) : 0;
  const mw = Math.max(0, W - 2 * k);
  const mh = Math.max(0, H - 2 * k);
  const at = (key: string, left: number, top: number, width: number, height: number) => (
    <Image key={key} source={src[key]} style={{ position: 'absolute', left, top, width, height }} resizeMode="stretch" />
  );
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {!size ? (
        // 第一次畫面:還沒量到大小,先用彈性排版顯示,避免框先消失一下
        <>
          <View style={{ flexDirection: 'row', height: k }}>
            <Image source={src.tl} style={{ width: k, height: k }} resizeMode="stretch" />
            <Image source={src.t} style={{ flex: 1, height: k }} resizeMode="stretch" />
            <Image source={src.tr} style={{ width: k, height: k }} resizeMode="stretch" />
          </View>
          <View style={{ flexDirection: 'row', flex: 1 }}>
            <Image source={src.l} style={{ width: k, height: '100%' }} resizeMode="stretch" />
            <Image source={src.c} style={{ flex: 1, height: '100%' }} resizeMode="stretch" />
            <Image source={src.r} style={{ width: k, height: '100%' }} resizeMode="stretch" />
          </View>
          <View style={{ flexDirection: 'row', height: k }}>
            <Image source={src.bl} style={{ width: k, height: k }} resizeMode="stretch" />
            <Image source={src.b} style={{ flex: 1, height: k }} resizeMode="stretch" />
            <Image source={src.br} style={{ width: k, height: k }} resizeMode="stretch" />
          </View>
        </>
      ) : null}
      {size
        ? [
            at('tl', 0, 0, k, k),
            at('t', k, 0, mw, k),
            at('tr', k + mw, 0, k, k),
            at('l', 0, k, k, mh),
            at('c', k, k, mw, mh),
            at('r', k + mw, k, k, mh),
            at('bl', 0, k + mh, k, k),
            at('b', k, k + mh, mw, k),
            at('br', k + mw, k + mh, k, k),
          ]
        : null}
    </View>
  );
}

/** 三段拼接的膠囊底圖(左端/中段/右端),同樣對齊像素不留縫 */
export function Capsule3({ l, m, r, cap }: { l: ImageSourcePropType; m: ImageSourcePropType; r: ImageSourcePropType; cap: number }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const W = size ? px(size.w) : 0;
  const H = size ? px(size.h) : 0;
  // 按鈕很窄時,兩端各最多佔一半,不會互相重疊
  const k = size ? Math.min(px(cap), px(W / 2)) : cap;
  const mw = Math.max(0, W - 2 * k);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {!size ? (
        <View style={{ flex: 1, flexDirection: 'row' }}>
          <Image source={l} style={{ width: cap, height: '100%' }} resizeMode="stretch" />
          <Image source={m} style={{ flex: 1, height: '100%' }} resizeMode="stretch" />
          <Image source={r} style={{ width: cap, height: '100%' }} resizeMode="stretch" />
        </View>
      ) : null}
      {size ? (
        <>
          <Image source={l} style={{ position: 'absolute', left: 0, top: 0, width: k, height: H }} resizeMode="stretch" />
          <Image source={m} style={{ position: 'absolute', left: k, top: 0, width: mw, height: H }} resizeMode="stretch" />
          <Image source={r} style={{ position: 'absolute', left: k + mw, top: 0, width: k, height: H }} resizeMode="stretch" />
        </>
      ) : null}
    </View>
  );
}

export function GlassFrame({
  kind = 'big',
  children,
  style,
  padding = 16,
  onPress,
  overlay,
}: {
  kind?: Kind;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  padding?: number;
  onPress?: () => void;
  /** 疊在框內、內容下方的裝飾(例如角落光暈),會被裁切在卡片圓角內 */
  overlay?: React.ReactNode;
}) {
  const sp = SPEC[kind];
  const box: ViewStyle = {
    marginHorizontal: -sp.glowX,
    marginVertical: -sp.glowY,
    paddingHorizontal: sp.glowX + padding,
    paddingVertical: sp.glowY + padding,
    minHeight: sp.corner * 2,
  };
  const inner = (
    <>
      {Platform.OS === 'web' ? <WebFrame kind={kind} c={sp.corner} /> : <Slices src={FRAME[kind]} c={sp.corner} />}
      {overlay ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: sp.glowX + 1, right: sp.glowX + 1, top: sp.glowY + 1, bottom: sp.glowY + 1, borderRadius: sp.radius, overflow: 'hidden' }}>
          {overlay}
        </View>
      ) : null}
      {children}
    </>
  );
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [box, style, pressed && { opacity: 0.85, transform: [{ scale: 0.985 }] }]}>
        {inner}
      </Pressable>
    );
  }
  return <View style={[box, style]}>{inner}</View>;
}
