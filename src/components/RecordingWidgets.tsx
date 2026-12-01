import React, { useEffect, useState } from 'react';
import { Animated, Easing, Image, Platform, Pressable, View } from 'react-native';
import { FLOW, LIST } from '../assets';
import { C, T } from '../theme';
import { Txt } from './ui';
import { Capsule3 } from './GlassFrame';
import { fmtClock } from '../lib/util';

const NATIVE = Platform.OS !== 'web';

/** 計時器:玻璃膠囊框+紅點(錄音中會閃)+時間 */
export function TimerFrame({ ms, width = 230, active = false }: { ms: number; width?: number; active?: boolean }) {
  const [blink] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (!active) {
      blink.setValue(1);
      return;
    }
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(blink, { toValue: 0.25, duration: 600, useNativeDriver: NATIVE }),
        Animated.timing(blink, { toValue: 1, duration: 600, useNativeDriver: NATIVE }),
      ]),
    );
    a.start();
    return () => a.stop();
  }, [active, blink]);
  return (
    <View style={{ width, height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
      <Capsule3 l={LIST.fieldL} m={LIST.fieldM} r={LIST.fieldR} cap={54 * (104 / 168)} />
      <Animated.View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: '#FF3B30', opacity: blink, shadowColor: '#FF3B30', shadowOpacity: 0.8, shadowRadius: 6 }} />
      <Txt size={T.h1} weight="800" style={{ fontVariant: ['tabular-nums'], letterSpacing: 2 }}>
        {fmtClock(ms)}
      </Txt>
    </View>
  );
}

/** 聲波:程式畫的青色直條,錄音中依音量起伏;待機時是靜止的淡聲波 */
const BARS = [0.2, 0.32, 0.5, 0.3, 0.22, 0.45, 0.7, 0.9, 1, 0.75, 0.5, 0.65, 0.95, 0.8, 0.55, 0.35, 0.6, 0.85, 0.6, 0.4, 0.28, 0.42, 0.3, 0.2];
export function Waveform({ active, level, width = 300 }: { active: boolean; level: number; width?: number }) {
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!active) return;
    const a = Animated.loop(Animated.timing(t, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: NATIVE }));
    a.start();
    return () => a.stop();
  }, [active, t]);
  const H = 72;
  const amp = active ? 0.35 + Math.min(1, level) * 0.65 : 0.35;
  const gap = width / BARS.length;
  return (
    <View style={{ width, height: H, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 12 }}>
      {BARS.map((b, i) => {
        const h = Math.max(6, H * b * amp);
        const wobble = active
          ? t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, i % 2 ? 0.55 : 1.25, 1] })
          : 1;
        return (
          <Animated.View
            key={i}
            style={{
              width: Math.max(3, gap * 0.38),
              height: h,
              borderRadius: 3,
              backgroundColor: active ? '#2FF0F0' : 'rgba(47,224,210,0.55)',
              shadowColor: '#00E5FF',
              shadowOpacity: active ? 0.9 : 0.4,
              shadowRadius: 6,
              transform: [{ scaleY: wobble }],
            }}
          />
        );
      })}
    </View>
  );
}

/** 錄音主按鈕:待錄(麥克風)/錄音中(停止方塊)/暫停(繼續);外圍兩圈光環,錄音中會呼吸 */
export function RecordButton({ state, onPress, size = 130 }: { state: 'idle' | 'recording' | 'paused' | 'locked'; onPress?: () => void; size?: number }) {
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (state !== 'recording') {
      pulse.setValue(0);
      return;
    }
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
        Animated.timing(pulse, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
      ]),
    );
    a.start();
    return () => a.stop();
  }, [state, pulse]);
  const src = state === 'recording' ? FLOW.recBtnOn : state === 'paused' ? FLOW.recBtnResume : FLOW.recBtn;
  const ring = (k: number) => ({
    position: 'absolute' as const,
    width: size * k,
    height: size * k,
    borderRadius: (size * k) / 2,
    borderWidth: 1.2,
    borderColor: 'rgba(0,229,255,0.35)',
    opacity: state === 'recording' ? pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }) : 0.55,
    transform: [{ scale: state === 'recording' ? pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] }) : 1 }],
  });
  return (
    <View style={{ width: size * 1.6, height: size * 1.6, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={ring(1.58)} />
      <Animated.View style={ring(1.3)} />
      <Pressable
        onPress={onPress}
        disabled={state === 'locked'}
        accessibilityRole="button"
        accessibilityLabel={state === 'recording' ? '停止錄音' : state === 'paused' ? '繼續錄音' : '開始錄音'}
        style={({ pressed }) => [{ opacity: state === 'locked' ? 0.4 : pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.96 : 1 }] }]}
      >
        {/* 三張圖都先放好,切換時不閃 */}
        <View style={{ width: size, height: size }}>
          {[FLOW.recBtn, FLOW.recBtnOn, FLOW.recBtnResume].map((x, i) => (
            <Image key={i} source={x} style={{ position: 'absolute', width: size, height: size, opacity: x === src ? 1 : 0 }} />
          ))}
        </View>
      </Pressable>
    </View>
  );
}

export const recColors = { mark: C.yellow };
