import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { Loader } from './Loader';

// 網頁版沒有原生動畫模組,用 JS 驅動
const NATIVE = Platform.OS !== 'web';

/** 哈鏌提供的開場動畫(高清 1432×1060,WebP 動畫;字樣已換成官方 H(地球)·MORE;最後畫面停留 1.5 秒) */
const INTRO = require('../../assets/ui/intro.webp');
/** 倒影與背景用:同一段動畫,但把 Logo 和 HI·MORE 字樣去掉(避免中間和倒影各出現一次) */
const REFLECT = require('../../assets/ui/intro-reflect.webp');
const GIF_MS = 5160; // 動畫 3.66 秒 + 最後畫面停留 1.5 秒
const GIF_RATIO = 358 / 265; // 寬 / 高
const ZOOM = 1.2; // 直式畫面時放大 1.2 倍(左右各裁一點,標誌與字樣不會被切到)
const DARK = '#02080B';

// 跳過用:記住目前這次動畫的結束函式(只會有一個開場動畫)
const skipRef: { current: (() => void) | null } = { current: null };

/**
 * 開場動畫:完整播放哈鏌提供的動畫一次,播完淡出進入首頁;點一下可跳過。
 * GIF 是橫式,手機直式畫面時:原動畫放大 1.2 倍置中,上下用同一張動畫放大模糊填滿,
 * 上下是主畫面的倒影(像亮面地板與天花板),往外逐漸變暗;上方放平台名稱,下方放讀取動畫與跳過提示。
 */
export function IntroSplash({ onDone }: { onDone: () => void }) {
  const { width: W, height: H } = useWindowDimensions();
  const portrait = H > W;
  // 直式:寬度放大 1.2 倍;橫式(電腦):完整顯示在畫面內
  const bandW = portrait ? W * ZOOM : Math.min(W, H * GIF_RATIO);
  const bandH = bandW / GIF_RATIO;
  const top = (H - bandH) / 2;
  const [out] = useState(() => new Animated.Value(1));
  const [fadeIn] = useState(() => new Animated.Value(0));
  const [textIn] = useState(() => new Animated.Value(0));
  const [zoom] = useState(() => new Animated.Value(0)); // 整段緩慢推近,最後停留時畫面仍有動感

  useEffect(() => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      Animated.timing(out, { toValue: 0, duration: 600, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE }).start(() => onDone());
    };
    skipRef.current = finish;
    Animated.timing(fadeIn, { toValue: 1, duration: 200, useNativeDriver: NATIVE }).start();
    Animated.timing(zoom, { toValue: 1, duration: GIF_MS + 600, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE }).start();
    Animated.sequence([Animated.delay(1700), Animated.timing(textIn, { toValue: 1, duration: 600, useNativeDriver: NATIVE })]).start();
    const timer = setTimeout(finish, GIF_MS);
    return () => clearTimeout(timer);
  }, [out, fadeIn, textIn, zoom, onDone]);

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: out, zIndex: 999, backgroundColor: DARK }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => skipRef.current?.()} accessibilityRole="button" accessibilityLabel="跳過開場動畫">
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: fadeIn, transform: [{ scale: zoom.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }] }]}>
          {/* 背景:同一張動畫放大、模糊、壓暗,填滿畫面 */}
          <Image source={REFLECT} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={18} autoplay />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(2,10,14,0.55)' }]} />
          {portrait ? (
            <>
              {/* 上方:天花板倒影(上下翻轉、淡淡的),讓畫面延伸出去 */}
              <View style={{ position: 'absolute', left: (W - bandW) / 2, top: top - bandH, width: bandW, height: bandH, opacity: 0.18, transform: [{ scaleY: -1 }] }}>
                <Image source={REFLECT} style={StyleSheet.absoluteFill} contentFit="cover" autoplay />
              </View>
              {/* 下方:亮面地板倒影 */}
              <View style={{ position: 'absolute', left: (W - bandW) / 2, top: top + bandH, width: bandW, height: bandH, opacity: 0.42, transform: [{ scaleY: -1 }] }}>
                <Image source={REFLECT} style={StyleSheet.absoluteFill} contentFit="cover" autoplay />
              </View>
              {/* 倒影往外逐漸變暗 */}
              <LinearGradient colors={[DARK, 'rgba(2,8,11,0.92)', 'rgba(2,8,11,0.3)']} locations={[0, 0.55, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: top + 1 }} />
              <LinearGradient colors={['rgba(2,8,11,0.25)', DARK]} style={{ position: 'absolute', left: 0, right: 0, top: top + bandH - 1, bottom: 0 }} />
            </>
          ) : null}
          {/* 主畫面:原動畫放大置中 */}
          <View style={{ position: 'absolute', left: (W - bandW) / 2, top, width: bandW, height: bandH }}>
            <Image source={INTRO} style={StyleSheet.absoluteFill} contentFit="cover" autoplay />
            {portrait ? (
              <>
                <LinearGradient colors={['rgba(2,8,11,0.55)', 'rgba(2,8,11,0)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: bandH * 0.12 }} />
                <LinearGradient colors={['rgba(2,8,11,0)', 'rgba(2,8,11,0.45)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: bandH * 0.12 }} />
              </>
            ) : null}
          </View>
          {portrait ? (
            <>
              {/* 上方文字:平台名稱,動畫後半段淡入 */}
              <Animated.View style={{ position: 'absolute', left: 0, right: 0, top: top * 0.42, alignItems: 'center', opacity: textIn }}>
                <Animated.Text style={styles.kicker}>HI-MORE SALES INTELLIGENCE</Animated.Text>
                <Animated.Text style={styles.title}>智慧業務情報管理平台</Animated.Text>
                <View style={styles.rule} />
              </Animated.View>
              {/* 下方:讀取動畫與跳過提示 */}
              <View style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(28, (H - top - bandH) * 0.22), alignItems: 'center', gap: 10 }}>
                <Loader size={34} />
                <Animated.Text style={styles.hint}>點一下畫面略過</Animated.Text>
              </View>
            </>
          ) : null}
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  kicker: { color: 'rgba(0,229,255,0.75)', fontSize: 11, letterSpacing: 4, fontWeight: '700' },
  title: { color: '#E6F1F2', fontSize: 22, fontWeight: '800', letterSpacing: 4, marginTop: 8 },
  rule: { width: 56, height: 2, borderRadius: 1, backgroundColor: '#FF8A2A', marginTop: 12 },
  hint: { color: 'rgba(169,184,190,0.75)', fontSize: 12, letterSpacing: 1 },
});
