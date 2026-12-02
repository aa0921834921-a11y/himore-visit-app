import React, { useContext } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BG, RUI } from '../assets';
import { C, MAX_PHONE_WIDTH, SP, T } from '../theme';
import { goBack } from '../lib/nav';
import { Txt } from './ui';
import { TabSpace } from './tabSpace';

type BgKey = keyof typeof BG;

/** 手機畫面外框:背景圖(G 類)、安全區域、網頁版置中為手機寬度 */
export function Screen({
  children,
  bg = 'base',
  scroll = true,
  header,
  footer,
  contentStyle,
  padded = true,
  bottomInset = true,
  overlay,
}: {
  children: React.ReactNode;
  bg?: BgKey;
  scroll?: boolean;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  padded?: boolean;
  bottomInset?: boolean;
  /** 浮在畫面上的元件(例如 AI 助理按鈕),會拿到底部要讓出的高度 */
  overlay?: (bottom: number) => React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const tabSpace = useContext(TabSpace); // 在分頁裡時,底部要讓出浮動導覽列的空間
  const pad: ViewStyle = padded ? { paddingHorizontal: SP.lg } : {};
  return (
    <View style={styles.root}>
      <View style={styles.frame}>
        {/* 背景圖固定填滿畫面(網頁版 ImageBackground 會用圖片原始高度,背景被放大錯位,所以改用絕對定位的 Image) */}
        <Image source={BG[bg]} style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]} resizeMode="cover" />
        <View style={{ height: insets.top }} />
        {header}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {scroll ? (
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={[pad, { paddingBottom: (footer ? SP.lg : SP.xxl + (bottomInset ? insets.bottom : 0)) + (footer ? 0 : tabSpace) }, contentStyle]}
              keyboardShouldPersistTaps="handled"
            >
              {children}
            </ScrollView>
          ) : (
            <View style={[{ flex: 1, paddingBottom: footer ? 0 : tabSpace }, pad, contentStyle]}>{children}</View>
          )}
          {footer ? <View style={[styles.footer, { paddingBottom: (tabSpace ? tabSpace : bottomInset ? insets.bottom : 0) + SP.md }]}>{footer}</View> : null}
        </KeyboardAvoidingView>
        {overlay ? overlay(tabSpace || (bottomInset ? insets.bottom : 0)) : null}
      </View>
    </View>
  );
}

/** 頁首列(A-10):左返回、中標題、右側動作 */
export function Header({ title, onBack, right, back = true, sub }: { title: string; onBack?: () => void; right?: React.ReactNode; back?: boolean; sub?: string }) {
  return (
    <View style={styles.header}>
      <View style={styles.side}>
        {back ? (
          <Pressable onPress={onBack || (() => goBack())} accessibilityRole="button" accessibilityLabel="返回" hitSlop={8}>
            {({ pressed }) => <Image source={RUI.back} style={{ width: 40, height: 40, opacity: pressed ? 0.7 : 1 }} />}
          </Pressable>
        ) : null}
      </View>
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Txt size={T.h2} weight="800" numberOfLines={1} style={{ letterSpacing: 2 }}>
          {title}
        </Txt>
        {/* 標題下方的橘色光線 */}
        <Image source={RUI.titleGlow} style={{ width: 200, height: 14, marginTop: -2 }} resizeMode="stretch" />
        {sub ? (
          <Txt size={T.tiny} color={C.text2} numberOfLines={1}>
            {sub}
          </Txt>
        ) : null}
      </View>
      <View style={[styles.side, { alignItems: 'flex-end' }]}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#03090C', alignItems: 'center' },
  frame: { flex: 1, width: '100%', maxWidth: Platform.OS === 'web' ? MAX_PHONE_WIDTH : undefined, backgroundColor: C.bg, overflow: 'hidden' },
  header: {
    height: 62,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  side: { width: 64, justifyContent: 'center' },
  footer: {
    paddingHorizontal: SP.lg,
    paddingTop: SP.md,
    gap: SP.sm,
  },
});
