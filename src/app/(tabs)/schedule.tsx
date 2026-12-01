import React, { useContext, useMemo, useState } from 'react';
import { Animated, Image, PanResponder, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Header, Screen } from '../../components/Screen';
import { Button, Row, Txt } from '../../components/ui';
import { GlassFrame } from '../../components/GlassFrame';
import { GlowChip, OrangeChip } from '../../components/ListUI';
import { ScheduleSheet } from '../../components/ScheduleSheet';
import { confirmDialog, promptDialog } from '../../components/Dialog';
import { TabSpace } from '../../components/tabSpace';
import { HOME_UI, LIST, ME, RUI, SCHED } from '../../assets';
import { C, SP, T } from '../../theme';
import { showToast, useAppState } from '../../store/store';
import { cancelSchedule, reorderSchedules } from '../../store/actions';
import { currentUser, customerById, isManagerArranged, scheduleStatus, setById } from '../../store/selectors';
import { addDays, parseYmd, ymd } from '../../lib/util';
import type { Schedule } from '../../types';

const WEEK = ['一', '二', '三', '四', '五', '六', '日'];
const mondayOf = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));

// 我的行程(GPT 設計稿):業務自己安排每天的拜訪;週曆切換日期、時間軸清單、拖拉調整順序、✕ 取消(要填原因)
// 主管在後台安排的行程會標「主管安排」。資料透過中央資料伺服器同步到後台行事曆。
export default function MySchedule() {
  const s = useAppState();
  const me = currentUser(s);
  const params = useLocalSearchParams<{ date?: string }>();
  const tabSpace = useContext(TabSpace);
  const [day, setDay] = useState(params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : ymd());
  const [weekStart, setWeekStart] = useState(() => mondayOf(parseYmd(day)));
  const [sheet, setSheetRaw] = useState<{ editing?: Schedule; key: number } | null>(null);
  const setSheet = (v: { editing?: Schedule } | null) => setSheetRaw(v ? { ...v, key: Date.now() } : null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragY] = useState(() => new Animated.Value(0));
  // 各卡片的位置(拖拉放開時判斷落點);只在事件中讀寫,不影響畫面
  const [layouts] = useState<{ current: Record<string, { y: number; h: number }>; dragAt: number }>(() => ({ current: {}, dragAt: 0 }));


  const mine = useMemo(() => s.schedules.filter((x) => x.salesId === me?.id), [s.schedules, me?.id]);
  const items = useMemo(() => mine.filter((x) => x.date === day).sort((a, b) => a.time.localeCompare(b.time)), [mine, day]);
  const active = items.filter((x) => x.status !== 'cancelled');
  const movable = items.filter((x) => scheduleStatus(s, x) === 'scheduled');

  const days = Array.from({ length: 7 }, (_, i) => ymd(addDays(weekStart, i)));
  const has = (d: string) => mine.some((x) => x.date === d && x.status !== 'cancelled');

  const d0 = parseYmd(day);
  const goWeek = (n: number) => {
    setWeekStart(addDays(weekStart, n * 7));
    setDay(ymd(addDays(parseYmd(day), n * 7)));
  };
  const goToday = () => {
    setDay(ymd());
    setWeekStart(mondayOf(new Date()));
  };

  const cancel = async (x: Schedule) => {
    const c = customerById(s, x.customerId);
    const reason = await promptDialog({ title: '取消這個行程?', message: `${x.time} ${c?.name || ''}\n請填寫取消原因(主管在後台看得到)`, placeholder: '例如:客戶臨時有事,改下週', ok: '下一步' });
    if (reason === null) return;
    if (!reason.trim()) {
      showToast('請填寫取消原因', 'warn');
      return;
    }
    const ok = await confirmDialog({ title: '確定取消?', message: `取消後會通知到後台行事曆。\n原因:${reason.trim()}`, ok: '確定取消', cancel: '不取消', danger: true });
    if (!ok) return;
    cancelSchedule(x.id, reason.trim());
    showToast('行程已取消', 'info');
  };

  // 拖拉把手:放開時依位置決定新的順序(只在「已排定」的行程之間調整)
  // 每筆行程一個固定的手勢處理器(拖拉中重新繪製畫面也不會中斷手勢)
  const movableKey = movable.map((x) => x.id).join();
  const responders = useMemo(() => {
    const list = movableKey ? movableKey.split(',') : [];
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
            showToast('已調整拜訪順序', 'success');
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
      <ScrollView scrollEnabled={!dragId} contentContainerStyle={{ paddingHorizontal: SP.lg, paddingBottom: tabSpace + SP.xl }} showsVerticalScrollIndicator={false}>
        {/* 月份+切換週 */}
        <Row gap={SP.md} style={{ marginTop: SP.sm }}>
          <View style={styles.month}>
            <GlassFrame kind="row" padding={0} style={StyleSheet.absoluteFill}>
              <View />
            </GlassFrame>
            <Pressable onPress={() => goWeek(-1)} hitSlop={10} accessibilityLabel="上一週" style={styles.arrowBtn}>
              <Image source={HOME_UI.chevron} style={[styles.arrow, { transform: [{ rotate: '180deg' }] }]} />
            </Pressable>
            <Txt size={T.h3} weight="800" style={{ flex: 1, textAlign: 'center' }}>
              {d0.getFullYear()} 年 {d0.getMonth() + 1} 月
            </Txt>
            <Pressable onPress={() => goWeek(1)} hitSlop={10} accessibilityLabel="下一週" style={styles.arrowBtn}>
              <Image source={HOME_UI.chevron} style={styles.arrow} />
            </Pressable>
          </View>
          <Button title="今天" variant="secondary" small full={false} onPress={goToday} />
        </Row>

        {/* 週曆 */}
        <Row gap={6} style={{ marginTop: SP.md }}>
          {days.map((d, i) => {
            const on = d === day;
            return (
              <Pressable key={d} onPress={() => setDay(d)} style={styles.dayCell} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${parseYmd(d).getMonth() + 1}月${parseYmd(d).getDate()}日`}>
                <Image source={SCHED.day} style={[StyleSheet.absoluteFill, styles.dayImg, { opacity: on ? 0 : 1 }]} resizeMode="stretch" />
                <Image source={SCHED.dayOn} style={[StyleSheet.absoluteFill, styles.dayImg, { opacity: on ? 1 : 0 }]} resizeMode="stretch" />
                <Txt size={T.tiny + 1} weight="700" color={on ? '#FFF6EA' : '#D6E3E6'}>
                  {WEEK[i]}
                </Txt>
                <Txt size={20} weight="800" color="#FFFFFF" style={{ lineHeight: 24 }}>
                  {parseYmd(d).getDate()}
                </Txt>
                <View style={[styles.dot, { opacity: has(d) ? 1 : 0 }]} />
              </Pressable>
            );
          })}
        </Row>

        {/* 當天摘要+新增 */}
        <GlassFrame kind="row" padding={10} style={{ marginTop: SP.md }}>
          <Row gap={SP.sm}>
            <Image source={HOME_UI.calendar} style={{ width: 24, height: 24, marginLeft: 6 }} />
            <View style={styles.vsep} />
            <Txt size={T.h3} weight="800" style={{ flex: 1 }} numberOfLines={1}>
              {d0.getMonth() + 1}/{d0.getDate()}({WEEK[(d0.getDay() + 6) % 7]})共 {active.length} 場
            </Txt>
            <Button title="+ 新增行程" small full={false} onPress={() => setSheet({})} />
          </Row>
        </GlassFrame>

        {/* 時間軸清單 */}
        {items.length === 0 ? (
          <Txt color={C.text2} center style={{ marginTop: SP.xl }}>
            這天還沒有行程。按「+ 新增行程」安排拜訪。
          </Txt>
        ) : (
          <View style={{ marginTop: SP.lg }}>
            <View style={styles.axis} />
            {items.map((x) => {
              const st = scheduleStatus(s, x);
              const c = customerById(s, x.customerId);
              const set = setById(s, x.questionSetId);
              const dragging = dragId === x.id;
              const canMove = st === 'scheduled' && movable.length > 1;
              return (
                <Animated.View
                  key={x.id}
                  onLayout={(e) => (layouts.current[x.id] = { y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height })}
                  style={[styles.itemRow, dragging && { zIndex: 10, transform: [{ translateY: dragY }, { scale: 1.02 }] }]}
                >
                  <Image source={SCHED.node} style={styles.node} />
                  <GlassFrame
                    kind="big"
                    padding={14}
                    style={{ flex: 1, opacity: st === 'cancelled' ? 0.6 : 1 }}
                    overlay={<Image source={LIST.glowBR} style={styles.glow} resizeMode="stretch" />}
                    onPress={
                      st === 'done' && x.visitId
                        ? () => router.push(`/visit/${x.visitId}`)
                        : st === 'scheduled'
                          ? () => {
                              if (Date.now() - layouts.dragAt > 500) setSheet({ editing: x });
                            }
                          : undefined
                    }
                  >
                    <Row gap={SP.sm}>
                      <Txt size={T.h2} weight="800" style={{ flex: 1, textDecorationLine: st === 'cancelled' ? 'line-through' : 'none' }} numberOfLines={1}>
                        {x.time}
                        {x.endTime ? ` – ${x.endTime}` : ''}
                      </Txt>
                      <GlowChip tone={st === 'done' ? 'teal' : st === 'cancelled' ? 'red' : 'yellow'} label={st === 'done' ? '已完成' : st === 'cancelled' ? '已取消' : '已排定'} />
                      {st === 'scheduled' ? (
                        <Pressable onPress={() => cancel(x)} hitSlop={8} accessibilityRole="button" accessibilityLabel="取消行程">
                          <Image source={SCHED.close} style={{ width: 34, height: 34 }} />
                        </Pressable>
                      ) : null}
                    </Row>
                    <Row gap={SP.md} style={{ marginTop: SP.sm }}>
                      <View style={styles.tile}>
                        <Image source={ME.tile} style={styles.tileImg} />
                        <Txt size={20} weight="800" color="#EAF6F8">
                          {(c?.name || '?').charAt(0)}
                        </Txt>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Txt size={T.h3} weight="800" numberOfLines={1} style={{ textDecorationLine: st === 'cancelled' ? 'line-through' : 'none' }}>
                          {c?.name || '未知客戶'}
                        </Txt>
                        <Txt size={T.small} color={C.text2} numberOfLines={2}>
                          目的:{x.purpose || '未填寫'}
                        </Txt>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 8 }}>
                        {isManagerArranged(x) ? <OrangeChip label="主管安排" /> : null}
                        {canMove ? (
                          <View {...responders[x.id]?.panHandlers} hitSlop={10} accessibilityLabel="拖拉調整順序" style={styles.handleBox}>
                            <Image source={SCHED.handle} style={{ width: 30, height: 30 / SCHED.handleRatio }} />
                          </View>
                        ) : null}
                      </View>
                    </Row>
                    <View style={styles.line} />
                    {st === 'cancelled' ? (
                      <Txt size={T.small} color="#FF9A96">
                        取消原因:{x.cancelReason || '未填寫'}
                      </Txt>
                    ) : (
                      <Row gap={8}>
                        <Image source={RUI.layers} style={{ width: 20, height: 20 }} />
                        <Txt size={T.small} color={C.text2} numberOfLines={1} style={{ flex: 1 }}>
                          題組:{set?.name || '未指定'}
                        </Txt>
                      </Row>
                    )}
                    {x.note && st !== 'cancelled' ? (
                      <Txt size={T.small} color={C.text3} style={{ marginTop: 4 }} numberOfLines={2}>
                        備註:{x.note}
                      </Txt>
                    ) : null}
                  </GlassFrame>
                </Animated.View>
              );
            })}
            {movable.length > 1 ? (
              <Txt size={T.tiny} color={C.text3} center style={{ marginTop: SP.sm }}>
                按住右側 ≡ 上下拖拉可調整拜訪順序(時段不變,客戶依新順序排入)
              </Txt>
            ) : null}
          </View>
        )}
      </ScrollView>
      <ScheduleSheet key={sheet?.key ?? 0} visible={!!sheet} onClose={() => setSheet(null)} editing={sheet?.editing} date={day} salesId={me.id} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  month: { flex: 1, height: 50, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14 },
  arrowBtn: { padding: 6 },
  arrow: { width: 18, height: 18 },
  dayCell: { flex: 1, height: 74, alignItems: 'center', justifyContent: 'center', paddingTop: 4 },
  dayImg: { width: '100%', height: '100%' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#2FF0F0', marginTop: 3, shadowColor: '#00E5FF', shadowOpacity: 0.9, shadowRadius: 4 },
  vsep: { width: 1, height: 26, backgroundColor: 'rgba(0,229,255,0.35)', marginHorizontal: 4 },
  axis: { position: 'absolute', left: 13, top: 30, bottom: 40, width: 2, backgroundColor: 'rgba(47,224,230,0.55)' },
  itemRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: SP.md },
  node: { width: 28, height: 28, marginTop: 18, marginRight: 6 },
  glow: { position: 'absolute', right: 0, bottom: 0, width: 150, height: 100 },
  tile: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  tileImg: { position: 'absolute', left: 0, top: 0, width: 48, height: 48 },
  handleBox: { padding: 4 },
  line: { height: 1, backgroundColor: 'rgba(0,229,255,0.22)', marginVertical: SP.sm },
});
