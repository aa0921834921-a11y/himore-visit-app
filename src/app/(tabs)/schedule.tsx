import React, { useContext, useMemo, useState } from "react";
import {
  Animated,
  Image,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Header, Screen } from "../../components/Screen";
import { Button, Row, Txt } from "../../components/ui";
import { GlassFrame } from "../../components/GlassFrame";
import { GlassSegment, GlowChip, OrangeChip } from "../../components/ListUI";
import { NineImage } from "../../components/NineImage";
import { ScheduleSheet } from "../../components/ScheduleSheet";
import { confirmDialog, promptDialog } from "../../components/Dialog";
import { TabSpace } from "../../components/tabSpace";
import { CAL, HOME_UI, LIST, ME, RUI, SCHED } from "../../assets";
import { C, SP, T } from "../../theme";
import { showToast, useAppState } from "../../store/store";
import { cancelSchedule, reorderSchedules } from "../../store/actions";
import {
  currentUser,
  customerById,
  isManagerArranged,
  scheduleStatus,
  setById,
} from "../../store/selectors";
import { addDays, parseYmd, ymd } from "../../lib/util";
import type { Schedule } from "../../types";

const WEEK = ["一", "二", "三", "四", "五", "六", "日"];
const mondayOf = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));
const md = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}`;
type Mode = "day" | "week" | "month";

// 我的行程(GPT 設計稿):業務自己安排每天的拜訪;週曆切換日期、時間軸清單、拖拉調整順序、✕ 取消(要填原因)
// 檢視可切換「日/週/月」:週=一週行程依日期列出;月=月曆看每天幾場,點日期回到那天的日檢視,下方列出整個月,方便找以前的行程
// 主管在後台安排的行程會標「主管安排」。資料透過中央資料伺服器同步到後台行事曆。
export default function MySchedule() {
  const s = useAppState();
  const me = currentUser(s);
  const params = useLocalSearchParams<{ date?: string }>();
  const tabSpace = useContext(TabSpace);
  const [day, setDay] = useState(
    params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date)
      ? params.date
      : ymd(),
  );
  const [weekStart, setWeekStart] = useState(() => mondayOf(parseYmd(day)));
  const [mode, setMode] = useState<Mode>("day");
  const [sheet, setSheetRaw] = useState<{
    editing?: Schedule;
    key: number;
  } | null>(null);
  const setSheet = (v: { editing?: Schedule } | null) =>
    setSheetRaw(v ? { ...v, key: Date.now() } : null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragY] = useState(() => new Animated.Value(0));
  // 各卡片的位置(拖拉放開時判斷落點);只在事件中讀寫,不影響畫面
  const [layouts] = useState<{
    current: Record<string, { y: number; h: number }>;
    dragAt: number;
  }>(() => ({ current: {}, dragAt: 0 }));

  const mine = useMemo(
    () => s.schedules.filter((x) => x.salesId === me?.id),
    [s.schedules, me?.id],
  );
  const items = useMemo(
    () =>
      mine
        .filter((x) => x.date === day)
        .sort((a, b) => a.time.localeCompare(b.time)),
    [mine, day],
  );
  const active = items.filter((x) => x.status !== "cancelled");
  const movable = items.filter((x) => scheduleStatus(s, x) === "scheduled");

  const days = Array.from({ length: 7 }, (_, i) => ymd(addDays(weekStart, i)));
  const has = (d: string) =>
    mine.some((x) => x.date === d && x.status !== "cancelled");

  const d0 = parseYmd(day);
  const goWeek = (n: number) => {
    setWeekStart(addDays(weekStart, n * 7));
    setDay(ymd(addDays(parseYmd(day), n * 7)));
  };
  const goToday = () => {
    setDay(ymd());
    setWeekStart(mondayOf(new Date()));
  };
  // ‹ ›:日、週檢視一次一週;月檢視一次一個月(回到本月時停在今天)
  const go = (n: number) => {
    if (mode !== "month") return goWeek(n);
    const first = new Date(d0.getFullYear(), d0.getMonth() + n, 1);
    const t = new Date();
    const nd =
      first.getFullYear() === t.getFullYear() &&
      first.getMonth() === t.getMonth()
        ? t
        : first;
    setDay(ymd(nd));
    setWeekStart(mondayOf(nd));
  };
  // 從週、月檢視點某一天:切回那天的日檢視
  const pick = (d: string) => {
    setDay(d);
    setWeekStart(mondayOf(parseYmd(d)));
    setMode("day");
  };
  const sortByTime = (list: Schedule[]) =>
    [...list].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const groupByDate = (list: Schedule[]) => {
    const out: { d: string; list: Schedule[] }[] = [];
    sortByTime(list).forEach((x) => {
      const g = out[out.length - 1];
      if (g && g.d === x.date) g.list.push(x);
      else out.push({ d: x.date, list: [x] });
    });
    return out;
  };
  const countOf = (list: Schedule[]) =>
    list.filter((x) => x.status !== "cancelled").length;

  // 週檢視
  const weekList = mine.filter((x) => days.includes(x.date));
  // 月檢視:月曆格子(週一開始)與整個月的行程
  const monthKey = day.slice(0, 7);
  const monthList = mine.filter((x) => x.date.startsWith(monthKey));
  const gridStart = mondayOf(new Date(d0.getFullYear(), d0.getMonth(), 1));
  const gridEnd = addDays(
    mondayOf(new Date(d0.getFullYear(), d0.getMonth() + 1, 0)),
    6,
  );
  const cells: string[] = [];
  for (let x = gridStart; x <= gridEnd; x = addDays(x, 1)) cells.push(ymd(x));
  const nOn = (d: string) =>
    mine.filter((x) => x.date === d && x.status !== "cancelled").length;
  const navLabel =
    mode === "week"
      ? `${md(weekStart)} – ${md(addDays(weekStart, 6))}`
      : `${d0.getFullYear()} 年 ${d0.getMonth() + 1} 月`;
  const unit = mode === "month" ? "個月" : "週";

  const cancel = async (x: Schedule) => {
    const c = customerById(s, x.customerId);
    const reason = await promptDialog({
      title: "取消這個行程?",
      message: `${x.time} ${c?.name || ""}\n請填寫取消原因(主管在後台看得到)`,
      placeholder: "例如:客戶臨時有事,改下週",
      ok: "下一步",
    });
    if (reason === null) return;
    if (!reason.trim()) {
      showToast("請填寫取消原因", "warn");
      return;
    }
    const ok = await confirmDialog({
      title: "確定取消?",
      message: `取消後會通知到後台行事曆。\n原因:${reason.trim()}`,
      ok: "確定取消",
      cancel: "不取消",
      danger: true,
    });
    if (!ok) return;
    cancelSchedule(x.id, reason.trim());
    showToast("行程已取消", "info");
  };

  // 拖拉把手:放開時依位置決定新的順序(只在「已排定」的行程之間調整)
  // 每筆行程一個固定的手勢處理器(拖拉中重新繪製畫面也不會中斷手勢)
  const movableKey = movable.map((x) => x.id).join();
  const responders = useMemo(() => {
    const list = movableKey ? movableKey.split(",") : [];
    const out: Record<string, ReturnType<typeof PanResponder.create>> = {};
    list.forEach((id) => {
      out[id] = PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          dragY.setValue(0);
          setDragId(id);
        },
        onPanResponderMove: (_, g) => dragY.setValue(g.dy),
        onPanResponderRelease: (_, g) => {
          const me0 = layouts.current[id];
          layouts.dragAt = Date.now(); // 放開時網頁版會觸發卡片的點擊,短時間內忽略
          setDragId(null);
          dragY.setValue(0);
          if (!me0 || Math.abs(g.dy) < 12) return;
          const center = me0.y + me0.h / 2 + g.dy;
          const others = list.filter((x) => x !== id);
          let idx = others.findIndex((x) => {
            const l = layouts.current[x];
            return l && center < l.y + l.h / 2;
          });
          if (idx < 0) idx = others.length;
          const order = [...others.slice(0, idx), id, ...others.slice(idx)];
          if (order.join() !== list.join()) {
            reorderSchedules(order);
            showToast("已調整拜訪順序", "success");
          }
        },
        onPanResponderTerminate: () => {
          setDragId(null);
          dragY.setValue(0);
        },
      });
    });
    return out;
  }, [movableKey, dragY, layouts]);

  if (!me) return null;
  return (
    <Screen bg="base" scroll={false} header={<Header title="我的行程" />}>
      <ScrollView
        scrollEnabled={!dragId}
        contentContainerStyle={{
          paddingHorizontal: SP.lg,
          paddingBottom: tabSpace + SP.xl,
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* 檢視:日/週/月(和後台行事曆同一組 GPT 切換膠囊) */}
        <GlassSegment
          value={mode}
          onChange={(m) => {
            setMode(m);
            setWeekStart(mondayOf(parseYmd(day)));
          }}
          options={[
            { value: "day", label: "日" },
            { value: "week", label: "週" },
            { value: "month", label: "月" },
          ]}
          style={{ marginTop: SP.sm }}
        />
        {/* 月份/週+往前後切換 */}
        <Row gap={SP.md} style={{ marginTop: SP.md }}>
          <View style={styles.month}>
            <GlassFrame kind="row" padding={0} style={StyleSheet.absoluteFill}>
              <View />
            </GlassFrame>
            <Pressable
              onPress={() => go(-1)}
              hitSlop={10}
              accessibilityLabel={`上一${unit}`}
              style={styles.arrowBtn}
            >
              <Image
                source={HOME_UI.chevron}
                style={[styles.arrow, { transform: [{ rotate: "180deg" }] }]}
              />
            </Pressable>
            <Txt
              size={T.h3}
              weight="800"
              style={{ flex: 1, textAlign: "center" }}
            >
              {navLabel}
            </Txt>
            <Pressable
              onPress={() => go(1)}
              hitSlop={10}
              accessibilityLabel={`下一${unit}`}
              style={styles.arrowBtn}
            >
              <Image source={HOME_UI.chevron} style={styles.arrow} />
            </Pressable>
          </View>
          <Button
            title="今天"
            variant="secondary"
            small
            full={false}
            onPress={goToday}
          />
        </Row>

        {/* 週曆(日、週檢視) */}
        {mode !== "month" ? (
          <Row gap={6} style={{ marginTop: SP.md }}>
            {days.map((d, i) => {
              const on = d === day;
              return (
                <Pressable
                  key={d}
                  onPress={() => (mode === "week" ? pick(d) : setDay(d))}
                  style={styles.dayCell}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${parseYmd(d).getMonth() + 1}月${parseYmd(d).getDate()}日`}
                >
                  <Image
                    source={SCHED.day}
                    style={[
                      StyleSheet.absoluteFill,
                      styles.dayImg,
                      { opacity: on ? 0 : 1 },
                    ]}
                    resizeMode="stretch"
                  />
                  <Image
                    source={SCHED.dayOn}
                    style={[
                      StyleSheet.absoluteFill,
                      styles.dayImg,
                      { opacity: on ? 1 : 0 },
                    ]}
                    resizeMode="stretch"
                  />
                  <Txt
                    size={T.tiny + 1}
                    weight="700"
                    color={on ? "#FFF6EA" : "#D6E3E6"}
                  >
                    {WEEK[i]}
                  </Txt>
                  <Txt
                    size={20}
                    weight="800"
                    color="#FFFFFF"
                    style={{ lineHeight: 24 }}
                  >
                    {parseYmd(d).getDate()}
                  </Txt>
                  <View style={[styles.dot, { opacity: has(d) ? 1 : 0 }]} />
                </Pressable>
              );
            })}
          </Row>
        ) : null}

        {/* 月曆(月檢視):每天幾場,點日期回到那天的日檢視 */}
        {mode === "month" ? (
          <GlassFrame kind="row" padding={10} style={{ marginTop: SP.md }}>
            <View style={styles.mRow}>
              {WEEK.map((w) => (
                <Txt
                  key={w}
                  size={T.tiny + 1}
                  weight="700"
                  color={C.text2}
                  style={styles.mHead}
                >
                  {w}
                </Txt>
              ))}
            </View>
            {Array.from({ length: cells.length / 7 }, (_, r) => (
              <View key={r} style={styles.mRow}>
                {cells.slice(r * 7, r * 7 + 7).map((d) => {
                  const inMonth = d.startsWith(monthKey);
                  const n = nOn(d);
                  const isToday = d === ymd();
                  const on = d === day;
                  return (
                    <Pressable
                      key={d}
                      onPress={() => pick(d)}
                      style={[styles.mCell, !inMonth && { opacity: 0.35 }]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={`${parseYmd(d).getMonth() + 1}月${parseYmd(d).getDate()}日,${n} 場`}
                    >
                      {/* 選中的日期用後台月曆同一張 GPT 橘色光框;其他日期是暗色玻璃格,今天橘色細框 */}
                      {on ? (
                        <NineImage
                          src={CAL.sel}
                          slice={CAL.selSlice}
                          width={12}
                        />
                      ) : (
                        <View
                          style={[
                            StyleSheet.absoluteFill,
                            styles.mCellBg,
                            isToday && styles.mToday,
                          ]}
                        />
                      )}
                      <Txt
                        size={T.body}
                        weight={on || isToday ? "800" : "600"}
                        color={isToday ? "#FFB066" : "#FFFFFF"}
                      >
                        {parseYmd(d).getDate()}
                      </Txt>
                      <View style={styles.mDots}>
                        {n > 3 ? (
                          <Txt size={10} weight="800" color="#2FF0F0">
                            {n} 場
                          </Txt>
                        ) : (
                          Array.from({ length: n }, (_, k) => (
                            <View key={k} style={[styles.dot, styles.mDot]} />
                          ))
                        )}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </GlassFrame>
        ) : null}

        {/* 週、月檢視:摘要+依日期列出 */}
        {mode !== "day" ? (
          <>
            <GlassFrame kind="row" padding={10} style={{ marginTop: SP.md }}>
              <Row gap={SP.sm}>
                <Image
                  source={HOME_UI.calendar}
                  style={{ width: 24, height: 24, marginLeft: 6 }}
                />
                <View style={styles.vsep} />
                <Txt
                  size={T.h3}
                  weight="800"
                  style={{ flex: 1 }}
                  numberOfLines={1}
                >
                  {mode === "week" ? "這週" : `${d0.getMonth() + 1} 月`}共{" "}
                  {countOf(mode === "week" ? weekList : monthList)} 場
                </Txt>
                <Button
                  title="+ 新增行程"
                  small
                  full={false}
                  onPress={() => setSheet({})}
                />
              </Row>
            </GlassFrame>
            {groupByDate(mode === "week" ? weekList : monthList).length ===
            0 ? (
              <Txt color={C.text2} center style={{ marginTop: SP.xl }}>
                {mode === "week" ? "這週還沒有行程" : "這個月還沒有行程"}
              </Txt>
            ) : (
              groupByDate(mode === "week" ? weekList : monthList).map((g) => {
                const dd = parseYmd(g.d);
                return (
                  <View key={g.d} style={{ marginTop: SP.lg }}>
                    <Pressable
                      onPress={() => pick(g.d)}
                      accessibilityRole="button"
                      accessibilityLabel={`看 ${md(dd)} 的行程`}
                    >
                      <Row gap={SP.sm} style={{ marginBottom: SP.sm }}>
                        <Txt
                          size={T.h3}
                          weight="800"
                          color={g.d === ymd() ? "#FFB067" : C.text}
                        >
                          {md(dd)}({WEEK[(dd.getDay() + 6) % 7]})
                        </Txt>
                        {g.d === ymd() ? (
                          <GlowChip tone="orange" label="今天" />
                        ) : null}
                        <Txt size={T.small} color={C.text2} style={{ flex: 1 }}>
                          {countOf(g.list)} 場
                        </Txt>
                        <Image source={HOME_UI.chevron} style={styles.arrow} />
                      </Row>
                    </Pressable>
                    {g.list.map((x) => {
                      const st = scheduleStatus(s, x);
                      const c = customerById(s, x.customerId);
                      return (
                        <GlassFrame
                          key={x.id}
                          kind="row"
                          padding={12}
                          style={{
                            marginBottom: SP.sm,
                            opacity: st === "cancelled" ? 0.6 : 1,
                          }}
                          onPress={
                            st === "done" && x.visitId
                              ? () => router.push(`/visit/${x.visitId}`)
                              : st === "scheduled"
                                ? () => setSheet({ editing: x })
                                : undefined
                          }
                        >
                          <Row gap={SP.sm}>
                            <Txt
                              size={T.body}
                              weight="800"
                              style={{ width: 50 }}
                            >
                              {x.time}
                            </Txt>
                            <View style={{ flex: 1 }}>
                              <Txt
                                weight="700"
                                numberOfLines={1}
                                style={{
                                  textDecorationLine:
                                    st === "cancelled"
                                      ? "line-through"
                                      : "none",
                                }}
                              >
                                {c?.name || "未知客戶"}
                              </Txt>
                              {st === "cancelled" && x.cancelReason ? (
                                <Txt
                                  size={T.small}
                                  color="#FF9A96"
                                  numberOfLines={1}
                                >
                                  取消原因:{x.cancelReason}
                                </Txt>
                              ) : x.purpose ? (
                                <Txt
                                  size={T.small}
                                  color={C.text2}
                                  numberOfLines={1}
                                >
                                  目的:{x.purpose}
                                </Txt>
                              ) : null}
                            </View>
                            {/* 主管安排和狀態上下疊放,客戶名稱才不會被擠掉 */}
                            <View style={{ alignItems: "flex-end", gap: 6 }}>
                              {isManagerArranged(x) ? (
                                <OrangeChip label="主管安排" />
                              ) : null}
                              <GlowChip
                                tone={
                                  st === "done"
                                    ? "teal"
                                    : st === "cancelled"
                                      ? "red"
                                      : "yellow"
                                }
                                label={
                                  st === "done"
                                    ? "已完成"
                                    : st === "cancelled"
                                      ? "已取消"
                                      : "已排定"
                                }
                              />
                            </View>
                          </Row>
                        </GlassFrame>
                      );
                    })}
                  </View>
                );
              })
            )}
          </>
        ) : null}

        {mode === "day" ? (
          <>
            {/* 當天摘要+新增 */}
            <GlassFrame kind="row" padding={10} style={{ marginTop: SP.md }}>
              <Row gap={SP.sm}>
                <Image
                  source={HOME_UI.calendar}
                  style={{ width: 24, height: 24, marginLeft: 6 }}
                />
                <View style={styles.vsep} />
                <Txt
                  size={T.h3}
                  weight="800"
                  style={{ flex: 1 }}
                  numberOfLines={1}
                >
                  {d0.getMonth() + 1}/{d0.getDate()}(
                  {WEEK[(d0.getDay() + 6) % 7]})共 {active.length} 場
                </Txt>
                <Button
                  title="+ 新增行程"
                  small
                  full={false}
                  onPress={() => setSheet({})}
                />
              </Row>
            </GlassFrame>

            {/* 時間軸清單 */}
            {items.length === 0 ? (
              <Txt color={C.text2} center style={{ marginTop: SP.xl }}>
                這天還沒有行程
              </Txt>
            ) : (
              <View style={{ marginTop: SP.lg }}>
                <View style={styles.axis} />
                {items.map((x) => {
                  const st = scheduleStatus(s, x);
                  const c = customerById(s, x.customerId);
                  const set = setById(s, x.questionSetId);
                  const dragging = dragId === x.id;
                  const canMove = st === "scheduled" && movable.length > 1;
                  return (
                    <Animated.View
                      key={x.id}
                      onLayout={(e) =>
                        (layouts.current[x.id] = {
                          y: e.nativeEvent.layout.y,
                          h: e.nativeEvent.layout.height,
                        })
                      }
                      style={[
                        styles.itemRow,
                        dragging && {
                          zIndex: 10,
                          transform: [{ translateY: dragY }, { scale: 1.02 }],
                        },
                      ]}
                    >
                      <Image source={SCHED.node} style={styles.node} />
                      <GlassFrame
                        kind="big"
                        padding={14}
                        style={{
                          flex: 1,
                          opacity: st === "cancelled" ? 0.6 : 1,
                        }}
                        overlay={
                          <Image
                            source={LIST.glowBR}
                            style={styles.glow}
                            resizeMode="stretch"
                          />
                        }
                        onPress={
                          st === "done" && x.visitId
                            ? () => router.push(`/visit/${x.visitId}`)
                            : st === "scheduled"
                              ? () => {
                                  if (Date.now() - layouts.dragAt > 500)
                                    setSheet({ editing: x });
                                }
                              : undefined
                        }
                      >
                        <Row gap={SP.sm}>
                          <Txt
                            size={T.h2}
                            weight="800"
                            style={{
                              flex: 1,
                              textDecorationLine:
                                st === "cancelled" ? "line-through" : "none",
                            }}
                            numberOfLines={1}
                          >
                            {x.time}
                            {x.endTime ? ` – ${x.endTime}` : ""}
                          </Txt>
                          <GlowChip
                            tone={
                              st === "done"
                                ? "teal"
                                : st === "cancelled"
                                  ? "red"
                                  : "yellow"
                            }
                            label={
                              st === "done"
                                ? "已完成"
                                : st === "cancelled"
                                  ? "已取消"
                                  : "已排定"
                            }
                          />
                          {st === "scheduled" ? (
                            <Pressable
                              onPress={() => cancel(x)}
                              hitSlop={8}
                              accessibilityRole="button"
                              accessibilityLabel="取消行程"
                            >
                              <Image
                                source={SCHED.close}
                                style={{ width: 34, height: 34 }}
                              />
                            </Pressable>
                          ) : null}
                        </Row>
                        <Row gap={SP.md} style={{ marginTop: SP.sm }}>
                          <View style={styles.tile}>
                            <Image source={ME.tile} style={styles.tileImg} />
                            <Txt size={20} weight="800" color="#EAF6F8">
                              {(c?.name || "?").charAt(0)}
                            </Txt>
                          </View>
                          <View style={{ flex: 1 }}>
                            <Txt
                              size={T.h3}
                              weight="800"
                              numberOfLines={1}
                              style={{
                                textDecorationLine:
                                  st === "cancelled" ? "line-through" : "none",
                              }}
                            >
                              {c?.name || "未知客戶"}
                            </Txt>
                            {x.purpose ? (
                              <Txt
                                size={T.small}
                                color={C.text2}
                                numberOfLines={2}
                              >
                                目的:{x.purpose}
                              </Txt>
                            ) : null}
                          </View>
                          <View style={{ alignItems: "flex-end", gap: 8 }}>
                            {isManagerArranged(x) ? (
                              <OrangeChip label="主管安排" />
                            ) : null}
                            {canMove ? (
                              <View
                                {...responders[x.id]?.panHandlers}
                                hitSlop={10}
                                accessibilityLabel="拖拉調整順序"
                                style={styles.handleBox}
                              >
                                <Image
                                  source={SCHED.handle}
                                  style={{
                                    width: 30,
                                    height: 30 / SCHED.handleRatio,
                                  }}
                                />
                              </View>
                            ) : null}
                          </View>
                        </Row>
                        {st === "cancelled" || set || x.note ? (
                          <View style={styles.line} />
                        ) : null}
                        {st === "cancelled" ? (
                          <Txt size={T.small} color="#FF9A96">
                            {x.cancelReason
                              ? `取消原因:${x.cancelReason}`
                              : "已取消"}
                          </Txt>
                        ) : set ? (
                          <Row gap={8}>
                            <Image
                              source={RUI.layers}
                              style={{ width: 20, height: 20 }}
                            />
                            <Txt
                              size={T.small}
                              color={C.text2}
                              numberOfLines={1}
                              style={{ flex: 1 }}
                            >
                              題組:{set.name}
                            </Txt>
                          </Row>
                        ) : null}
                        {x.note && st !== "cancelled" ? (
                          <Txt
                            size={T.small}
                            color={C.text3}
                            style={{ marginTop: 4 }}
                            numberOfLines={2}
                          >
                            備註:{x.note}
                          </Txt>
                        ) : null}
                      </GlassFrame>
                    </Animated.View>
                  );
                })}
              </View>
            )}
          </>
        ) : null}
      </ScrollView>
      <ScheduleSheet
        key={sheet?.key ?? 0}
        visible={!!sheet}
        onClose={() => setSheet(null)}
        editing={sheet?.editing}
        date={day}
        salesId={me.id}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  month: {
    flex: 1,
    height: 50,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
  },
  arrowBtn: { padding: 6 },
  arrow: { width: 18, height: 18 },
  dayCell: {
    flex: 1,
    height: 74,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 4,
  },
  dayImg: { width: "100%", height: "100%" },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#2FF0F0",
    marginTop: 3,
    shadowColor: "#00E5FF",
    shadowOpacity: 0.9,
    shadowRadius: 4,
  },
  vsep: {
    width: 1,
    height: 26,
    backgroundColor: "rgba(0,229,255,0.35)",
    marginHorizontal: 4,
  },
  axis: {
    position: "absolute",
    left: 13,
    top: 30,
    bottom: 40,
    width: 2,
    backgroundColor: "rgba(47,224,230,0.55)",
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: SP.md,
  },
  node: { width: 28, height: 28, marginTop: 18, marginRight: 6 },
  glow: { position: "absolute", right: 0, bottom: 0, width: 150, height: 100 },
  tile: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  tileImg: { position: "absolute", left: 0, top: 0, width: 48, height: 48 },
  handleBox: { padding: 4 },
  line: {
    height: 1,
    backgroundColor: "rgba(0,229,255,0.22)",
    marginVertical: SP.sm,
  },
  mRow: { flexDirection: "row" },
  mHead: { flex: 1, textAlign: "center", paddingVertical: 4 },
  mCell: {
    flex: 1,
    height: 54,
    alignItems: "center",
    justifyContent: "center",
  },
  // 和後台月曆的日期格同一個樣式
  mCellBg: {
    margin: 2,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(0,229,255,0.16)",
    backgroundColor: "rgba(5,24,31,0.55)",
  },
  mToday: { borderColor: "rgba(255,176,102,0.7)" },
  mDots: {
    flexDirection: "row",
    gap: 3,
    height: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  mDot: { marginTop: 0, width: 5, height: 5 },
});
