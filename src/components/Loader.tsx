import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleProp, View, ViewStyle } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';

// 網頁版沒有原生動畫模組,用 JS 驅動才會持續循環
const NATIVE = Platform.OS !== 'web';

/**
 * 資料讀取動畫:深青色的環,上面有電路刻痕,一段發亮的青色弧線順時針旋轉。
 * 用向量繪製(不是 GIF),任何尺寸都清晰,Android／iPhone／網頁都能順暢播放。
 *
 * size:外徑(px);thickness:環的粗細,預設為外徑的 13%;children:放在環中間的內容(例如圖示)
 */
export function Loader({ size = 40, thickness, speed = 1100, style, children }: { size?: number; thickness?: number; speed?: number; style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  const [spin] = useState(() => new Animated.Value(0));
  const [pulse] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const a = Animated.loop(Animated.timing(spin, { toValue: 1, duration: speed, easing: Easing.linear, useNativeDriver: NATIVE }));
    const b = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: speed * 0.9, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
        Animated.timing(pulse, { toValue: 0, duration: speed * 0.9, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
      ]),
    );
    a.start();
    b.start();
    return () => {
      a.stop();
      b.stop();
    };
  }, [spin, pulse, speed]);

  const sw = thickness ?? Math.max(3, Math.round(size * 0.13));
  const r = (size - sw * 1.5) / 2; // 外圈光暈比環粗,預留空間避免被切掉
  const c = size / 2;
  const circ = 2 * Math.PI * r;
  const arc = circ * 0.27; // 亮弧約佔四分之一圈
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const glow = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] });

  // 電路刻痕:環上幾個小折線,讓環看起來像科技零件(尺寸太小時省略)
  const notches = size >= 28 ? [20, 95, 160, 235, 300] : [];
  const notch = (deg: number) => {
    const t = (deg * Math.PI) / 180;
    const p = (rr: number, dt = 0) => `${(c + rr * Math.cos(t + dt)).toFixed(2)},${(c + rr * Math.sin(t + dt)).toFixed(2)}`;
    const d = 0.09;
    return `M${p(r + sw * 0.32)} L${p(r, d)} L${p(r - sw * 0.32, d)}`;
  };

  return (
    <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]} accessibilityRole="progressbar" accessibilityLabel="讀取中">
      {/* 底環(不轉) */}
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Defs>
          <LinearGradient id="ldTrack" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#0E5662" />
            <Stop offset="1" stopColor="#06303A" />
          </LinearGradient>
        </Defs>
        <Circle cx={c} cy={c} r={r} stroke="url(#ldTrack)" strokeWidth={sw} fill="none" />
        <Circle cx={c} cy={c} r={r + sw / 2 - 0.5} stroke="rgba(0,214,198,0.18)" strokeWidth={1} fill="none" />
        <Circle cx={c} cy={c} r={r - sw / 2 + 0.5} stroke="rgba(0,0,0,0.35)" strokeWidth={1} fill="none" />
        {notches.map((deg) => (
          <Path key={deg} d={notch(deg)} stroke="rgba(0,214,198,0.35)" strokeWidth={Math.max(1, sw * 0.12)} fill="none" strokeLinecap="round" />
        ))}
      </Svg>

      {/* 發亮的弧(旋轉):外層光暈+主弧+中心亮線 */}
      <Animated.View style={{ position: 'absolute', width: size, height: size, transform: [{ rotate }] }}>
        <Svg width={size} height={size}>
          <Defs>
            <LinearGradient id="ldArc" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#00D6C6" stopOpacity="0" />
              <Stop offset="0.55" stopColor="#00E5FF" stopOpacity="0.85" />
              <Stop offset="1" stopColor="#7DFBFF" stopOpacity="1" />
            </LinearGradient>
          </Defs>
          <G rotation={-90} origin={`${c}, ${c}`}>
            <Circle cx={c} cy={c} r={r} stroke="#00E5FF" strokeOpacity={0.14} strokeWidth={sw * 1.5} fill="none" strokeDasharray={`${arc} ${circ}`} strokeLinecap="round" />
            <Circle cx={c} cy={c} r={r} stroke="url(#ldArc)" strokeWidth={sw} fill="none" strokeDasharray={`${arc} ${circ}`} strokeLinecap="round" />
            <Circle
              cx={c}
              cy={c}
              r={r}
              stroke="#E8FFFF"
              strokeOpacity={0.85}
              strokeWidth={Math.max(1, sw * 0.28)}
              fill="none"
              strokeDasharray={`${arc * 0.55} ${circ}`}
              strokeDashoffset={-arc * 0.4}
              strokeLinecap="round"
            />
          </G>
        </Svg>
      </Animated.View>

      {/* 中間內容(例如 AI 圖示),會隨亮度呼吸 */}
      {children ? <Animated.View style={{ opacity: glow }}>{children}</Animated.View> : null}
    </View>
  );
}

/** 整頁讀取:置中的大動畫加一行說明 */
export function PageLoader({ text = '讀取中…' }: { text?: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 }}>
      <Loader size={72} />
      <Animated.Text style={{ color: '#A9B8BE', fontSize: 14 }}>{text}</Animated.Text>
    </View>
  );
}
