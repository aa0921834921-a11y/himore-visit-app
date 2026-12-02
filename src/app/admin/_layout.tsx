import React from 'react';
import { Image, ImageSourcePropType, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Redirect, Slot, router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ADMIN, BG, BRAND } from '../../assets';
import { Txt } from '../../components/ui';
import { Capsule3 } from '../../components/GlassFrame';
import { useWide } from '../../components/admin';
import { confirmDialog } from '../../components/Dialog';
import { C, R, SP, T } from '../../theme';
import { useAppState } from '../../store/store';
import { currentUser } from '../../store/selectors';
import { logout } from '../../store/actions';
import { AssistantPanel, AssistantToggle, setAssistantPanel, useAssistantPanelOpen } from '../../components/assistant/AssistantPanel';

// 管理後台外框:頁首「智慧業務情報管理平台|管理後台」+ 左側選單(F-005 一般 / F-006 選取);手機寬度時選單改為上方橫向捲動
// 圖示為 GPT 設計稿的發光線條圖示;選中項目疊橘色玻璃光板
const MENU: { href: string; label: string; img: ImageSourcePropType }[] = [
  { href: '/admin', label: '首頁總覽', img: ADMIN.home },
  { href: '/admin/customers', label: '客戶管理', img: ADMIN.customers },
  { href: '/admin/questions', label: '題庫與題組', img: ADMIN.questions },
  { href: '/admin/schedule', label: '行事曆', img: ADMIN.schedule },
  { href: '/admin/visits', label: '拜訪紀錄與匯出', img: ADMIN.visits },
  { href: '/admin/usage', label: '使用狀況與帳號', img: ADMIN.usage },
  { href: '/admin/settings', label: '系統設定', img: ADMIN.settings },
];

export default function AdminLayout() {
  const s = useAppState();
  const me = currentUser(s);
  const wide = useWide();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const aiOpen = useAssistantPanelOpen(); // AI 助理側欄
  if (!me) return <Redirect href="/login" />;
  if (me.role !== 'admin') return <Redirect href="/home" />;

  const active = (href: string) =>
    href === '/admin' ? path === '/admin' || path === '/admin/' : path.startsWith(href) || (href === '/admin/visits' && (path.startsWith('/admin/review') || path.startsWith('/admin/followup')));
  const doLogout = async () => {
    if (await confirmDialog({ title: '登出管理後台?', ok: '登出' })) {
      logout();
      router.replace('/login');
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {/* 背景固定填滿整個畫面(網頁版 ImageBackground 會照圖片原尺寸,寬螢幕下方會露出色塊) */}
      <Image source={BG.admin} style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]} resizeMode="cover" />
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Image source={BRAND.logo} style={{ width: 110, height: 110 / BRAND.logoRatio }} resizeMode="contain" />
        {/* 手機寬度放不下整串名稱,改成兩行 */}
        {wide ? (
          <Txt size={T.h3} weight="700" style={{ marginLeft: SP.md, flex: 1 }} numberOfLines={1}>
            智慧業務情報管理平台|管理後台
          </Txt>
        ) : (
          <View style={{ marginLeft: SP.sm, flex: 1 }}>
            <Txt size={T.small} weight="700" numberOfLines={1}>
              智慧業務情報管理平台
            </Txt>
            <Txt size={T.tiny + 1} color={C.text2} numberOfLines={1}>
              管理後台
            </Txt>
          </View>
        )}
        <AssistantToggle open={aiOpen} onPress={() => setAssistantPanel(!aiOpen)} compact={!wide} />
        {wide ? (
          <Txt size={T.small} color={C.text2} style={{ marginRight: SP.sm }}>
            {me.name}(管理者)
          </Txt>
        ) : (
          <Pressable onPress={doLogout} hitSlop={10} accessibilityRole="button" accessibilityLabel="登出">
            <Image source={ADMIN.logout} style={{ width: 28, height: 28 }} />
          </Pressable>
        )}
      </View>
      <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column' }}>
        {wide ? (
          <View style={styles.side}>
            {MENU.map((m) => {
              const on = active(m.href);
              return (
                <Pressable key={m.href} onPress={() => router.push(m.href as never)} style={({ pressed }) => [styles.menuItem, pressed && !on && { backgroundColor: 'rgba(0,229,255,0.08)' }]}>
                  {on ? <Capsule3 l={ADMIN.activeL} m={ADMIN.activeM} r={ADMIN.activeR} cap={30} /> : null}
                  <Image source={m.img} style={{ width: 26, height: 26, opacity: on ? 1 : 0.78 }} />
                  <Txt weight={on ? '800' : '600'} color={on ? C.white : '#B9CBD0'} style={{ marginLeft: SP.md }}>
                    {m.label}
                  </Txt>
                </Pressable>
              );
            })}
            <View style={{ flex: 1 }} />
            <Pressable onPress={doLogout} style={({ pressed }) => [styles.menuItem, pressed && { backgroundColor: 'rgba(255,138,31,0.1)' }]} accessibilityRole="button">
              <Image source={ADMIN.logout} style={{ width: 24, height: 24 }} />
              <Txt weight="700" color="#FFB04A" style={{ marginLeft: SP.md }}>
                登出
              </Txt>
            </Pressable>
          </View>
        ) : (
          <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.lineSoft }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: SP.sm, gap: SP.sm }}>
              {MENU.map((m) => {
                const on = active(m.href);
                return (
                  <Pressable key={m.href} onPress={() => router.push(m.href as never)} style={[styles.chip, on && styles.chipOn]}>
                    {on ? <Capsule3 l={ADMIN.activeL} m={ADMIN.activeM} r={ADMIN.activeR} cap={22} /> : null}
                    <Image source={m.img} style={{ width: 18, height: 18 }} />
                    <Txt size={T.small} weight={on ? '800' : '600'} color={on ? C.white : '#B9CBD0'}>
                      {m.label}
                    </Txt>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: wide ? SP.xxl : SP.lg, paddingBottom: SP.xxl + insets.bottom }} keyboardShouldPersistTaps="handled">
          <Slot />
        </ScrollView>
        {/* 電腦:右側側欄(頁面照常可以操作);手機寬度:蓋滿整個內容區 */}
        {aiOpen ? <AssistantPanel onClose={() => setAssistantPanel(false)} full={!wide} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SP.lg,
    paddingBottom: 8,
    backgroundColor: 'rgba(6,24,32,0.9)',
    borderBottomWidth: 1.5,
    borderBottomColor: 'rgba(0,229,255,0.35)',
  },
  // 側欄:深色玻璃直條,右側青色發光邊
  side: {
    width: 250,
    paddingVertical: SP.lg,
    paddingHorizontal: SP.md,
    borderRightWidth: 1.5,
    borderRightColor: 'rgba(0,229,255,0.4)',
    backgroundColor: 'rgba(6,24,32,0.82)',
    shadowColor: '#00E5FF',
    shadowOpacity: 0.25,
    shadowRadius: 14,
    shadowOffset: { width: 2, height: 0 },
  },
  menuItem: { flexDirection: 'row', alignItems: 'center', height: 50, borderRadius: R.pill, paddingHorizontal: 18, marginBottom: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, borderRadius: R.pill, paddingHorizontal: 14, borderWidth: 1, borderColor: 'rgba(0,229,255,0.3)' },
  chipOn: { borderColor: 'transparent' },
});
