import React, { useState } from "react";
import {
  Image,
  PixelRatio,
  ImageSourcePropType,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { NAV } from "../assets";
import { TAB_BAR_H } from "./tabSpace";
import { C, MAX_PHONE_WIDTH, T } from "../theme";
import { Txt } from "./ui";
import { useAppState } from "../store/store";
import { currentUser, pendingConfirmVisits } from "../store/selectors";

// 底部導覽:首頁|客戶|記錄|待確認|我的
// 懸浮膠囊造型(玻璃質感+青色發光邊),中間拱起放記錄按鈕;選取中的分頁有橘色半透明光板和底部亮條。
// 底板是設計圖切成 5 段拼起來:左右兩端和中間拱起固定大小,兩段直的部分隨螢幕寬度伸縮,所以不會變形。

type TabBarProps = {
  state: { index: number; routes: { key: string; name: string }[] };
  navigateToTab: (routeKey: string) => void;
};

const TABS: Record<string, { label: string; on: ImageSourcePropType; off: ImageSourcePropType; slot: number }> = {
  home: { label: "首頁", on: NAV.homeOn, off: NAV.homeOff, slot: 0 },
  customers: { label: "客戶", on: NAV.customersOn, off: NAV.customersOff, slot: 1 },
  pending: { label: "待確認", on: NAV.pending, off: NAV.pending, slot: 3 },
  me: { label: "我的", on: NAV.meOn, off: NAV.meOff, slot: 4 },
};

// 底板圖的尺寸(pt,由 @3x 切圖換算)
const BAR_H = TAB_BAR_H; // 整張高度(含上方拱起與下方青色反光)
const BODY_TOP = 16.2; // 膠囊本體上緣
const BODY_H = 62; // 膠囊本體高度
const CAP_L = 213 / 3;
const CAP_R = 214 / 3;
const CENTER = 353 / 3;

const px = (v: number) => PixelRatio.roundToNearestPixel(v);
const SIDE = 10; // 膠囊左右離螢幕邊緣
const ICON = 30;
const BTN = 52; // 記錄按鈕直徑
const BTN_CY = BODY_TOP + 6; // 記錄按鈕中心的高度(往上提,下面的「記錄」字才不會壓到底座的發光圈)
const SOCKET = 62; // 按鈕底座直徑

export function TabBar({ state, navigateToTab }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  // 按下的瞬間就先切換橘色選取(不等新頁面載入完);導覽完成後以實際所在分頁為準
  const [target, setTarget] = useState<{ name: string; from: number } | null>(null);
  const raw = target && target.from === state.index ? target.name : state.routes[state.index]?.name;
  const current = raw === 'schedule' ? 'home' : raw; // 「我的行程」從首頁進入,導覽列維持首頁選中
  const go = (name: string, fn: () => void) => {
    setTarget({ name, from: state.index });
    fn();
  };
  const s = useAppState();
  const me = currentUser(s);
  const pending = me ? pendingConfirmVisits(s, me.id).length : 0;
  const active = TABS[current ?? ""]?.slot;
  const cw = width / 5;

  // 客戶圖示是扁的(三個人並排),寬度放大一些,看起來才跟其他圖示一樣大
  // 選取/未選取兩張圖都先放好(只切換顯示),切換時不用等圖片載入
  const cell = (key: string, label: string, srcOn: ImageSourcePropType, srcOff: ImageSourcePropType, on: boolean, onPress: () => void, badge = 0, wide = false) => (
    <Pressable key={key} style={styles.item} onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={badge ? `${label},${badge} 筆` : label}>
      {({ pressed }) => (
        <>
          <View style={{ transform: [{ scale: pressed ? 0.9 : 1 }] }}>
            <Image source={srcOff} style={{ width: wide ? ICON * 1.3 : ICON, height: ICON, opacity: on ? 0 : 1 }} resizeMode="contain" />
            <Image source={srcOn} style={{ position: "absolute", left: 0, top: 0, width: wide ? ICON * 1.3 : ICON, height: ICON, opacity: on ? 1 : 0 }} resizeMode="contain" />
            {badge > 0 ? (
              <View style={styles.badge}>
                <Txt size={10} weight="800" color={C.white}>
                  {badge > 99 ? "99+" : badge}
                </Txt>
              </View>
            ) : null}
          </View>
          <Txt size={T.tiny} weight={on ? "800" : "600"} color={on ? "#FFC062" : "#CFDCE0"} style={{ marginTop: 3 }}>
            {label}
          </Txt>
        </>
      )}
    </Pressable>
  );

  const tab = (name: string, badge = 0) => {
    const t = TABS[name];
    const route = state.routes.find((r) => r.name === name);
    if (!t || !route) return null;
    const on = current === name;
    return cell(name, t.label, t.on, t.off, on, () => go(name, () => navigateToTab(route.key)), badge, name === "customers");
  };
  const recordOn = current === "record";

  // 選取光板:首頁用左端圓角款、我的用右端圓角款、其他用中間款(三張都先放好,只切換顯示)
  const glowStyle = (left: number, show: boolean) => ({ position: "absolute" as const, left, top: BODY_TOP + 1, width: cw + 1, height: BODY_H - 2, opacity: show ? 1 : 0 });
  const midSlot = active === 1 || active === 3 ? active : 1;

  return (
    <View style={styles.outer}>
      <View style={[styles.frame, { paddingBottom: Math.max(insets.bottom - 8, 2) }]}>
        <View style={styles.bar} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {/* 底板(5 段拼接) */}
          {/* 每段位置對齊螢幕像素,接縫不會出現細線 */}
          {width ? (
            <View style={styles.plate} pointerEvents="none">
              {(() => {
                const W = px(width);
                const l = px(CAP_L);
                const r = px(CAP_R);
                const c = px(CENTER);
                const cx = px((W - c) / 2);
                const seg = (src: ImageSourcePropType, left: number, w: number) => (
                  <Image source={src} style={{ position: 'absolute', left, top: 0, width: Math.max(0, w), height: BAR_H }} resizeMode="stretch" />
                );
                return (
                  <>
                    {seg(NAV.barL, 0, l)}
                    {seg(NAV.barLS, l, cx - l)}
                    {seg(NAV.barC, cx, c)}
                    {seg(NAV.barRS, cx + c, W - r - cx - c)}
                    {seg(NAV.barR, W - r, r)}
                  </>
                );
              })()}
            </View>
          ) : null}
          {/* 選取中分頁的光板 */}
          {width ? (
            <>
              <Image source={NAV.glowL} pointerEvents="none" style={glowStyle(1, active === 0)} resizeMode="stretch" />
              <Image source={NAV.glowM} pointerEvents="none" style={glowStyle(cw * midSlot - 2, active === 1 || active === 3)} resizeMode="stretch" />
              <Image source={NAV.glowR} pointerEvents="none" style={glowStyle(width - cw - 1, active === 4)} resizeMode="stretch" />
            </>
          ) : null}
          {/* 記錄按鈕底座 */}
          {width ? <Image source={NAV.socket} pointerEvents="none" style={{ position: "absolute", left: width / 2 - SOCKET / 2, top: BTN_CY - SOCKET / 2, width: SOCKET, height: SOCKET }} /> : null}

          <View style={styles.row}>
            {tab("home")}
            {tab("customers")}
            <View style={styles.item} />
            {tab("pending", pending)}
            {tab("me")}
          </View>
          <Pressable style={[styles.center, { left: width / 2 - 40 }]} onPress={() => go("record", () => router.navigate({ pathname: "/record", params: { t: String(Date.now()) } }))} accessibilityRole="tab" accessibilityState={{ selected: recordOn }} accessibilityLabel="記錄">
            {({ pressed }) => (
              <>
                <View style={{ width: BTN, height: BTN, transform: [{ scale: pressed ? 0.94 : 1 }] }}>
                  <Image source={NAV.recordButton} style={{ width: BTN, height: BTN, opacity: pressed ? 0 : 1 }} />
                  <Image source={NAV.recordButtonPressed} style={{ position: "absolute", left: 0, top: 0, width: BTN, height: BTN, opacity: pressed ? 1 : 0 }} />
                </View>
                <Txt size={T.tiny} weight={recordOn ? "800" : "700"} color={recordOn ? "#FFC062" : "#CFDCE0"} style={{ marginTop: 6 }}>
                  記錄
                </Txt>
              </>
            )}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // 網頁版在電腦上瀏覽時,導覽列寬度跟內容一樣,置中顯示
  // 浮在頁面上:頁面背景延伸到最底,膠囊周圍是透明的
  outer: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center" },
  frame: {
    width: "100%",
    maxWidth: Platform.OS === "web" ? MAX_PHONE_WIDTH : undefined,
    paddingHorizontal: SIDE,
  },
  bar: { height: BAR_H },
  plate: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, flexDirection: "row" },
  row: { position: "absolute", left: 0, right: 0, top: BODY_TOP, height: BODY_H, flexDirection: "row", alignItems: "center" },
  item: { flex: 1, alignItems: "center", justifyContent: "center" },
  center: { position: "absolute", top: BTN_CY - BTN / 2, width: 80, alignItems: "center" },
  badge: {
    position: "absolute",
    top: -5,
    right: -9,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: C.orange,
    borderWidth: 2,
    borderColor: "#0A2129",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
});
