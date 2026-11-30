import React, { useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { requestRecordingPermissionsAsync } from 'expo-audio';
import { Header, Screen } from '../components/Screen';
import { GlassFrame } from '../components/GlassFrame';
import { BigOrangeButton } from '../components/ListUI';
import { Row, Toggle, Txt } from '../components/ui';
import { BRAND, HOME_UI, LIST, ONB, RUI } from '../assets';
import { C, SP, T } from '../theme';
import { setOnboarded, updateSettings } from '../store/actions';
import { useAppState } from '../store/store';
import { currentUser } from '../store/selectors';
import type { IconName } from '../assets';

// S01 首次設定:3 張可略過的導覽卡片 + 先說明用途再詢問麥克風與通知權限

const CARDS: { icon: IconName; title: string; body: string }[] = [
  { icon: 'folder', title: '拜訪前,先看簡報', body: '避免事項、上次重點、未完成承諾與待問題目,出發前一頁看完。' },
  { icon: 'dictate', title: '拜訪後,兩次點擊開始記錄', body: '可以現場錄音(需客戶同意)、拜訪後口述,或直接打字。' },
  { icon: 'ai', title: 'AI 整理,由你確認後入庫', body: 'AI 整理重點、比對題庫;你確認過的內容才會寫入客戶檔案。' },
];

export default function Onboarding() {
  const s = useAppState();
  const me = currentUser(s);
  const [step, setStep] = useState(0);
  const [mic, setMic] = useState<'unknown' | 'granted' | 'denied'>('unknown');

  const finish = () => {
    setOnboarded();
    router.replace(me ? (me.role === 'admin' ? '/admin' : '/home') : '/login');
  };

  const askMic = async () => {
    try {
      const r = await requestRecordingPermissionsAsync();
      setMic(r.granted ? 'granted' : 'denied');
    } catch {
      setMic('denied');
    }
  };

  if (step < CARDS.length) {
    const c = CARDS[step];
    return (
      <Screen bg="login" contentStyle={{ flexGrow: 1 }}>
        <Row style={{ justifyContent: 'space-between', marginTop: SP.lg }}>
          <Image source={BRAND.logo} style={{ width: 120, height: 120 / BRAND.logoRatio }} resizeMode="contain" />
          <Pressable onPress={() => setStep(CARDS.length)} hitSlop={10} accessibilityRole="button">
            <Txt weight="800" color={C.teal}>
              略過
            </Txt>
          </Pressable>
        </Row>
        <View style={{ flex: 1, justifyContent: 'center', paddingVertical: SP.xxl }}>
          {/* GPT 插圖(每張卡片一張) */}
          <View style={{ alignItems: 'center', marginBottom: SP.lg }}>
            <Image source={ONB.cards[step]} style={{ width: 290, height: 290 * 0.88 }} resizeMode="contain" />
          </View>
          <Txt size={24} weight="800" center style={{ fontStyle: 'italic', letterSpacing: 1 }}>
            {c.title}
          </Txt>
          <Image source={RUI.titleGlow} style={{ width: 260, height: 16, alignSelf: 'center', marginTop: 2 }} resizeMode="stretch" />
          <Txt color={C.text2} center style={{ marginTop: SP.md, paddingHorizontal: SP.lg, lineHeight: 24 }}>
            {c.body}
          </Txt>
        </View>
        <Row style={{ justifyContent: 'center', marginBottom: SP.lg }}>
          {CARDS.map((_, i) => (
            <View key={i} style={{ width: i === step ? 26 : 9, height: 9, borderRadius: 5, backgroundColor: i === step ? C.orange : '#8A9BA2' }} />
          ))}
        </Row>
        <BigOrangeButton title={step === CARDS.length - 1 ? '下一步:權限設定 ›' : '下一張 ›'} onPress={() => setStep(step + 1)} />
      </Screen>
    );
  }

  return (
    <Screen bg="login" header={<Header title="初始設定" onBack={() => setStep(CARDS.length - 1)} />}>
      <Txt color={C.text2} center style={{ marginTop: SP.sm, marginBottom: SP.lg }}>
        先說明用途,再請你授權。之後都可以在手機設定中調整。
      </Txt>

      <GlassFrame kind="big" padding={14} style={{ marginBottom: SP.lg }}>
        <View style={styles.row}>
          <Image source={ONB.mic} style={styles.ill} />
          <View style={styles.vsep} />
          <View style={{ flex: 1 }}>
            <Txt size={T.h2} weight="800">
              麥克風
            </Txt>
            <Txt size={T.small} color={C.text2} style={{ marginTop: 2 }}>
              用於錄音與口述記錄。拒絕後仍可用文字記錄。
            </Txt>
            <View style={{ marginTop: SP.md }}>
              {mic === 'granted' ? (
                <Txt color={C.teal} weight="800">
                  ✓ 已允許
                </Txt>
              ) : mic === 'denied' ? (
                <Txt size={T.small} color={C.yellow}>
                  未允許。仍可使用文字記錄;如需錄音,請到手機設定開啟麥克風權限。
                </Txt>
              ) : (
                <Pressable onPress={askMic} style={styles.allow} accessibilityRole="button" accessibilityLabel="允許使用麥克風">
                  <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
                    <Image source={LIST.fieldL} style={{ width: 28, height: '100%' }} resizeMode="stretch" />
                    <Image source={LIST.fieldM} style={{ flex: 1, height: '100%' }} resizeMode="stretch" />
                    <Image source={LIST.fieldR} style={{ width: 28, height: '100%' }} resizeMode="stretch" />
                  </View>
                  <Image source={RUI.mic} style={{ width: 22, height: 22 }} />
                  <Txt weight="800" style={{ flex: 1, textAlign: 'center' }}>
                    允許使用麥克風
                  </Txt>
                  <Image source={HOME_UI.chevron} style={{ width: 14, height: 14 }} />
                </Pressable>
              )}
            </View>
          </View>
        </View>
      </GlassFrame>

      <GlassFrame kind="big" padding={14} style={{ marginBottom: SP.xl }}>
        <View style={styles.row}>
          <Image source={ONB.bell} style={styles.ill} />
          <View style={styles.vsep} />
          <View style={{ flex: 1 }}>
            <Txt size={T.h2} weight="800">
              通知
            </Txt>
            <Txt size={T.small} color={C.text2} style={{ marginTop: 2 }}>
              處理完成與待確認提醒。可稍後在設定調整。
            </Txt>
          </View>
          <Toggle value={s.settings.notifyEnabled} onChange={(v) => updateSettings({ notifyEnabled: v })} />
        </View>
        {Platform.OS !== 'web' ? (
          <Txt size={T.tiny + 1} color={C.text3} style={{ marginTop: SP.sm }}>
            POC 版以 App 內提示通知;系統推播待正式版接上伺服器後開啟。
          </Txt>
        ) : null}
      </GlassFrame>

      <BigOrangeButton title="開始使用" icon={ONB.play} onPress={finish} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  ill: { width: 84, height: 84 },
  vsep: { width: 1, alignSelf: 'stretch', backgroundColor: 'rgba(0,229,255,0.3)', marginHorizontal: SP.md },
  allow: { height: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, gap: 8 },
});
