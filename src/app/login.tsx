import React, { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { Screen } from '../components/Screen';
import { Txt } from '../components/ui';
import { GlassFrame } from '../components/GlassFrame';
import { BigOrangeButton, GlassInput } from '../components/ListUI';
import { LIST, LOGIN, RUI } from '../assets';
import { C, SP, T } from '../theme';
import { login } from '../store/actions';
import { isOnboarded } from '../store/selectors';
import { getState, useAppState } from '../store/store';
import { dataServerKnown, detectDataServer, serverLogin } from '../services/sync';
import { Sheet } from '../components/Sheet';
import { AiServerForm } from '../components/AiServerForm';
import type { User } from '../types';

// S01 登入(文案 T-S01-02~T-S01-14)。版面依 GPT 設計稿:官方標誌+發光底座、玻璃登入卡片
export default function LoginScreen() {
  // 電腦螢幕:畫面矮(筆電 150% 縮放常只有 650 px 左右高)時,標誌縮小、間距收緊,上下才不會頂滿;
  // 寬螢幕時表單限制在 440 寬,比例跟手機版一致,不會被拉成扁扁一大塊
  const win = useWindowDimensions();
  const k = win.height < 760 ? 0.75 : 1;
  const formMax = win.width > 700 ? 440 : undefined;
  const s = useAppState();
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [netOpen, setNetOpen] = useState(false);
  // 有中央資料伺服器(AI 伺服器 v0.3.0 起)就由伺服器驗證帳號,登入後同步資料;沒有就用這台裝置的資料
  const [server, setServer] = useState<boolean | null>(dataServerKnown());
  const serverUrl = s.settings.aiServer?.url;
  useEffect(() => {
    let alive = true;
    detectDataServer().then((v) => alive && setServer(v));
    return () => {
      alive = false;
    };
  }, [serverUrl]);

  const go = (u: User) => {
    setError('');
    if (u.role === 'admin') router.replace('/admin');
    else router.replace(isOnboarded(getState(), u.id) ? '/home' : '/onboarding');
  };

  const submit = async () => {
    if (busy) return;
    if (server) {
      setBusy('登入中…');
      const t = setTimeout(() => setBusy('下載資料中…'), 1500);
      const r = await serverLogin(account, password);
      clearTimeout(t);
      setBusy('');
      if (!r.ok) {
        setError(r.error === '帳號或密碼錯誤' ? '帳號或密碼錯誤,請再試一次' : r.offline ? `${r.error}。這台裝置第一次登入需要連上伺服器。` : r.error);
        return;
      }
      go(r.user);
      return;
    }
    const r = login(account, password);
    if (!r.ok) {
      setError('帳號或密碼錯誤,請再試一次');
      return;
    }
    go(r.user);
  };

  return (
    <Screen bg="login" contentStyle={{ flexGrow: 1, justifyContent: 'center' }}>
      <View style={{ width: '100%', maxWidth: formMax, alignSelf: 'center' }}>
      {/* 標誌:官方圖形(上色)浮在發光底座上,下方官方字樣 */}
      <View style={[styles.brand, k < 1 && { marginTop: SP.md, marginBottom: SP.md }]} accessibilityLabel="HI-MORE 智慧業務情報管理平台">
        <View style={{ alignItems: 'center', justifyContent: 'flex-end', height: 96 * k }}>
          <Image source={LOGIN.base} style={[styles.base, { width: 240 * k, height: 240 * k * (157 / 700) }]} resizeMode="contain" />
          <Image source={LOGIN.mark} style={{ width: 70 * k * LOGIN.markRatio, height: 70 * k, marginBottom: 18 * k }} />
        </View>
        <Image source={LOGIN.word} style={{ width: 230 * k, height: (230 * k) / LOGIN.wordRatio, marginTop: 10 * k }} />
        <Image source={RUI.titleGlow} style={{ width: 280 * k, height: 18 * k, marginTop: 2 }} resizeMode="stretch" />
        <View style={styles.titleRow}>
          <Image source={LIST.divider} style={styles.side} resizeMode="stretch" />
          <Txt size={22 * k} weight="800" style={{ letterSpacing: 3 }}>
            智慧業務情報管理平台
          </Txt>
          <Image source={LIST.divider} style={styles.side} resizeMode="stretch" />
        </View>
      </View>

      <GlassFrame kind="big" padding={18}>
        <Label icon={LOGIN.building} text="企業帳號" />
        <GlassInput icon={LOGIN.user} placeholder="請輸入企業帳號" value={account} onChangeText={setAccount} autoCapitalize="none" autoCorrect={false} error={!!error} />
        <View style={{ height: SP.md }} />
        <Label icon={LOGIN.lockLine} text="密碼" />
        <GlassInput icon={LOGIN.lock} placeholder="請輸入密碼" value={password} onChangeText={setPassword} secure eye={LOGIN.eye} eyeOff={LOGIN.eyeOff} onSubmitEditing={submit} error={!!error} />
        {error ? (
          <Txt size={T.small} color="#FF8A86" style={{ marginTop: 6, marginLeft: 6 }}>
            {error}
          </Txt>
        ) : null}
        <View style={{ height: SP.lg }} />
        <BigOrangeButton title={busy || '登入'} icon={LOGIN.login} onPress={submit} disabled={!account || !password || !!busy} />
        {server ? (
          <Txt size={T.tiny} color={C.teal} center style={{ marginTop: 8 }}>
            ● 已連線中央資料伺服器,任何裝置登入都會同步同一份資料
          </Txt>
        ) : null}
        <Pressable onPress={() => setNetOpen(true)} style={{ alignItems: 'center', paddingTop: 10 }} accessibilityRole="button">
          <Txt size={T.small} color={C.text2}>
            伺服器連線設定
          </Txt>
        </Pressable>
      </GlassFrame>
      <Sheet visible={netOpen} onClose={() => setNetOpen(false)} title="伺服器連線設定">
        <AiServerForm onSaved={() => setNetOpen(false)} />
      </Sheet>


      <View style={[styles.foot, k < 1 && { marginTop: SP.md, marginBottom: SP.sm }]}>
        <Image source={LIST.divider} style={styles.side} resizeMode="stretch" />
        <Image source={LOGIN.shield} style={{ width: 18, height: 18 }} />
        <Txt size={T.small} color={C.text2}>
          僅限哈鏌授權人員使用
        </Txt>
        <Image source={LIST.divider} style={styles.side} resizeMode="stretch" />
      </View>
      </View>
    </Screen>
  );
}

function Label({ icon, text }: { icon: number; text: string }) {
  return (
    <View style={styles.label}>
      <Image source={icon} style={{ width: 20, height: 20 }} />
      <Txt weight="800">{text}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  brand: { alignItems: 'center', marginTop: SP.xl, marginBottom: SP.lg },
  base: { position: 'absolute', bottom: 0, width: 240, height: 240 * (157 / 700) },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: SP.xs },
  side: { width: 44, height: 10, opacity: 0.7 },
  label: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8, marginLeft: 6 },
  first: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingTop: SP.md },
  vsep: { width: 1, height: 34, backgroundColor: 'rgba(0,229,255,0.35)', marginHorizontal: SP.md },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: SP.lg, marginBottom: SP.lg },
});
