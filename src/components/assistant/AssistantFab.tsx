import React, { useEffect, useState } from 'react';
import { Animated, Easing, Image, Pressable, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { Txt } from '../ui';
import { NineImage } from '../NineImage';
import { AI } from '../../assets';
import { T } from '../../theme';

const SEEN_KEY = 'himore.assistant.seen';
let seenCache: boolean | null = null;

/** 打開過 AI 助理就不再顯示提示框(記在這台裝置上) */
export function markAssistantSeen() {
  seenCache = true;
  AsyncStorage.setItem(SEEN_KEY, '1').catch(() => {});
}

/**
 * 首頁右下角的 AI 助理入口(光球):平常有很輕的呼吸光暈,按下時縮小變亮
 * 第一次使用前,左邊顯示提示框「問我拜訪紀錄、週報、匯出檔案」
 */
export function AssistantFab({ bottom }: { bottom: number }) {
  const [breath] = useState(() => new Animated.Value(0));
  const [press] = useState(() => new Animated.Value(0));
  const [seen, setSeen] = useState<boolean>(seenCache ?? true);
  useEffect(() => {
    if (seenCache !== null) return;
    AsyncStorage.getItem(SEEN_KEY)
      .then((v) => {
        seenCache = v === '1';
        setSeen(seenCache);
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breath, { toValue: 1, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breath, { toValue: 0, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [breath]);
  const open = () => {
    markAssistantSeen();
    setSeen(true);
    router.push('/assistant');
  };
  const to = (v: number) => Animated.spring(press, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 6 }).start();
  const scale = Animated.multiply(breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] }), press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.88] }));
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: bottom + 10 }]}>
      {!seen ? (
        <Pressable onPress={open} accessibilityRole="button" style={styles.tip}>
          {/* 提示膠囊(GPT 素材 D-1):左右拉長,右端尖角指向光球 */}
          <NineImage src={AI.tip} slice={[0, 100, 0, 58]} width={[0, 38, 0, 22]} />
          <Txt size={T.small} weight="700" color="#E6FAFC" numberOfLines={1}>
            問我拜訪紀錄、週報、匯出檔案
          </Txt>
        </Pressable>
      ) : null}
      <Pressable onPress={open} onPressIn={() => to(1)} onPressOut={() => to(0)} accessibilityRole="button" accessibilityLabel="AI 助理" hitSlop={6}>
        <Animated.View style={{ transform: [{ scale }] }}>
          <Animated.View style={[styles.halo, { opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.6] }) }]} />
          <Image source={AI.orb} style={styles.orb} />
          {/* 光球上的「AI」字樣:讓第一次看到的人知道這是 AI 助理 */}
          <View pointerEvents="none" style={styles.label}>
            <Txt size={15} weight="700" color={LABEL_COLOR} style={styles.labelTxt}>
              AI
            </Txt>
          </View>
          <Animated.View pointerEvents="none" style={[styles.flash, { opacity: press.interpolate({ inputRange: [0, 1], outputRange: [0, 0.35] }) }]} />
        </Animated.View>
      </Pressable>
    </View>
  );
}

const SIZE = 66;
/** 「AI」字樣:半透明灰白,看得到後面的光球(要更淡改小最後的 0.42,更明顯改大) */
const LABEL_COLOR = 'rgba(220,235,240,0.42)';
const styles = StyleSheet.create({
  wrap: { position: 'absolute', right: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  orb: { width: SIZE, height: SIZE },
  halo: {
    position: 'absolute',
    left: 6,
    top: 6,
    width: SIZE - 12,
    height: SIZE - 12,
    borderRadius: SIZE,
    backgroundColor: 'rgba(0,229,255,0.35)',
    shadowColor: '#00E5FF',
    shadowOpacity: 0.9,
    shadowRadius: 14,
  },
  flash: { position: 'absolute', left: 8, top: 8, width: SIZE - 16, height: SIZE - 16, borderRadius: SIZE, backgroundColor: '#FFFFFF' },
  label: { position: 'absolute', left: 0, top: 0, width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  labelTxt: { lineHeight: 19, letterSpacing: 1.5, textShadowColor: 'rgba(0,229,255,0.35)', textShadowRadius: 5, textShadowOffset: { width: 0, height: 0 } },
  tip: { height: 40, justifyContent: 'center', paddingLeft: 18, paddingRight: 30, marginRight: -2 },
});
