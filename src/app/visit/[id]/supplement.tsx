import React, { useEffect, useState } from "react";
import { Image, Platform, Pressable, StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { pickDocument, releasePicked } from "../../../lib/webPicker";
import { Header, Screen } from "../../../components/Screen";
import {
  Button,
  Field,
  IconButton,
  SectionTitle,
  Txt,
} from "../../../components/ui";
import { RecordButton, TimerFrame } from "../../../components/RecordingWidgets";
import { AttachmentList } from "../../../components/Attachments";
import { Sheet } from "../../../components/Sheet";
import { alertDialog, confirmDialog } from "../../../components/Dialog";
import { C, SP, T } from "../../../theme";
import { useAppState } from "../../../store/store";
import { customerById, visitById } from "../../../store/selectors";
import { discardDraft, markSubmitted, patchRaw, patchVisit } from "../../../store/actions";
import { useLeaveGuard } from "../../../lib/nav";
import { useRecorder } from "../../../services/recorder";
import { persistAttachment, persistAudio, readTextFile } from "../../../services/files";
import { crumb } from "../../../lib/crumbs";
import { runPipeline } from "../../../services/processing";
import { fmtClock, uid } from "../../../lib/util";
import type { Attachment, Supplement } from "../../../types";
import { FLOW, LIST, ME } from "../../../assets";
import { GlassFrame } from "../../../components/GlassFrame";
import { OrangeChip } from "../../../components/ListUI";

const SRC = {
  recording: "現場錄音",
  dictation: "業務口述",
  text: "文字輸入",
} as const;

// 補充資料:主要記錄(錄音/口述/文字)完成後,可再後補口述、文字、照片與檔案,一起交給 AI 整理。
// 待確認的紀錄也可回到這裡補充,再重新整理。
export default function SupplementScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useAppState();
  const v = visitById(s, id);
  const rec = useRecorder();
  const [mode, setMode] = useState<"dictation" | "text" | null>(null);
  const [draft, setDraft] = useState("");
  const [audio, setAudio] = useState<{ uri?: string; durationMs?: number }>({});
  const [busy, setBusy] = useState(false);
  // 剛記錄完、還沒送出(草稿)時返回:先確認,確定放棄才刪除這筆紀錄;從確認頁進來補充的則直接返回
  const isDraft = v?.status === "draft";
  const allowLeave = useLeaveGuard({
    dirty: isDraft,
    confirm: () => confirmDialog({ title: "要放棄這筆拜訪紀錄嗎?", message: "還沒送出整理,錄音、口述和補充的內容都會刪除。", ok: "放棄", cancel: "繼續編輯", danger: true }),
    onLeave: async () => {
      if (rec.phase === "recording" || rec.phase === "paused") await rec.stop();
      if (isDraft) discardDraft(id);
    },
  });
  const nSup = v?.raw.supplements?.length || 0;
  const nAtt = v?.raw.attachments?.length || 0;
  // 畫面真的畫出來之後才記(如果在畫面更新時當掉,紀錄就會停在上一步)
  useEffect(() => {
    crumb(`畫面:後補內容 ${nSup} 筆、檔案 ${nAtt} 個`);
  }, [nSup, nAtt]);
  if (!v) return null;
  const c = customerById(s, v.customerId);
  const supplements = v.raw.supplements || [];
  const attachments = v.raw.attachments || [];
  const rerun = v.status === "pending_confirm" || v.status === "failed";
  const recording = rec.phase === "recording" || rec.phase === "paused";

  const main =
    v.source === "recording"
      ? v.raw.audioImported
        ? `匯入錄音 ${v.raw.audioImported.name}${v.raw.audioDurationMs ? `(${fmtClock(v.raw.audioDurationMs)})` : ""}`
        : `現場錄音 ${fmtClock(v.raw.audioDurationMs || 0)}${(v.raw.audioParts?.length || 0) > 1 ? `(${v.raw.audioParts?.length} 段)` : ""}`
      : v.source === "dictation"
        ? `業務口述 ${(v.raw.dictation || []).length} 題${v.raw.text ? "+自由補充" : ""}`
        : `文字 ${(v.raw.text || "").length} 字`;

  const addAttachments = (items: Attachment[]) =>
    patchRaw(v.id, { attachments: [...attachments, ...items] });

  const pickPhotos = async (camera: boolean) => {
    crumb(`照片:開${camera ? "相機" : "相簿"}`);
    try {
      if (camera) {
        const p = await ImagePicker.requestCameraPermissionsAsync();
        if (!p.granted) {
          alertDialog(
            "相機權限已關閉",
            "請到手機設定開啟相機權限,或改從相簿選擇。",
          );
          return;
        }
      }
      const opts: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["images"],
        quality: 0.7,
        allowsMultipleSelection: !camera && !MOBILE_WEB,
        selectionLimit: 10,
      };
      const r = camera
        ? await ImagePicker.launchCameraAsync(opts)
        : await ImagePicker.launchImageLibraryAsync(opts);
      if (r.canceled) return;
      addAttachments(
        r.assets.map((a, i) => {
          const name = a.fileName || `照片_${Date.now()}_${i + 1}.jpg`;
          return {
            id: uid("att"),
            kind: "photo",
            name,
            uri: persistAttachment(a.uri, name),
            mimeType: a.mimeType || "image/jpeg",
            size: a.fileSize,
            addedAt: new Date().toISOString(),
          };
        }),
      );
    } catch {
      alertDialog(
        "無法開啟",
        camera ? "這台裝置無法使用相機,請改從相簿選擇。" : "無法開啟相簿。",
      );
    }
  };

  const pickFiles = async () => {
    crumb("上傳檔案:開選擇器");
    try {
      const r = await pickDocument({
        // 手機瀏覽器一次選一個:iPhone 在選擇器裡連選多個(尤其要從 iCloud 下載的檔案)時,
        // 會把背景的網頁關掉重新載入(選到第三個左右畫面閃白、退回去)
        multiple: !MOBILE_WEB,
      });
      crumb(`上傳檔案:選好 ${r.canceled ? "取消" : (r.assets || []).map((a) => `${a.name}(${a.size})`).join(",")}`);
      if (r.canceled) return;
      addAttachments(
        r.assets.map((a) => ({
          id: uid("att"),
          kind: a.mimeType?.startsWith("image/") ? "photo" : "file",
          name: a.name,
          uri: persistAttachment(a.uri, a.name),
          mimeType: a.mimeType,
          size: a.size,
          addedAt: new Date().toISOString(),
        })),
      );
    } catch {
      alertDialog("無法開啟", "無法選擇檔案。");
    }
  };

  const saveSupplement = async () => {
    let a = audio;
    if (recording) {
      const r = await rec.stop();
      if (r.uri)
        a = {
          uri: persistAudio(r.uri, `${v.id}_${uid("sup")}`),
          durationMs: r.durationMs,
        };
    }
    if (!draft.trim() && !a.uri) {
      setMode(null);
      return;
    }
    const sp: Supplement = {
      id: uid("sup"),
      kind: mode === "text" ? "text" : "dictation",
      text: draft.trim(),
      audioUri: a.uri,
      durationMs: a.durationMs,
      addedAt: new Date().toISOString(),
    };
    crumb(`補充${sp.kind === "text" ? "文字" : "口述"}:加入 ${sp.text.length} 字`);
    patchRaw(v.id, { supplements: [...supplements, sp] });
    crumb("補充:已存入");
    setDraft("");
    setAudio({});
    setMode(null);
  };

  const submit = async () => {
    if (rerun) {
      const ok = await confirmDialog({
        title: "重新整理這筆紀錄?",
        message:
          "AI 會把原本內容和補充資料一起重新整理。你在確認頁做過的修改會被新的整理結果取代。",
        ok: "重新整理",
      });
      if (!ok) return;
      patchVisit(v.id, { ai: undefined });
    }
    setBusy(true);
    markSubmitted(v.id);
    runPipeline(v.id);
    allowLeave();
    router.replace(`/visit/${v.id}/processing`);
  };

  const actions: { img: number; label: string; onPress: () => void }[] = [
    { img: FLOW.supMic, label: "補充口述", onPress: () => setMode("dictation") },
    { img: FLOW.supText, label: "補充文字", onPress: () => setMode("text") },
    { img: FLOW.supCamera, label: "拍照", onPress: () => pickPhotos(true) },
    { img: FLOW.supGallery, label: "相簿照片", onPress: () => pickPhotos(false) },
    { img: FLOW.supUpload, label: "上傳檔案", onPress: pickFiles },
  ];

  return (
    <Screen
      bg="base"
      header={
        <Header title="補充資料" sub={c?.name} />
      }
      footer={
        <Button
          title={rerun ? "重新整理" : "送出整理"}
          img={ME.ai}
          loading={busy}
          onPress={submit}
        />
      }
    >
      <GlassFrame kind="big" padding={16} style={{ marginTop: SP.lg }} overlay={<Image source={LIST.glowBR} style={styles.glow} pointerEvents="none" />}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Image source={FLOW.supFolder} style={{ width: 64, height: 64 }} />
          <View style={{ flex: 1, marginLeft: SP.md }}>
            <Txt size={T.h3} weight="800">
              主要內容
            </Txt>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
              <OrangeChip label={v.raw.audioImported ? "匯入錄音" : SRC[v.source]} />
              <Txt weight="700">{main}</Txt>
            </View>
          </View>
        </View>
      </GlassFrame>

      <View style={styles.actions}>
        {actions.map((a) => (
          <Pressable
            key={a.label}
            onPress={() => {
              crumb(`按鈕:${a.label}`);
              a.onPress();
            }}
            style={({ pressed }) => [
              styles.action,
              { opacity: pressed ? 0.75 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] },
            ]}
          >
            <GlassFrame kind="mini" padding={0} style={{ flex: 1 }}>
              <View style={styles.actionIn}>
                <Image source={a.img} style={{ width: 54, height: 54 }} />
                <Txt size={T.small} weight="800" style={{ marginTop: 4 }}>
                  {a.label}
                </Txt>
              </View>
            </GlassFrame>
          </Pressable>
        ))}
      </View>

      {supplements.length ? (
        <>
          <SectionTitle title={`後補內容(${supplements.length})`} />
          {supplements.map((sp) => (
            <GlassFrame key={sp.id} kind="row" padding={12} style={{ marginBottom: SP.sm }}>
              <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
                <Image source={sp.kind === "text" ? FLOW.supText : FLOW.supMic} style={{ width: 40, height: 40 }} />
                <View style={styles.vsep} />
                <View style={{ flex: 1 }}>
                  <OrangeChip
                    label={
                      sp.kind === "text"
                        ? "補充文字"
                        : `補充口述${sp.durationMs ? ` ${fmtClock(sp.durationMs).slice(3)}` : ""}`
                    }
                  />
                  {sp.text ? (
                    // 長文字用字數截斷,不用 numberOfLines(-webkit-line-clamp):iPhone Safari 遇到長段中文+多行截斷
                    // 可能讓網頁當掉重新載入(按「加入」後白畫面、補充內容不見)
                    <Txt size={T.small} style={{ marginTop: 6 }}>
                      {sp.text.length > 140 ? `${sp.text.slice(0, 140)}…` : sp.text}
                    </Txt>
                  ) : (
                    <Txt size={T.small} color={C.text3} style={{ marginTop: 6 }}>
                      (錄音)
                    </Txt>
                  )}
                </View>
                <IconButton
                  name="trash"
                  size={18}
                  color={C.text2}
                  label="刪除"
                  onPress={() =>
                    patchRaw(v.id, {
                      supplements: supplements.filter((x) => x.id !== sp.id),
                    })
                  }
                />
              </View>
            </GlassFrame>
          ))}
        </>
      ) : null}

      {attachments.length ? (
        <>
          <SectionTitle title={`照片與檔案(${attachments.length})`} />
          <AttachmentList
            items={attachments}
            onRemove={(aid) =>
              patchRaw(v.id, {
                attachments: attachments.filter((x) => x.id !== aid),
              })
            }
          />
        </>
      ) : null}


      <Sheet
        visible={!!mode}
        onClose={() => setMode(null)}
        title={mode === "text" ? "補充文字" : "補充口述"}
        footer={
          <Button
            title="加入"
            onPress={saveSupplement}
            disabled={!draft.trim() && !audio.uri && !recording}
          />
        }
      >
        {mode === "dictation" ? (
          <View style={{ alignItems: "center", marginBottom: SP.md }}>
            <TimerFrame
              ms={recording ? rec.durationMs : audio.durationMs || 0}
              width={200}
            />
            <View style={{ height: SP.sm }} />
            <RecordButton
              size={88}
              state={
                rec.permission === "denied"
                  ? "locked"
                  : recording
                    ? "recording"
                    : "idle"
              }
              onPress={async () => {
                if (recording) {
                  const r = await rec.stop();
                  if (r.uri)
                    setAudio({
                      uri: persistAudio(r.uri, `${v.id}_${uid("sup")}`),
                      durationMs: r.durationMs,
                    });
                } else rec.start();
              }}
            />
            <Txt size={T.small} color={C.text2} style={{ marginTop: SP.xs }}>
              {recording
                ? "口述中,點一下停止"
                : audio.uri
                  ? "已錄好,可再補充文字"
                  : "點一下開始口述"}
            </Txt>
          </View>
        ) : null}
        <Field
          label={mode === "text" ? "內容" : "補充文字(選填,可用鍵盤語音輸入)"}
          multiline
          value={draft}
          onChangeText={setDraft}
          placeholder="例:客戶另外提到希望先試機一週"
        />
        {mode === "text" ? (
          <Button
            title="從文字檔匯入(.txt)"
            small
            variant="secondary"
            icon="paste"
            style={{ marginTop: SP.sm }}
            onPress={async () => {
              crumb("文字檔匯入:開選擇器");
              try {
                const r = await pickDocument({ type: ["text/plain", ".txt"] });
                if (r.canceled || !r.assets?.[0]) return;
                crumb(`文字檔匯入:選好 ${r.assets[0].name}(${r.assets[0].size})`);
                const txt = await readTextFile(r.assets[0].uri, r.assets[0].file);
                releasePicked(r.assets[0].uri);
                crumb(`文字檔匯入:讀到 ${txt.length} 字`);
                if (!txt) return alertDialog("沒有內容", "這個檔案是空的。");
                setDraft((d) => (d.trim() ? `${d.trim()}\n${txt}` : txt));
              } catch {
                alertDialog("無法讀取", "請選擇 .txt 文字檔(UTF-8)。");
              }
            }}
          />
        ) : null}
      </Sheet>
    </Screen>
  );
}

/** 手機瀏覽器(iPhone/Android 用網頁開):記憶體少,選檔一次一個 */
const MOBILE_WEB =
  Platform.OS === "web" && typeof navigator !== "undefined" && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

const styles = StyleSheet.create({
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SP.sm,
    marginTop: SP.lg,
  },
  action: { width: "31.5%", flexGrow: 1, height: 104 },
  actionIn: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 8 },
  glow: { position: "absolute", right: 0, bottom: 0, width: 160, height: 110 },
  vsep: { width: 1, height: 36, backgroundColor: "rgba(0,229,255,0.35)", marginHorizontal: SP.md },
});
