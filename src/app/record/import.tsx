import React, { useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import { Header, Screen } from "../../components/Screen";
import { Button, Notice, Txt } from "../../components/ui";
import { GlassFrame } from "../../components/GlassFrame";
import { BigOrangeButton, DarkChip, OrangeChip } from "../../components/ListUI";
import { CTL, FLOW, LIST } from "../../assets";
import { alertDialog, confirmDialog } from "../../components/Dialog";
import { useLeaveGuard } from "../../lib/nav";
import { C, SP, T } from "../../theme";
import { useAppState } from "../../store/store";
import { customerById, visitById } from "../../store/selectors";
import { discardDraft, patchRaw, recordConsent } from "../../store/actions";
import { audioDurationMs, fmtBytes, persistAudio } from "../../services/files";
import { crumb } from "../../lib/crumbs";
import { fmtClock } from "../../lib/util";

const AUDIO_EXT = /\.(m4a|mp3|wav|aac|amr|3gp|ogg|opus|webm|caf|flac|mp4)$/i;
const MAX_BYTES = 95 * 1024 * 1024; // 通道單檔上限約 100MB

// 匯入錄音檔:業務用手機內建錄音 App(iPhone 語音備忘錄、Android 錄音機)錄好後匯入。
// 螢幕關閉也能長時間錄音,收音也有手機原廠處理;匯入後流程與現場錄音相同。
export default function ImportRecording() {
  const { visitId } = useLocalSearchParams<{ visitId: string }>();
  const s = useAppState();
  const v = visitById(s, visitId);
  const [file, setFile] = useState<{
    uri: string;
    name: string;
    size?: number;
    durationMs?: number;
  } | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  // 任何方式返回:選了檔案就先確認,再清掉這筆紀錄
  const allowLeave = useLeaveGuard({
    dirty: !!file,
    confirm: () => confirmDialog({ title: "要放棄這個錄音檔嗎?", message: "尚未送出,離開後需要重新選擇。", ok: "放棄", cancel: "繼續", danger: true }),
    onLeave: () => discardDraft(visitId),
  });
  if (!v) return null;
  const c = customerById(s, v.customerId);
  const tooBig = !!file?.size && file.size > MAX_BYTES;

  const pick = async () => {
    crumb("匯入錄音:開選擇器");
    try {
      const r = await DocumentPicker.getDocumentAsync({
        // iPhone 的「檔案」只認得副檔名/明確格式,只寫 audio/* 時 m4a 可能會反灰選不到
        type: ["audio/*", "audio/mp4", "audio/x-m4a", "audio/m4a", "audio/mpeg", "audio/wav", "audio/x-wav", "audio/aac", "video/mp4", ".m4a", ".mp3", ".wav", ".aac", ".mp4"],
        copyToCacheDirectory: true,
      });
      if (r.canceled || !r.assets?.[0]) return;
      const a = r.assets[0];
      if (!(a.mimeType?.startsWith("audio/") || AUDIO_EXT.test(a.name))) {
        alertDialog("不是錄音檔", "請選擇 m4a、mp3、wav 等錄音檔。");
        return;
      }
      crumb(`匯入錄音:選好 ${a.name}(${a.size})`);
      setBusy(true);
      const durationMs = await audioDurationMs(a.uri);
      crumb(`匯入錄音:長度 ${durationMs}`);
      setFile({ uri: a.uri, name: a.name, size: a.size, durationMs });
    } catch {
      alertDialog("無法開啟", "無法選擇檔案。");
    } finally {
      setBusy(false);
    }
  };

  const next = () => {
    if (!file) return;
    recordConsent(v.id, true);
    const uri = persistAudio(file.uri, v.id);
    patchRaw(v.id, {
      audioUri: uri,
      audioDurationMs: file.durationMs,
      audioParts: undefined,
      audioImported: { name: file.name, size: file.size },
    });
    allowLeave();
    router.replace(`/visit/${v.id}/supplement`);
  };

  return (
    <Screen
      bg="record"
      header={
        <Header title="匯入錄音檔" sub={c?.name} />
      }
      footer={
        <Button
          title="下一步"
          icon="check"
          disabled={!file || !consent || tooBig}
          onPress={next}
        />
      }
    >
      {/* 錄音檔:用補充資料同一組 GPT 玻璃框與圖示 */}
      <GlassFrame
        kind="big"
        padding={16}
        style={{ marginTop: SP.lg }}
        overlay={<Image source={LIST.glowBR} style={styles.glow} resizeMode="stretch" pointerEvents="none" />}
      >
        {file ? (
          <>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Image source={FLOW.supFolder} style={{ width: 64, height: 64 }} />
              <View style={{ flex: 1, marginLeft: SP.md }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Image source={FLOW.icCheckCircle} style={{ width: 20, height: 20 }} />
                  <Txt size={T.small} weight="800" color={C.teal}>
                    已選擇錄音檔
                  </Txt>
                </View>
                <Txt size={T.h3} weight="800" numberOfLines={1} style={{ marginTop: 4 }}>
                  {file.name}
                </Txt>
                <View style={{ flexDirection: "row", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
                  {file.durationMs ? <DarkChip label={`長度 ${fmtClock(file.durationMs)}`} /> : null}
                  {file.size ? <DarkChip label={fmtBytes(file.size)} /> : null}
                </View>
              </View>
            </View>
            <Pressable onPress={pick} style={styles.repick} accessibilityRole="button" hitSlop={6}>
              <OrangeChip label="重新選擇" />
            </Pressable>
          </>
        ) : (
          <View style={{ alignItems: "center", paddingVertical: SP.md }}>
            <Image source={FLOW.supUpload} style={{ width: 96, height: 96 }} />
            <Txt size={T.h3} weight="800" style={{ marginTop: SP.sm }}>
              選擇拜訪錄音檔
            </Txt>
            <Txt size={T.small} color={C.text2} style={{ marginTop: 4, marginBottom: SP.md, textAlign: "center" }}>
              支援 m4a、mp3、wav、aac,單檔 95MB 以內
            </Txt>
            <View style={{ alignSelf: "stretch" }}>
              <BigOrangeButton title={busy ? "讀取中…" : "選擇錄音檔"} onPress={pick} disabled={busy} />
            </View>
          </View>
        )}
      </GlassFrame>
      {tooBig ? (
        <Notice
          tone="red"
          text="檔案超過 95MB,目前的連線方式傳不上去。請在錄音 App 裡改用較低音質,或把錄音拆成兩段分別匯入(第二段用「補充資料」上傳)。"
        />
      ) : null}

      {/* 錄音同意:跟錄音同意聲明頁同一個圖示 */}
      <Pressable onPress={() => setConsent(!consent)} accessibilityRole="checkbox" accessibilityState={{ checked: consent }} style={{ marginTop: SP.lg }}>
        <GlassFrame kind="row" padding={14}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Image source={FLOW.recConsent} style={{ width: 44, height: 44 }} />
            <View style={styles.vsep} />
            <View style={{ flex: 1 }}>
              <Txt weight="800">錄音前已取得客戶同意</Txt>
              <Txt size={T.tiny + 1} color={C.text2} style={{ marginTop: 2 }}>
                勾選後會記錄同意時間與操作人
              </Txt>
            </View>
            <Image source={consent ? CTL.checkboxOn : CTL.checkboxOff} style={{ width: 30, height: 30 }} />
          </View>
        </GlassFrame>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  glow: { position: "absolute", right: -4, bottom: -7, width: 200, height: 200 * (247 / 600), opacity: 0.9 },
  vsep: { width: 1, height: 40, backgroundColor: "rgba(0,229,255,0.35)", marginHorizontal: SP.md },
  repick: { alignSelf: "flex-end", marginTop: SP.md },
});
