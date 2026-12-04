import React from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { RUI, SCHED } from '../assets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, MAX_PHONE_WIDTH, R, SP, T } from '../theme';
import { IconButton, Txt } from './ui';
import { Layer } from './Layer';

/** 底部彈出卡(D-007):上方圓角、頂部握把 */
export function Sheet({
  visible,
  onClose,
  title,
  children,
  footer,
  maxHeight = '86%',
  center = false,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxHeight?: `${number}%`;
  /** 標題置中+橘色底線+右上圓形 ✕(GPT 設計稿樣式) */
  center?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Layer visible={visible} animation="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.wrap} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="關閉" />
        <View style={[styles.sheet, { maxHeight, paddingBottom: insets.bottom + SP.md }]}>
          <View style={styles.handle} />
          {title && center ? (
            <View style={styles.centerTitle}>
              <Txt size={T.h2} weight="800" center>
                {title}
              </Txt>
              <Image source={RUI.titleGlow} style={styles.titleGlow} resizeMode="stretch" />
              <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="關閉" style={styles.closeBtn}>
                <Image source={SCHED.close} style={{ width: 36, height: 36 }} />
              </Pressable>
            </View>
          ) : title ? (
            <View style={styles.titleRow}>
              <Txt size={T.h3} weight="700" style={{ flex: 1 }}>
                {title}
              </Txt>
              <IconButton name="back" onPress={onClose} label="關閉" style={{ transform: [{ rotate: '-90deg' }] }} />
            </View>
          ) : null}
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: SP.lg, paddingBottom: SP.md }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer ? <View style={{ paddingHorizontal: SP.lg, paddingTop: SP.sm, gap: SP.sm }}>{footer}</View> : null}
        </View>
      </KeyboardAvoidingView>
    </Layer>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: C.overlay },
  sheet: {
    width: '100%',
    maxWidth: Platform.OS === 'web' ? MAX_PHONE_WIDTH : undefined,
    backgroundColor: '#0A2029',
    borderTopLeftRadius: R.xl + 6,
    borderTopRightRadius: R.xl + 6,
    borderWidth: 1.5,
    borderBottomWidth: 0,
    borderColor: 'rgba(0,229,255,0.45)',
    shadowColor: '#00E5FF',
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -2 },
    elevation: 12,
    paddingTop: SP.sm,
  },
  handle: { alignSelf: 'center', width: 52, height: 5, borderRadius: 3, backgroundColor: 'rgba(0,229,255,0.55)', marginBottom: SP.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: SP.lg, paddingRight: SP.xs, marginBottom: SP.xs },
  centerTitle: { alignItems: 'center', paddingHorizontal: 56, marginBottom: SP.md },
  titleGlow: { width: 220, height: 10, marginTop: 4 },
  closeBtn: { position: 'absolute', right: SP.md, top: -2 },
});
