import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import {
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
} from "expo-audio";
import { Header, Screen } from "../../components/Screen";
import {
  Button,
  Card,
  Chip,
  Icon,
  KeyValue,
  ListRow,
  Notice,
  Row,
  SectionTitle,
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
  scheduleById,
  setById,
  suggestedSetId,
  todaySchedules,
  visitById,
} from "../../store/selectors";
import { createDraftVisit } from "../../store/actions";
import type { InputSource } from "../../types";
import type { IconName } from "../../assets";

// S03 開始記錄(文案 T-S03-01~T-S03-11)。原 S07 補充資訊併入本頁:客戶與題組可略過。

type Method = InputSource | "import";

const SOURCES: { key: Method; icon: IconName; title: string; sub: string }[] = [
  { key: "recording", icon: "mic", title: "錄音", sub: "需先取得客戶同意" },
  {
    key: "import",
    icon: "upload",
    title: "匯入錄音檔",
    sub: "用手機內建錄音 App 錄好(適合長時間拜訪)",
  },
  {
    key: "dictation",
    icon: "dictate",
    title: "業務口述",
    sub: "拜訪後由我口述(建議)",
  },
  { key: "text", icon: "text", title: "文字輸入", sub: "手動輸入拜訪內容" },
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
          <Button
            title="開始記錄"
            icon={SOURCES.find((x) => x.key === source)?.icon}
            onPress={start}
          />
        )
      }
    >
      {selecting ? (
        <>
          <SectionTitle title="選擇今日拜訪" />
          {todays.map((x) => {
            const c = customerById(s, x.customerId);
            return (
              <ListRow
                key={x.id}
                title={`${x.time} ${c?.name || ""}`}
                sub={`題組:${setById(s, x.questionSetId)?.name || "未指定"}・${x.visitType}`}
                onPress={() => setScheduleId(x.id)}
              />
            );
          })}
          <Button
            title="這是臨時拜訪"
            variant="secondary"
            onPress={() => setAdhoc(true)}
            style={{ marginTop: SP.md }}
          />
        </>
      ) : (
        <>
          <Card style={{ marginTop: SP.lg }}>
            <Row style={{ justifyContent: "space-between" }}>
              <Txt size={T.small} color={C.text2}>
                客戶
              </Txt>
              {sch ? (
                <Chip label="已安排" tone="gray" icon="lock" />
              ) : (
                <Chip label="可略過" tone="gray" />
              )}
            </Row>
            <Pressable
              disabled={!!sch}
              onPress={() => setPickCustomer(true)}
              style={styles.pick}
            >
              <Txt
                size={T.h3}
                weight="700"
                style={{ flex: 1 }}
                color={customer ? C.text : C.text3}
              >
                {customer?.name || "選擇客戶(可稍後由 AI 建議)"}
              </Txt>
              {!sch ? <Icon name="down" size={18} color={C.text2} /> : null}
            </Pressable>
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
                <Icon name="right" size={16} color={C.teal} />
              </Pressable>
            ) : null}
            <KeyValue k="拜訪類型" v={visitType} />
            <Pressable disabled={!!sch} onPress={() => setPickSet(true)}>
              <KeyValue
                k="題組"
                v={set?.name || (sch ? "未指定" : "選擇題組(可略過)")}
              />
            </Pressable>
            {set ? (
              <Row style={{ marginTop: SP.xs }}>
                <Chip label={`必答題 ${requiredCount} 題`} tone="orange" />
                <Chip label={`共 ${set.items.length} 題`} tone="gray" />
              </Row>
            ) : null}
            {sch ? (
              <Txt
                size={T.tiny + 1}
                color={C.text3}
                style={{ marginTop: SP.md }}
              >
                客戶、類型與題組由管理者安排,無法修改
              </Txt>
            ) : null}
          </Card>

          <SectionTitle title="記錄方式" />
          {SOURCES.map((x) => {
            const on = source === x.key;
            return (
              <Pressable
                key={x.key}
                onPress={() => setSource(x.key)}
                style={[styles.source, on && styles.sourceOn]}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
              >
                <View
                  style={[
                    styles.sourceIcon,
                    on && {
                      borderColor: C.orange,
                      backgroundColor: C.orangeDim,
                    },
                  ]}
                >
                  <Icon
                    name={x.icon}
                    size={26}
                    color={on ? C.orange : C.text2}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Txt size={T.h3} weight="700">
                    {x.title}
                  </Txt>
                  <Txt size={T.small} color={C.text2}>
                    {x.sub}
                  </Txt>
                </View>
                {on ? <Icon name="check" size={22} color={C.orange} /> : null}
              </Pressable>
            );
          })}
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
