import React, { useMemo, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { Screen } from '../../components/Screen';
import { Button, Toggle, Txt } from '../../components/ui';
import { GlassFrame } from '../../components/GlassFrame';
import { PageHead } from '../../components/ListUI';
import { alertDialog, confirmDialog, promptDialog } from '../../components/Dialog';
import { BRAND, HOME_UI, LIST, LOGIN, ME, RUI } from '../../assets';
import { C, SP, T } from '../../theme';
import { showToast, useAppState, useOnline } from '../../store/store';
import { currentUser, pendingUploads } from '../../store/selectors';
import { logout, updateSettings, upsertUser } from '../../store/actions';
import { audioUsageBytes, fmtBytes } from '../../services/files';
import { resumeAll } from '../../services/processing';
import { ai } from '../../services/ai';
import { Sheet } from '../../components/Sheet';
import { AiServerForm } from '../../components/AiServerForm';
import { changeServerPassword, syncNow, useSyncStatus } from '../../services/sync';

// S18 我的與設定(文案 T-S18-01~T-S18-11)
export default function Me() {
  const s = useAppState();
  const online = useOnline();
  const me = currentUser(s);
  const visitCount = s.visits.length;
  const [aiOpen, setAiOpen] = useState(false);
  const sync = useSyncStatus();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const usage = useMemo(() => audioUsageBytes(), [visitCount]);
  if (!me) return null;
  const pend = pendingUploads(s, me.id);
  const drafts = s.visits.filter((v) => v.salesId === me.id && (v.status === 'draft' || v.status === 'processing'));

  const doLogout = async () => {
    if (pend.length || drafts.length) {
      const ok = await confirmDialog({
        title: '還有未上傳的內容',
        message: `有 ${pend.length + drafts.length} 筆紀錄尚未上傳或處理完成。登出後仍會保留在這支手機,但要重新登入才能繼續。確定登出?`,
        ok: '仍要登出',
        danger: true,
      });
      if (!ok) return;
    }
    logout();
    router.replace('/login');
  };

  const changePassword = async () => {
    const pw = await promptDialog({ title: '變更密碼', message: '請輸入新密碼(至少 4 碼)', placeholder: '新密碼' });
    if (pw === null) return;
    if (pw.length < 4) {
      alertDialog('密碼太短', '請至少輸入 4 碼。');
      return;
    }
    if (sync.active) {
      try {
        await changeServerPassword(pw);
      } catch (e) {
        alertDialog('變更失敗', e instanceof Error ? e.message : '請確認網路連線');
        return;
      }
    }
    upsertUser({ ...me, password: pw });
    showToast('密碼已更新', 'success');
  };

  return (
    <Screen bg="base" bottomInset={false}>
      <Image source={LOGIN.word} style={{ width: 120, height: 120 / LOGIN.wordRatio, marginTop: SP.md }} />
      <PageHead title="我的" />

      <GlassFrame kind="big" padding={14} onPress={changePassword} overlay={<Image source={LIST.glowBR} style={styles.glow} resizeMode="stretch" />}>
        <View style={styles.row}>
          <View style={styles.avatar}>
            <Image source={LIST.avatarRing} style={{ position: 'absolute', left: 0, top: 0, width: 60, height: 60 }} />
            <Image source={LOGIN.user} style={{ width: 30, height: 30 }} />
          </View>
          <View style={styles.vsep} />
          <View style={{ flex: 1 }}>
            <Txt size={T.h2} weight="800">
              {me.name}
            </Txt>
            <Txt size={T.small} color={C.text2}>
              {me.team}・{me.account}
            </Txt>
          </View>
          <Image source={HOME_UI.chevron} style={styles.chev} />
        </View>
      </GlassFrame>

      <Sec icon={LOGIN.gear} title="設定" />
      <MeRow icon={LIST.icUser} title="個人設定" sub="變更密碼" onPress={changePassword} />
      <MeRow icon={ME.bell} title="通知設定" sub="處理完成與待確認提醒" right={<Toggle value={s.settings.notifyEnabled} onChange={(v) => updateSettings({ notifyEnabled: v })} />} />
      <MeRow
        icon={LIST.icSync}
        title="資料同步設定"
        sub={s.settings.uploadOnWifiOnly ? '僅在 Wi-Fi 時上傳' : '有網路就上傳'}
        right={<Toggle value={s.settings.uploadOnWifiOnly} onChange={(v) => updateSettings({ uploadOnWifiOnly: v })} />}
      />

      <Sec icon={RUI.upload} title="上傳與儲存" />
      <MeRow
        icon={pend.length ? RUI.upload : ME.cloudCheck}
        title={`離線紀錄:${pend.length} 筆待補傳`}
        sub={online ? (pend.length ? '有網路時會自動補傳' : '全部已上傳') : '目前離線,恢復連線後自動補傳'}
        right={
          pend.length ? (
            <Button
              title="立即補傳"
              small
              full={false}
              variant="secondary"
              disabled={!online}
              onPress={() => {
                resumeAll();
                showToast('開始補傳', 'info');
              }}
            />
          ) : undefined
        }
      />
      {sync.active ? (
        <MeRow
          icon={sync.error ? RUI.upload : ME.cloudCheck}
          title={sync.syncing ? '中央資料伺服器:同步中…' : sync.pending ? `中央資料伺服器:${sync.pending} 筆待同步` : '中央資料伺服器:已同步'}
          sub={
            sync.error
              ? `${sync.error},稍後會自動重試`
              : sync.lastSyncAt
                ? `最後同步 ${new Date(sync.lastSyncAt).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' })}・換手機登入同帳號也看得到`
                : '換手機登入同帳號也看得到'
          }
          right={<Button title="立即同步" small full={false} variant="secondary" disabled={!online || sync.syncing} onPress={() => syncNow()} />}
        />
      ) : null}
      <MeRow icon={ME.folder} title={`儲存空間:已使用 ${fmtBytes(usage)}`} sub={`錄音保存 ${s.settings.retentionDays} 天後自動刪除`} />
      <MeRow icon={ME.ai} title="AI 伺服器" sub={ai.isMock ? '目前使用模擬 AI(示範用)' : ai.name} onPress={() => setAiOpen(true)} />
      <Sheet visible={aiOpen} onClose={() => setAiOpen(false)} title="AI 伺服器設定">
        <AiServerForm onSaved={() => setAiOpen(false)} />
      </Sheet>

      <Sec icon={ME.grid} title="其他" />
      <MeRow
        icon={ME.megaphone}
        title="關於哈鏌 App"
        onPress={() =>
          alertDialog(
            '哈鏌智慧業務情報管理平台 POC',
            `版本 ${Constants.expoConfig?.version || '0.1.0'}\nAI 服務:${ai.name}\n資料存放:僅這支手機(POC 無伺服器)\n標誌為暫用版本,正式版將換成官方檔案。`,
          )
        }
      />
      <Button title="登出" variant="danger" onPress={doLogout} style={{ marginTop: SP.lg }} />
      <View style={{ alignItems: 'center', marginTop: SP.xl }}>
        <Image source={BRAND.logo} style={{ width: 110, height: 110 / BRAND.logoRatio, opacity: 0.5 }} resizeMode="contain" />
      </View>
      <View style={{ height: SP.xl }} />
    </Screen>
  );
}

/** 區塊標題:圖示+標題+右側漸淡分隔光線 */
function Sec({ icon, title }: { icon: number; title: string }) {
  return (
    <View style={styles.sec}>
      <Image source={icon} style={{ width: 24, height: 24 }} />
      <Txt size={T.h3} weight="800">
        {title}
      </Txt>
      <View style={styles.secLine} />
    </View>
  );
}

/** 設定列:清單玻璃框+左側圓角方形圖示底座+右側開關或箭頭 */
function MeRow({ icon, title, sub, right, onPress }: { icon: number; title: string; sub?: string; right?: React.ReactNode; onPress?: () => void }) {
  return (
    <GlassFrame kind="row" padding={2} style={{ marginBottom: 0 }} onPress={onPress}>
      <View style={[styles.row, { paddingHorizontal: 8, paddingVertical: 2 }]}>
        <View style={styles.tile}>
          <Image source={ME.tile} style={{ position: 'absolute', left: 0, top: 0, width: 44, height: 44 }} />
          <Image source={icon} style={{ width: 22, height: 22 }} />
        </View>
        <View style={{ flex: 1, marginLeft: SP.md }}>
          <Txt weight="800" numberOfLines={1}>
            {title}
          </Txt>
          {sub ? (
            <Txt size={T.small} color={C.text2} numberOfLines={1}>
              {sub}
            </Txt>
          ) : null}
        </View>
        {right ?? (onPress ? <Image source={HOME_UI.chevron} style={styles.chev} /> : null)}
      </View>
    </GlassFrame>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  avatar: { width: 60, height: 60, alignItems: 'center', justifyContent: 'center' },
  vsep: { width: 1, height: 44, backgroundColor: 'rgba(0,229,255,0.3)', marginHorizontal: SP.md },
  chev: { width: 15, height: 15, opacity: 0.85, marginLeft: SP.sm },
  glow: { position: 'absolute', right: -4, bottom: -7, width: 200, height: 200 * (247 / 600), opacity: 0.9 },
  sec: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: SP.lg, marginBottom: SP.sm },
  secLine: { flex: 1, height: 1, marginLeft: SP.sm, backgroundColor: 'rgba(0,229,255,0.28)' },
  tile: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
