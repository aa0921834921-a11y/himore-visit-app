import React, { useMemo, useState } from "react";
import { Image, ImageSourcePropType, Pressable, StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import {
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
} from "expo-audio";
import { Header, Screen } from "../../components/Screen";
import {
  Button,
  Chip,
  Icon,
  ListRow,
  Notice,
  Row,
  Txt,
} from "../../components/ui";
import { CustomerPicker } from "../../components/Pickers";
import { BusinessCardFlow } from "../../components/BusinessCard";
import { Sheet } from "../../components/Sheet";
import { confirmDialog } from "../../components/Dialog";
import { C, R, SP, T } from "../../theme";
import { useAppState } from "../../store/store";
import {
  currentUser,
  customerById,
  customerVisitType,
  questionById,
  scheduleById,
  setById,
  suggestedSetId,
  todaySchedules,
  visitById,
} from "../../store/selectors";
import { createDraftVisit } from "../../store/actions";
import type { InputSource } from "../../types";
import { HOME_UI, LIST, RUI, type IconName } from "../../assets";
import { GlassFrame } from "../../components/GlassFrame";
import { BigOrangeButton, ChoiceRow, CustomerCard, DarkChip, GlowChip, OrangeChip, PageHead } from "../../components/ListUI";

// S03 開始記錄(文案 T-S03-01~T-S03-11)。原 S07 補充資訊併入本頁:客戶與題組可略過。

type Method = InputSource | "import";

const SOURCES: { key: Method; icon: IconName; img: ImageSourcePropType; title: string; sub: string }[] = [
  { key: "recording", icon: "mic", img: RUI.mic, title: "錄音", sub: "需先取得客戶同意" },
  {
    key: "import",
    icon: "upload",
    img: RUI.upload,
    title: "匯入錄音檔",
    sub: "用手機內建錄音 App 錄好(適合長時間拜訪)",
  },
  {
    key: "dictation",
    icon: "dictate",
    img: RUI.dictate,
    title: "業務口述",
    sub: "拜訪後由我口述(建議)",
  },
  { key: "text", icon: "text", img: RUI.text, title: "文字輸入", sub: "手動輸入拜訪內容" },
];

export default function StartRecord() {
  const params = useLocalSearchParams<{
    scheduleId?: string;
    customerId?: string;
    questionSetId?: string;
    adhoc?: string;
  }>();
  const s = useAppState();
  const me = currentUser(s);
  const [scheduleId, setScheduleId] = useState<string | undefined>(
    params.scheduleId,
  );
  const [adhoc, setAdhoc] = useState(
    params.adhoc === "1" || !!params.customerId,
  );
  const [customerId, setCustomerId] = useState<string | undefined>(
    params.customerId,
  );
  const [questionSetId, setQuestionSetId] = useState<string | undefined>(
    params.questionSetId,
  );
  const [source, setSource] = useState<Method>("dictation");
  const [pickCustomer, setPickCustomer] = useState(false);
  const [pickSet, setPickSet] = useState(false);
  const [cardOpen, setCardOpen] = useState(false);
  const [showQs, setShowQs] = useState(false); // 查看題組的題目

  const sch = scheduleById(s, scheduleId);
  const todays = useMemo(
    () =>
      me
        ? todaySchedules(s, me.id).filter(
            (x) =>
              !visitById(s, x.visitId) ||
              visitById(s, x.visitId)?.status === "draft",
          )
        : [],
    [s, me],
  );
  const selecting = !sch && !adhoc && todays.length > 0;

  const cId = sch?.customerId || customerId;
  const qsId = sch?.questionSetId || questionSetId;
  const customer = customerById(s, cId);
  const set = setById(s, qsId);
  const requiredCount = set?.items.filter((i) => i.required).length || 0;
  const visitType = sch?.visitType || customerVisitType(s, cId);

  const start = async () => {
    if (source === "recording" || source === "dictation") {
      try {
        let p = await getRecordingPermissionsAsync();
        if (!p.granted && p.canAskAgain !== false)
          p = await requestRecordingPermissionsAsync();
        if (!p.granted) {
          if (source === "recording") {
            const ok = await confirmDialog({
              title: "麥克風權限已關閉",
              message:
                "無法錄音。請到手機設定開啟麥克風權限,或先改用文字輸入。",
              ok: "改用文字輸入",
              cancel: "取消",
            });
            if (!ok) return;
            setSource("text");
            return;
          }
        }
      } catch {
        // 網頁或模擬器沒有麥克風時,口述仍可用打字
      }
    }
    // 若此行程已有未完成的草稿,沿用
    const src: InputSource = source === "import" ? "recording" : source;
    const existing = sch?.visitId ? visitById(s, sch.visitId) : undefined;
    const v =
      existing && existing.status === "draft" && existing.source === src
        ? existing
        : createDraftVisit({
            scheduleId: sch?.id,
            customerId: cId,
            questionSetId: qsId,
            source: src,
          });
    if (source === "import")
      router.replace({ pathname: "/record/import", params: { visitId: v.id } });
    else if (
      source === "recording" &&
      v.raw.consent &&
      v.raw.audioParts?.length
    )
      router.replace({
        pathname: "/record/recording",
        params: { visitId: v.id },
      });
    else if (source === "recording")
      router.replace({
        pathname: "/record/consent",
        params: { visitId: v.id },
      });
    else if (source === "dictation")
      router.replace({
        pathname: "/record/dictate",
        params: { visitId: v.id },
      });
    else
      router.replace({ pathname: "/record/text", params: { visitId: v.id } });
  };

  return (
    <Screen
      bg="base"
      header={<Header title="開始記錄" />}
      footer={
        selecting ? undefined : (
          <BigOrangeButton
            title="開始記錄"
            icon={SOURCES.find((x) => x.key === source)?.img}
            onPress={start}
          />
        )
      }
    >
      {selecting ? (
        <>
          <View style={styles.selHead}>
            <Image source={LIST.icCalendar} style={{ width: 26, height: 26, tintColor: C.teal }} />
            <Txt size={T.h2} weight="800">
              選擇今日拜訪
            </Txt>
          </View>
          {todays.map((x) => {
            const c = customerById(s, x.customerId);
            return (
              <CustomerCard
                key={x.id}
                name={`${x.time}  ${c?.name || "未指定客戶"}`}
                icon={c ? undefined : LIST.docClock}
                sub={`題組:${setById(s, x.questionSetId)?.name || "未指定"}・${x.visitType}`}
                subIcon={false}
                chevron
                onPress={() => setScheduleId(x.id)}
              />
            );
          })}
          <View style={{ marginTop: SP.sm }}>
            <BigOrangeButton title="這是臨時拜訪" onPress={() => setAdhoc(true)} />
          </View>
        </>
      ) : (
        <>
          <GlassFrame kind="big" padding={14} style={{ marginTop: SP.sm }} overlay={<Image source={LIST.glowBR} style={styles.glow} resizeMode="stretch" />}>
            <View style={{ flexDirection: "row" }}>
              {customer ? (
                <>
                  <View style={styles.avatar}>
                    <Image source={LIST.avatarRing} style={{ position: "absolute", left: 0, top: 0, width: 64, height: 64 }} />
                    <Txt size={26} weight="800" color="#EAF6F8">
                      {customer.name.charAt(0)}
                    </Txt>
                  </View>
                  <View style={styles.vsep} />
                </>
              ) : null}
              <View style={{ flex: 1 }}>
                <Row style={{ justifyContent: "space-between" }}>
                  <GlowChip tone="teal" label="客戶" />
                  <DarkChip label={sch ? "已安排" : "可略過"} />
                </Row>
                <Pressable disabled={!!sch} onPress={() => setPickCustomer(true)} style={styles.pick}>
                  <Txt size={customer ? 22 : T.body} weight="800" style={{ flex: 1 }} color={customer ? C.text : C.text3}>
                    {customer?.name || "選擇客戶(可稍後由 AI 建議)"}
                  </Txt>
                  {!sch ? <Image source={HOME_UI.chevron} style={styles.down} /> : null}
                </Pressable>
                <View style={styles.kv}>
                  <Image source={LIST.icPeople} style={[styles.kvIcon, { tintColor: "#EEF3F5" }]} />
                  <Txt size={T.small} color={C.text2} style={{ width: 70 }}>
                    拜訪類型
                  </Txt>
                  <Txt weight="800">{visitType}</Txt>
                </View>
                <Pressable disabled={!!sch} onPress={() => setPickSet(true)} style={styles.kv}>
                  <Image source={RUI.layers} style={styles.kvIcon} />
                  <Txt size={T.small} color={C.text2} style={{ width: 70 }}>
                    題組
                  </Txt>
                  <Txt weight="700" style={{ flex: 1 }} numberOfLines={2} color={set ? C.text : C.text3}>
                    {set?.name || (sch ? "未指定" : "選擇題組(可略過)")}
                  </Txt>
                </Pressable>
              </View>
            </View>
            {!sch && !customer ? (
              // 初次拜訪的新客戶:現場拍名片,自動建立客戶並帶入這次拜訪
              <Pressable onPress={() => setCardOpen(true)} style={styles.cardBtn} accessibilityRole="button" accessibilityLabel="拍名片建立新客戶">
                <Icon name="photo" size={20} color={C.teal} />
                <View style={{ flex: 1 }}>
                  <Txt weight="700" color={C.teal}>
                    拍名片建立新客戶
                  </Txt>
                  <Txt size={T.tiny + 1} color={C.text2}>
                    初次拜訪適用:AI 讀出公司與聯絡人,建立後自動帶入
                  </Txt>
                </View>
                <Image source={HOME_UI.chevron} style={{ width: 14, height: 14 }} />
              </Pressable>
            ) : null}
            {set ? (
              <Row gap={SP.md} style={{ marginTop: SP.md, justifyContent: "center" }}>
                <OrangeChip label={`必答題 ${requiredCount} 題`} icon={RUI.check} />
                <Pressable onPress={() => setShowQs(true)} accessibilityRole="button" accessibilityLabel="查看題目">
                  <DarkChip label={`共 ${set.items.length} 題 ›`} icon={RUI.list} />
                </Pressable>
              </Row>
            ) : null}
            {sch ? (
              <Txt size={T.tiny + 1} color={C.text3} style={{ marginTop: SP.md }}>
                客戶、類型與題組由管理者安排,無法修改
              </Txt>
            ) : null}
          </GlassFrame>

          <View style={{ marginTop: SP.lg }}>
            <PageHead title="記錄方式" small />
          </View>
          {SOURCES.map((x) => (
            <ChoiceRow key={x.key} title={x.title} sub={x.sub} icon={x.img} on={source === x.key} onPress={() => setSource(x.key)} />
          ))}
          {source === "recording" ? (
            <Notice
              tone="yellow"
              text="選擇錄音後會先顯示錄音同意聲明;客戶不同意時可改用口述。錄音中可以關掉螢幕,會繼續錄(App 版)。"
            />
          ) : null}
          {source === "import" ? (
            <Notice
              tone="gray"
              text="iPhone 網頁版螢幕一關就無法錄音,長時間拜訪建議用「語音備忘錄」錄好再匯入。"
            />
          ) : null}
        </>
      )}

      {/* 題組的題目清單:業務出發前可以先看要問什麼 */}
      <Sheet visible={showQs} onClose={() => setShowQs(false)} title={set?.name || "題目"}>
        {set?.items.map((it, i) => {
          const q = questionById(s, it.questionId);
          if (!q) return null;
          return (
            <View key={it.questionId} style={styles.qRow}>
              <View style={styles.qNo}>
                <Txt size={T.small} weight="800" color={C.teal}>
                  {q.code || i + 1}
                </Txt>
              </View>
              <View style={{ flex: 1 }}>
                <Txt weight="700">{q.text}</Txt>
                {q.hint ? (
                  <Txt size={T.small} color={C.text2} style={{ marginTop: 2 }}>
                    希望帶回:{q.hint}
                  </Txt>
                ) : null}
              </View>
              {it.required ? <GlowChip tone="orange" label="必答" /> : null}
            </View>
          );
        })}
      </Sheet>
      <BusinessCardFlow
        visible={cardOpen}
        onClose={() => setCardOpen(false)}
        onDone={(c) => {
          setCustomerId(c.id);
          // 新客戶=初次拜訪,沒選題組時自動帶入初訪預設題組(Q1–Q6)
          if (!questionSetId) setQuestionSetId(suggestedSetId(s, c.id, "初次"));
          setCardOpen(false);
        }}
      />
      <CustomerPicker
        visible={pickCustomer}
        selectedId={customerId}
        onClose={() => setPickCustomer(false)}
        onPick={(c) => {
          setCustomerId(c.id);
          if (!questionSetId) setQuestionSetId(suggestedSetId(s, c.id, customerVisitType(s, c.id)));
          setPickCustomer(false);
        }}
      />
      <Sheet
        visible={pickSet}
        onClose={() => setPickSet(false)}
        title="選擇題組"
      >
        {s.questionSets
          .filter(
            (x) =>
              x.active &&
              ((x.scope || "template") === "template" ||
                x.customerId === customerId),
          )
          .map((x) => (
            <ListRow
              key={x.id}
              title={`${x.scope === "customer" ? "專屬・" : ""}${x.name}`}
              sub={`共 ${x.items.length} 題・必答 ${x.items.filter((i) => i.required).length} 題`}
              onPress={() => {
                setQuestionSetId(x.id);
                setPickSet(false);
              }}
              right={
                x.id === questionSetId ? (
                  <Chip label="已選" tone="teal" />
                ) : undefined
              }
            />
          ))}
        <Button
          title="不使用題組"
          variant="ghost"
          onPress={() => {
            setQuestionSetId(undefined);
            setPickSet(false);
          }}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  qRow: { flexDirection: "row", alignItems: "flex-start", gap: SP.md, paddingVertical: SP.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "rgba(0,229,255,0.2)" },
  qNo: { width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, borderColor: "rgba(0,229,255,0.6)", alignItems: "center", justifyContent: "center" },
  selHead: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: SP.md, marginBottom: SP.md },
  glow: { position: "absolute", right: -4, bottom: -7, width: 200, height: 200 * (247 / 600), opacity: 0.9 },
  avatar: { width: 64, height: 64, alignItems: "center", justifyContent: "center", alignSelf: "center" },
  vsep: { width: 1, backgroundColor: "rgba(0,229,255,0.3)", marginHorizontal: SP.md },
  down: { width: 16, height: 16, transform: [{ rotate: "90deg" }], opacity: 0.85 },
  kv: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  kvIcon: { width: 18, height: 18 },
  cardBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: SP.md,
    marginTop: SP.xs,
    marginBottom: SP.sm,
    paddingVertical: SP.md,
    paddingHorizontal: SP.md,
    borderRadius: R.md,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: C.tealLine,
    backgroundColor: C.tealDim,
  },
  pick: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: SP.sm,
    marginBottom: SP.xs,
  },
  source: {
    flexDirection: "row",
    alignItems: "center",
    gap: SP.md,
    padding: SP.lg,
    borderRadius: R.lg,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: "rgba(9,33,43,0.94)",
    marginBottom: SP.md,
  },
  sourceOn: { borderColor: C.orange, backgroundColor: "rgba(40,24,12,0.6)" },
  sourceIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: C.line,
    alignItems: "center",
    justifyContent: "center",
  },
});
