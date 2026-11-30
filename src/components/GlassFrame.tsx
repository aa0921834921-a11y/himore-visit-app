import React from 'react';
import { Image, ImageSourcePropType, ImageStyle, Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { FRAME } from '../assets';

// 玻璃框:GPT 畫的卡片框切成九宮格,四角固定大小、四邊與中間依卡片大小伸縮。
// 框圖外圍有一圈青色光暈(glow),元件用負 margin 把光暈推到原本版面外,卡片「看得到的邊」仍對齊版面。

type Kind = keyof typeof FRAME;
const SPEC: Record<Kind, { corner: number; glowX: number; glowY: number; radius: number }> = {
  big: { corner: 34.7, glowX: 7.5, glowY: 9.3, radius: 20 }, // 今日拜訪等大卡片
  mini: { corner: 32, glowX: 8.8, glowY: 9, radius: 18 }, // 待確認、上傳狀態
  row: { corner: 36.45, glowX: 14.3, glowY: 15.4, radius: 16 }, // 清單列(今日待辦)
  rowOn: { corner: 36.45, glowX: 5.1, glowY: 8.1, radius: 18 }, // 選中的清單列(橘色)
};

function Slices({ src, c }: { src: Record<string, ImageSourcePropType>; c: number }) {
  const img = (k: string, st: ImageStyle) => <Image source={src[k]} style={st} resizeMode="stretch" />;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={{ flexDirection: 'row', height: c }}>
        {img('tl', { width: c, height: c })}
        {img('t', { flex: 1, height: c })}
        {img('tr', { width: c, height: c })}
      </View>
      <View style={{ flexDirection: 'row', flex: 1 }}>
        {img('l', { width: c, height: '100%' })}
        {img('c', { flex: 1, height: '100%' })}
        {img('r', { width: c, height: '100%' })}
      </View>
      <View style={{ flexDirection: 'row', height: c }}>
        {img('bl', { width: c, height: c })}
        {img('b', { flex: 1, height: c })}
        {img('br', { width: c, height: c })}
      </View>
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
      <Slices src={FRAME[kind]} c={sp.corner} />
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
