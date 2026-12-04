import React, { useCallback, useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { preloadUiImages } from "../lib/preload";
import { Stack, router, usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import * as Network from "expo-network";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { hydrate, isOnline, setNetwork, useHydrated } from "../store/store";
import {
  applyWebOpenRule,
  isFreshOpen,
  takeFreshDeepOpen,
} from "../store/lastRoute";
import { IntroSplash } from "../components/IntroSplash";
import { resumeAll } from "../services/processing";
import { initSync, loadSyncMeta, syncSoon } from "../services/sync";
import { cleanupExpiredAudio, cleanupWebBlobs } from "../services/files";
import { crumb, startCrumbs } from "../lib/crumbs";
import { postClientLog } from "../services/ai/remote";
import { DialogHost } from "../components/Dialog";
import { ToastHost } from "../components/ToastHost";
import { PageLoader } from "../components/Loader";
import { C } from "../theme";

SplashScreen.preventAutoHideAsync().catch(() => {});

// 網頁版:整個關掉再打開回首頁,重新整理則停在原頁
applyWebOpenRule();

// 網頁版:把整頁底色設成深色,切換頁面載入時才不會閃白
if (Platform.OS === "web" && typeof document !== "undefined") {
  document.documentElement.style.backgroundColor = C.bg;
  document.body.style.backgroundColor = C.bg;
  const meta = document.createElement("meta");
  meta.name = "theme-color";
  meta.content = C.bg;
  document.head.appendChild(meta);
  // 加到 iPhone／Android 主畫面時使用的 App 圖示(檔案在 public/)
  const seg = window.location.pathname.split("/").filter(Boolean)[0] || "";
  const base =
    seg &&
    ![
      "home",
      "customers",
      "me",
      "customer",
      "visit",
      "record",
      "admin",
      "login",
      "onboarding",
      "pending",
    ].includes(seg)
      ? `/${seg}`
      : "";
  for (const [rel, href, sizes] of [
    ["apple-touch-icon", "/apple-touch-icon.png", "180x180"],
    ["icon", "/icon-192.png", "192x192"],
  ]) {
    const l = document.createElement("link");
    l.rel = rel;
    l.href = base + href;
    l.setAttribute("sizes", sizes);
    document.head.appendChild(l);
  }
  // 不讓畫面上的文字被選取反白(手機長按、電腦拖曳都不會變藍);輸入框照常可以選取、複製、貼上
  const noSelect = document.createElement("style");
  noSelect.textContent =
    "*{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}" +
    "input,textarea,[contenteditable=true]{-webkit-user-select:text;user-select:text;-webkit-touch-callout:default}";
  document.head.appendChild(noSelect);
  // 從主畫面圖示打開時用全螢幕(像 App 一樣),不會出現瀏覽器的網址列和下方工具列
  const man = document.createElement("link");
  man.rel = "manifest";
  man.href = base + "/manifest.webmanifest";
  document.head.appendChild(man);
  for (const [name, content] of [
    ["apple-mobile-web-app-title", "哈鏌業務情報"],
    ["apple-mobile-web-app-capable", "yes"],
    ["mobile-web-app-capable", "yes"],
    ["apple-mobile-web-app-status-bar-style", "black"],
  ]) {
    const m = document.createElement("meta");
    m.name = name;
    m.content = content;
    document.head.appendChild(m);
  }
  // iPhone Safari:點輸入框(或自動填入帳密)時,字小於 16px 會自動把整頁放大、畫面歪掉,
  // 要手動縮放才恢復。鎖定初始縮放比例 + 輸入框字體 16px 就不會再自動放大(使用者仍可兩指縮放)。
  let vp = document.querySelector(
    'meta[name="viewport"]',
  ) as HTMLMetaElement | null;
  if (!vp) {
    vp = document.createElement("meta");
    vp.name = "viewport";
    document.head.appendChild(vp);
  }
  vp.content =
    "width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover";
  // 瀏覽器自動填入帳密時會把輸入框塗成淺藍色方塊,改成跟輸入框一樣的深色
  const css = document.createElement("style");
  css.textContent = `
    input, textarea { font-size: 16px !important; }
    input:-webkit-autofill, input:-webkit-autofill:hover, input:-webkit-autofill:focus, input:-webkit-autofill:active,
    textarea:-webkit-autofill {
      -webkit-box-shadow: 0 0 0 1000px #06171d inset !important;
      box-shadow: 0 0 0 1000px #06171d inset !important;
      -webkit-text-fill-color: #E6F1F2 !important;
      caret-color: #E6F1F2;
      border-radius: 999px;
      transition: background-color 9999s ease-out 0s;
    }
    input:autofill { background-color: transparent !important; }
    /* 電腦瀏覽器的捲軸改成細的深色款(Windows 預設的灰色粗捲軸有上下箭頭,會擋到畫面) */
    * { scrollbar-width: thin; scrollbar-color: rgba(0,229,255,0.28) transparent; }
    ::-webkit-scrollbar { width: 6px; height: 6px; }
    ::-webkit-scrollbar-track { background: transparent; }
    ::-webkit-scrollbar-thumb { background: rgba(0,229,255,0.28); border-radius: 3px; }
    ::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
  `;
  document.head.appendChild(css);
}

function applyNetwork(st: Network.NetworkState) {
  const wasOnline = isOnline();
  const online = st.isConnected !== false && st.isInternetReachable !== false;
  const wifi =
    st.type === Network.NetworkStateType.WIFI ||
    st.type === Network.NetworkStateType.ETHERNET ||
    st.type === Network.NetworkStateType.UNKNOWN ||
    st.type === undefined;
  setNetwork(online, wifi);
  if (online && !wasOnline) {
    resumeAll(); // 恢復連線:自動補傳
    syncSoon(500);
  }
}

export default function RootLayout() {
  const ready = useHydrated();
  // 開場動畫:只在新開啟時播放(App 冷啟動、網頁關掉後重開);重新整理、從背景切回不播
  const [intro, setIntro] = useState(isFreshOpen);
  const endIntro = useCallback(() => setIntro(false), []);
  const path = usePathname();
  useEffect(() => {
    crumb("進入頁面");
  }, [path]);

  useEffect(() => {
    const crashed = startCrumbs(); // 手機網頁閃白診斷:上次異常結束前的步驟
    preloadUiImages(); // 開場動畫播放時先把所有介面圖片載入好
    loadSyncMeta()
      .then(hydrate)
      .then(async () => {
        await initSync(); // 中央資料伺服器:載入登入狀態、開始背景同步
        if (crashed) postClientLog(crashed);
        cleanupExpiredAudio();
        cleanupWebBlobs();
        resumeAll();
        SplashScreen.hideAsync().catch(() => {});
      });
  }, []);

  useEffect(() => {
    Network.getNetworkStateAsync()
      .then(applyNetwork)
      .catch(() => {});
    const sub = Network.addNetworkStateListener(applyNetwork);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    // 網頁新開啟卻停在內頁(瀏覽器還原分頁、書籤存了內頁網址):導回入口頁,由入口頁依身分進首頁
    if (ready && takeFreshDeepOpen()) setTimeout(() => router.replace("/"), 0);
  }, [ready]);

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {ready ? (
        <>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: C.bg },
              animation: "slide_from_right",
            }}
          />
          <DialogHost />
          <ToastHost />
        </>
      ) : (
        <View style={{ flex: 1, backgroundColor: C.bg }}>
          {intro ? null : <PageLoader text="載入資料中…" />}
        </View>
      )}
      {/* 開場動畫蓋在最上層,資料在底下同時載入;放在固定位置,載入完成時動畫不會重播 */}
      {intro ? <IntroSplash onDone={endIntro} /> : null}
    </SafeAreaProvider>
  );
}
