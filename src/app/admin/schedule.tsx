import React, { useMemo, useState } from 'react';
import { Image, ImageSourcePropType, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { PageTitle, useNarrow, useWide } from '../../components/admin';
import { Button, ListRow, Row, Txt } from '../../components/ui';
import { GlassFrame, Capsule3 } from '../../components/GlassFrame';
import { GlassSegment, GlassSelect, GlowChip, OrangeChip } from '../../components/ListUI';
import { NineImage } from '../../components/NineImage';
import { Sheet } from '../../components/Sheet';
import { ScheduleSheet } from '../../components/ScheduleSheet';
import { PANEL_W, useAssistantPanelOpen } from '../../components/assistant/AssistantPanel';
import { confirmDialog } from '../../components/Dialog';
import { CAL, HOME_UI, LIST, RUI } from '../../assets';
import { C, SP, T } from '../../theme';
import { useAppState } from '../../store/store';
import { customerById, isManagerArranged, salesUsers, scheduleStatus, setById, userById } from '../../store/selectors';
import { deleteSchedule } from '../../store/actions';
import { addDays, parseYmd, ymd } from '../../lib/util';
import type { AppState, Schedule } from '../../types';

type Mode = 'day' | 'week' | 'month';
type St = 'done' | 'scheduled' | 'cancelled';
const WK = ['一', '二', '三', '四', '五', '六', '日'];
const WK0 = ['日', '一', '二', '三', '四', '五', '六'];
const ST: Record<
  St,
  {
    label: string;
    frame: ImageSourcePropType;
    icon: ImageSourcePropType;
    color: string;
    chip: 'teal' | 'yellow' | 'red';
  }
> = {
  done: {
    label: '已完成',
    frame: CAL.evT,
    icon: CAL.icCheck,
    color: '#5FF0E4',
    chip: 'teal',
  },
  scheduled: {
    label: '已排定',
    frame: CAL.evY,
    icon: CAL.icClock,
    color: '#FFD84D',
    chip: 'yellow',
  },
  cancelled: {
    label: '已取消',
    frame: CAL.evR,
    icon: CAL.icX,
    color: '#FF8A86',
    chip: 'red',
  },
};
const ROW_H = 74;
const NAME_W = 100;

const mondayOf = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));
const toMin = (t: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
};
const toHm = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
const endMin = (x: Schedule) => (x.endTime ? Math.max(toMin(x.endTime), toMin(x.time) + 15) : toMin(x.time) + 60);
const shortName = (n?: string) => (n || '—').replace(/(股份)?有限公司$/, '');
const md = (d: string) => `${parseYmd(d).getMonth() + 1}/${parseYmd(d).getDate()}`;

// 後台行事曆(GPT 設計稿):日/週/月檢視所有業務的行程與狀態;主管可在空檔直接安排拜訪(立即生效,不需業務接受)
export default function AdminCalendar() {
  const s = useAppState();
  const wide = useWide();
  const narrow = useNarrow();
  const today = ymd();
  const [mode, setMode] = useState<Mode>('week');
  const [anchor, setAnchor] = useState(today);
  const [salesFilter, setSalesFilter] = useState('');
  const [pickSales, setPickSales] = useState(false);
  const [selId, setSelId] = useState('');
  const [selDay, setSelDay] = useState(today);
  // 月檢視:點了某一天才打開右側當天清單(沒選的時候月曆滿版)
  const [dayOpen, setDayOpen] = useState(false);
  const [hover, setHover] = useState('');
  const { width: winW } = useWindowDimensions();
  const aiPanel = useAssistantPanelOpen();
  // 週/日檢視依視窗寬度排滿(側邊欄 250、頁面內距、右側詳細面板 330),不夠才左右捲動
  // 日檢視的時間軸需要寬度,右側詳細面板改放到下方
  // AI 助理側欄打開時讓出寬度;主畫面太窄就把右側詳細面板改放到下方
  // 沒選任何行程/日期時行事曆左右滿版;選了才縮窄、右側跳出詳細面板
  const avail = winW - (wide && aiPanel ? PANEL_W : 0);
  const hasSide = !!selId || (mode === 'month' && dayOpen);
  const sideRight = wide && hasSide && avail - 250 - 56 >= 980;
  const innerW = sideRight ? avail - 250 - 56 - 346 - 44 : wide ? avail - 250 - 56 - 44 : winW - 32 - 58;
  const colW = Math.max(88, Math.floor((innerW - NAME_W - 4) / 7));
  const [sheet, setSheet] = useState<{
    key: number;
    editing?: Schedule;
    date: string;
    salesId?: string;
    time?: string;
  } | null>(null);

  const allSales = salesUsers(s).filter((u) => u.active);
  const sales = salesFilter ? allSales.filter((u) => u.id === salesFilter) : allSales;
  const a = parseYmd(anchor);

  // 目前檢視的日期範圍
  const days = useMemo(() => {
    if (mode === 'day') return [anchor];
    if (mode === 'week') return Array.from({ length: 7 }, (_, i) => ymd(addDays(mondayOf(parseYmd(anchor)), i)));
    const first = new Date(parseYmd(anchor).getFullYear(), parseYmd(anchor).getMonth(), 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return Array.from({ length: last }, (_, i) => ymd(addDays(first, i)));
  }, [mode, anchor]);

  const inRange = useMemo(() => {
    const set = new Set(days);
    const ids = new Set(sales.map((u) => u.id));
    return s.schedules.filter((x) => set.has(x.date) && ids.has(x.salesId)).sort((p, q) => (p.date + p.time).localeCompare(q.date + q.time));
  }, [s.schedules, days, sales]);

  const stats = useMemo(() => {
    const c = { total: inRange.length, done: 0, scheduled: 0, cancelled: 0 };
    inRange.forEach((x) => (c[scheduleStatus(s, x)] += 1));
    return c;
  }, [inRange, s]);

  const sel = selId ? s.schedules.find((x) => x.id === selId) : undefined;

  const shift = (n: number) => {
    if (mode === 'day') setAnchor(ymd(addDays(a, n)));
    else if (mode === 'week') setAnchor(ymd(addDays(a, n * 7)));
    else setAnchor(ymd(new Date(a.getFullYear(), a.getMonth() + n, 1)));
  };
  const rangeLabel =
    mode === 'day' ? `${anchor.replace(/-/g, '/')}(${WK0[a.getDay()]})` : mode === 'week' ? `${days[0].replace(/-/g, '/')} – ${md(days[6])}` : `${a.getFullYear()} 年 ${a.getMonth() + 1} 月`;

  const openNew = (date: string, salesId?: string, time?: string) =>
    setSheet({
      key: 1,
      date,
      salesId: salesId || salesFilter || undefined,
      time,
    });
  const openEdit = (x: Schedule) => setSheet({ key: 1, editing: x, date: x.date });
  const pickEvent = (x: Schedule) => {
    setSelId(x.id);
    if (mode === 'month') {
      setSelDay(x.date);
      setDayOpen(true);
    }
  };

  /* ---------- 共用:行程小卡 ---------- */
  const eventChip = (x: Schedule, showSales?: boolean, compact?: boolean) => {
    const st = scheduleStatus(s, x);
    const on = x.id === selId;
    return (
      <Pressable
        key={x.id}
        onPress={() => pickEvent(x)}
        accessibilityRole="button"
        accessibilityLabel={`${x.time} ${customerById(s, x.customerId)?.name || ''} ${ST[st].label}`}
        style={({ pressed }) => [styles.ev, compact && { paddingHorizontal: 8 }, on && styles.evOn, pressed && { opacity: 0.85 }]}
      >
        <NineImage src={ST[st].frame} slice={CAL.evSlice} width={12} />
        <Row gap={6} style={{ justifyContent: 'space-between' }}>
          <Txt size={T.tiny + 1} weight="800" color={ST[st].color} numberOfLines={1} style={{ flexShrink: 1 }}>
            {x.time}
            {x.endTime && !compact ? `–${x.endTime}` : ''}
          </Txt>
          <Image source={ST[st].icon} style={{ width: 14, height: 14 }} />
        </Row>
        <Txt size={T.small} weight="800" numberOfLines={1} style={st === 'cancelled' ? styles.strike : undefined}>
          {shortName(customerById(s, x.customerId)?.name)}
        </Txt>
        {showSales || isManagerArranged(x) ? (
          <Row gap={4} style={{ marginTop: 2 }}>
            {showSales ? (
              <Txt size={T.tiny} color={C.text2} numberOfLines={1} style={{ flexShrink: 1 }}>
                {userById(s, x.salesId)?.name}
              </Txt>
            ) : null}
            {isManagerArranged(x) ? (
              <View style={styles.mgr}>
                <Txt size={10} weight="800" color="#FFFFFF">
                  主管
                </Txt>
              </View>
            ) : null}
          </Row>
        ) : null}
      </Pressable>
    );
  };

  /* ---------- 共用:虛線 + 安排框 ---------- */
  const addBox = ({ onPress, h = 40, label, hidden }: { onPress: () => void; h?: number; label?: string; hidden?: boolean }) => (
    <Pressable
      onPress={onPress}
      pointerEvents={hidden ? 'none' : 'auto'}
      accessibilityRole="button"
      accessibilityLabel={label || '安排拜訪'}
      style={({ pressed }) => [
        {
          height: h,
          justifyContent: 'center',
          alignItems: 'center',
          opacity: hidden ? 0 : pressed ? 0.7 : 1,
        },
      ]}
    >
      <Capsule3 l={CAL.addL} m={CAL.addM} r={CAL.addR} cap={h * CAL.addRatio.l} />
      {label ? (
        <Txt size={T.tiny + 1} weight="700" color="#7FE9F2" style={{ marginLeft: h * 0.5 }}>
          {label}
        </Txt>
      ) : null}
    </Pressable>
  );

  /* ---------- 週檢視:業務 × 7 天 ---------- */
  const weekView = () => (
    <ScrollView horizontal showsHorizontalScrollIndicator>
      <View style={{ width: NAME_W + 7 * colW }}>
        <View style={styles.tr}>
          <View style={[styles.nameCell, styles.th]}>
            <Txt size={T.small} weight="800" color={C.text2}>
              業務
            </Txt>
          </View>
          {days.map((d, i) => (
            <Pressable
              key={d}
              onPress={() => {
                setMode('day');
                setAnchor(d);
              }}
              style={[styles.dayCell, styles.th, { width: colW }, d === today && styles.todayCol]}
            >
              <Txt size={T.small} weight="800" color={d === today ? '#FFB066' : C.text2}>
                週{WK[i]} {md(d)}
              </Txt>
            </Pressable>
          ))}
        </View>
        {sales.map((u) => (
          <View key={u.id} style={styles.tr}>
            <View style={styles.nameCell}>
              <Txt weight="800" numberOfLines={1}>
                {u.name}
              </Txt>
              {u.team ? (
                <Txt size={T.tiny} color={C.text3} numberOfLines={1}>
                  {u.team}
                </Txt>
              ) : null}
            </View>
            {days.map((d) => {
              const items = inRange.filter((x) => x.salesId === u.id && x.date === d);
              const k = `${u.id}|${d}`;
              return (
                // 用 pointerenter/leave(移到格子裡的行程或「+」上不會觸發離開);之前用 Pressable 的 hover,
                // 滑鼠在格子內的子元件之間移動會一直「離開又進入」,「+」就忽隱忽現
                <View
                  key={d}
                  onPointerEnter={() => setHover(k)}
                  onPointerLeave={() => setHover((h) => (h === k ? '' : h))}
                  style={[styles.dayCell, { width: colW }, d === today && styles.todayCol]}
                >
                  {items.map((x) => eventChip(x, false, colW < 120))}
                  {/* 已有行程的格子也先留好「+」的位置,滑鼠移過去才顯示;不然格子會忽高忽低、畫面閃動 */}
                  {addBox({
                    h: items.length ? 30 : 40,
                    hidden: items.length > 0 && hover !== k,
                    onPress: () => openNew(d, u.id),
                  })}
                </View>
              );
            })}
          </View>
        ))}
      </View>
    </ScrollView>
  );

  /* ---------- 日檢視:業務 × 時間軸 ---------- */
  const dayView = () => {
    const dayItems = inRange.filter((x) => x.date === anchor);
    let from = 8 * 60;
    let to = 19 * 60;
    dayItems.forEach((x) => {
      from = Math.min(from, Math.floor(toMin(x.time) / 60) * 60);
      to = Math.max(to, Math.ceil(endMin(x) / 60) * 60);
    });
    to = Math.min(to, 24 * 60);
    const hours = Array.from({ length: (to - from) / 60 }, (_, i) => from + i * 60);
    const hourW = Math.max(54, (innerW - NAME_W - 12) / hours.length);
    const W = hours.length * hourW;
    const px = (m: number) => ((m - from) / 60) * hourW;
    const now = new Date();
    const nowM = now.getHours() * 60 + now.getMinutes();
    const showNow = anchor === today && nowM >= from && nowM <= to;
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator>
        <View style={{ width: NAME_W + W + 8 }}>
          <View style={[styles.tr, { height: 40 }]}>
            <View style={[styles.nameCell, styles.th, { height: 40 }]}>
              <Txt size={T.small} weight="800" color={C.text2}>
                業務
              </Txt>
            </View>
            <View style={{ width: W, height: 40 }}>
              {hours.map((h) => (
                <Txt key={h} size={T.tiny + 1} weight="700" color={C.text2} style={[styles.hourLbl, { left: px(h) }]}>
                  {toHm(h)}
                </Txt>
              ))}
            </View>
          </View>
          {sales.map((u) => {
            const items = dayItems.filter((x) => x.salesId === u.id);
            const busy = items.map((x) => [toMin(x.time), endMin(x)] as const).sort((p, q) => p[0] - q[0]);
            // 空檔(至少 60 分鐘)才放「+ 安排」
            const gaps: [number, number][] = [];
            let cur = from;
            busy.forEach(([st, en]) => {
              if (st - cur >= 60) gaps.push([cur, st]);
              cur = Math.max(cur, en);
            });
            if (to - cur >= 60) gaps.push([cur, to]);
            return (
              <View key={u.id} style={[styles.tr, { height: ROW_H + 12 }]}>
                <View style={[styles.nameCell, { height: ROW_H + 12 }]}>
                  <Txt weight="800" numberOfLines={1}>
                    {u.name}
                  </Txt>
                  <Txt size={T.tiny} color={C.text3}>
                    {items.filter((x) => scheduleStatus(s, x) !== 'cancelled').length} 個行程
                  </Txt>
                </View>
                <View style={{ width: W, height: ROW_H + 12 }}>
                  {hours.map((h) => (
                    <View key={h} style={[styles.hourLine, { left: px(h) }]} />
                  ))}
                  {gaps.map(([g0, g1]) => (
                    <View key={g0} style={[styles.gap, { left: px(g0) + 2, width: px(g1) - px(g0) - 4 }]}>
                      <Image source={CAL.stripe} resizeMode="repeat" style={[StyleSheet.absoluteFill, { width: '100%', height: '100%', opacity: 0.35 }]} />
                      <View
                        style={{
                          flex: 1,
                          justifyContent: 'center',
                          paddingHorizontal: 6,
                        }}
                      >
                        {addBox({
                          h: 34,
                          label: px(g1) - px(g0) > 130 ? `${toHm(g0)} 安排` : undefined,
                          onPress: () => openNew(anchor, u.id, toHm(g0)),
                        })}
                      </View>
                    </View>
                  ))}
                  {items.map((x) => (
                    <View
                      key={x.id}
                      style={{
                        position: 'absolute',
                        top: 6,
                        left: px(toMin(x.time)) + 2,
                        width: Math.max(62, px(endMin(x)) - px(toMin(x.time)) - 4),
                      }}
                    >
                      {eventChip(x, false, true)}
                    </View>
                  ))}
                </View>
              </View>
            );
          })}
          {showNow ? (
            <View pointerEvents="none" style={[styles.nowWrap, { left: NAME_W + px(nowM) - 40 }]}>
              <View
                style={{
                  width: 80,
                  height: 80 / CAL.nowRatio,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {/* 網頁版的 Image 只給 absoluteFill 會用圖片原尺寸(200×71)畫,要明確給寬高 */}
                <Image source={CAL.now} style={{ position: 'absolute', left: 0, top: 0, width: 80, height: 80 / CAL.nowRatio }} resizeMode="stretch" />
                <Txt size={T.tiny + 1} weight="800" color="#FFFFFF" style={{ marginTop: -4 }}>
                  {toHm(nowM)}
                </Txt>
              </View>
              <View style={styles.nowLine} />
            </View>
          ) : null}
        </View>
      </ScrollView>
    );
  };

  /* ---------- 月檢視 ---------- */
  const monthView = () => {
    const first = parseYmd(days[0]);
    const start = mondayOf(first);
    const weeks = Math.ceil((((first.getDay() + 6) % 7) + days.length) / 7);
    const cells = Array.from({ length: weeks * 7 }, (_, i) => ymd(addDays(start, i)));
    const allMonth = s.schedules.filter((x) => sales.some((u) => u.id === x.salesId));
    return (
      <View>
        <View style={{ flexDirection: 'row' }}>
          {WK.map((w) => (
            <Txt key={w} size={T.small} weight="800" color={C.text2} center style={{ width: `${100 / 7}%`, paddingVertical: 8 }}>
              {w}
            </Txt>
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {cells.map((d) => {
            const inM = d.slice(0, 7) === days[0].slice(0, 7);
            const items = allMonth.filter((x) => x.date === d);
            const c = { done: 0, scheduled: 0, cancelled: 0 } as Record<St, number>;
            items.forEach((x) => (c[scheduleStatus(s, x)] += 1));
            const mgr = items.filter(isManagerArranged).length;
            const on = dayOpen && d === selDay;
            return (
              <Pressable
                key={d}
                onPress={() => {
                  setSelId('');
                  // 再點一次同一天就收起右側清單
                  if (on) setDayOpen(false);
                  else {
                    setSelDay(d);
                    setDayOpen(true);
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel={`${md(d)} ${items.length} 個行程`}
                style={[styles.mCell, !inM && { opacity: 0.35 }]}
              >
                {on ? <NineImage src={CAL.sel} slice={CAL.selSlice} width={16} /> : <View style={[StyleSheet.absoluteFill, styles.mCellBg, d === today && { borderColor: 'rgba(255,176,102,0.7)' }]} />}
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt weight="800" color={d === today ? '#FFB066' : C.text}>
                    {parseYmd(d).getDate()}
                  </Txt>
                  {items.length ? (
                    <Txt size={T.tiny + 1} weight="800" color={C.text2}>
                      {items.length} 筆
                    </Txt>
                  ) : null}
                </Row>
                {!narrow ? (
                  <View style={{ marginTop: 4, gap: 2 }}>
                    {(['done', 'scheduled', 'cancelled'] as St[]).map((k) =>
                      c[k] ? (
                        <Row key={k} gap={4}>
                          <View style={[styles.dot, { backgroundColor: ST[k].color }]} />
                          <Txt size={T.tiny} color={ST[k].color}>
                            {ST[k].label} {c[k]}
                          </Txt>
                        </Row>
                      ) : null,
                    )}
                    {mgr ? (
                      <Txt size={T.tiny} weight="800" color="#FFB066">
                        主管 {mgr}
                      </Txt>
                    ) : null}
                  </View>
                ) : items.length ? (
                  <Row gap={2} style={{ marginTop: 4 }}>
                    {(['done', 'scheduled', 'cancelled'] as St[]).map((k) => (c[k] ? <View key={k} style={[styles.dot, { backgroundColor: ST[k].color }]} /> : null))}
                  </Row>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  };

  /* ---------- 手機/窄螢幕:清單 ---------- */
  const listView = () => (
    <View style={{ gap: SP.md }}>
      {days.map((d) => {
        const items = inRange.filter((x) => x.date === d);
        return (
          <View key={d}>
            <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
              <Txt weight="800" color={d === today ? '#FFB066' : C.text2}>
                {md(d)}(週{WK0[parseYmd(d).getDay()]})
              </Txt>
              <Pressable onPress={() => openNew(d)} hitSlop={8}>
                <Txt size={T.small} weight="800" color="#7FE9F2">
                  + 安排
                </Txt>
              </Pressable>
            </Row>
            {items.length ? (
              <View style={{ gap: 8 }}>{items.map((x) => eventChip(x, true))}</View>
            ) : (
              <Txt size={T.small} color={C.text3}>
                沒有行程
              </Txt>
            )}
          </View>
        );
      })}
    </View>
  );

  /* ---------- 右側:當天清單(月檢視)+ 行程詳細 ---------- */
  const dayList = mode === 'month' ? s.schedules.filter((x) => x.date === selDay && sales.some((u) => u.id === x.salesId)).sort((p, q) => p.time.localeCompare(q.time)) : [];
  const side = (
    <View style={{ gap: SP.lg }}>
      {mode === 'month' && dayOpen ? (
        <GlassFrame kind="row" padding={14}>
          <Row style={{ justifyContent: 'space-between', marginBottom: SP.sm }}>
            <Txt size={T.h3} weight="800">
              {selDay.replace(/-/g, '/')}(週{WK0[parseYmd(selDay).getDay()]})
            </Txt>
            <Row gap={SP.md}>
              <Txt size={T.small} color={C.text2}>
                {dayList.length} 個行程
              </Txt>
              <Pressable
                onPress={() => {
                  setDayOpen(false);
                  setSelId('');
                }}
                hitSlop={10}
                accessibilityLabel="關閉"
              >
                <Txt size={18} weight="800" color={C.text2}>
                  ✕
                </Txt>
              </Pressable>
            </Row>
          </Row>
          <View style={{ gap: 8 }}>{dayList.map((x) => eventChip(x, true))}</View>
          <View style={{ marginTop: SP.md }}>
            {addBox({
              h: 40,
              label: '+ 安排拜訪',
              onPress: () => openNew(selDay),
            })}
          </View>
        </GlassFrame>
      ) : null}
      {sel ? <Detail x={sel} s={s} onEdit={() => openEdit(sel)} onDeleted={() => setSelId('')} onClose={() => setSelId('')} /> : null}
    </View>
  );

  const statCard = (label: string, value: number, icon: ImageSourcePropType, color: string) => (
    <View key={label} style={styles.statWrap}>
      {/* 淡淡的大圖示放在 overlay:會被裁切在卡片圓角內,不會超出外框 */}
      <GlassFrame kind="mini" padding={narrow ? 12 : 14} style={{ flex: 1 }} overlay={<Image source={icon} style={[styles.statBig, narrow && { width: 52, height: 52, marginTop: -26, right: 10 }]} />}>
        <Row gap={8}>
          <Image source={icon} style={{ width: 22, height: 22 }} />
          <Txt size={T.small} weight="700" color={C.text2}>
            {label}
          </Txt>
        </Row>
        <Txt size={narrow ? 26 : 30} weight="800" color={color} style={{ marginTop: 4 }}>
          {value}
        </Txt>
      </GlassFrame>
    </View>
  );

  const salesName = salesFilter ? userById(s, salesFilter)?.name : '';
  return (
    <View>
      <PageTitle title="行事曆" right={<Button title="+ 安排拜訪" small full={false} onPress={() => openNew(mode === 'month' ? selDay : mode === 'day' ? anchor : today)} />} />
      {/* 控制列:電腦一列排開;手機分三列(切換/日期+本週/業務),每列撐滿寬度 */}
      <View style={[styles.ctrl, narrow && styles.ctrlNarrow]}>
        <Row gap={SP.md} style={narrow ? { alignSelf: 'stretch' } : undefined}>
          <Image source={CAL.icCalO} style={{ width: 34, height: 34 }} />
          <GlassSegment
            value={mode}
            onChange={(v) => {
              setMode(v);
              setSelId('');
              setDayOpen(false);
            }}
            options={[
              { value: 'day', label: '日' },
              { value: 'week', label: '週' },
              { value: 'month', label: '月' },
            ]}
            style={narrow ? { flex: 1 } : { width: 210 }}
          />
        </Row>
        <Row gap={SP.sm} style={narrow ? { alignSelf: 'stretch' } : undefined}>
          <View style={[styles.nav, narrow && { flex: 1 }]}>
            <Capsule3 l={LIST.fieldL} m={LIST.fieldM} r={LIST.fieldR} cap={56 * (104 / 168)} />
            <Pressable onPress={() => shift(-1)} hitSlop={10} accessibilityLabel="上一段" style={styles.navBtn}>
              <Image source={HOME_UI.chevron} style={{ width: 16, height: 16, transform: [{ rotate: '180deg' }] }} />
            </Pressable>
            <Txt weight="800" numberOfLines={1} style={narrow ? { flex: 1 } : { minWidth: 170 }} center>
              {rangeLabel}
            </Txt>
            <Pressable onPress={() => shift(1)} hitSlop={10} accessibilityLabel="下一段" style={styles.navBtn}>
              <Image source={HOME_UI.chevron} style={{ width: 16, height: 16 }} />
            </Pressable>
          </View>
          <View style={{ height: 56, justifyContent: 'center' }}>
            <Button
              title={mode === 'day' ? '今天' : mode === 'week' ? '本週' : '本月'}
              small
              full={false}
              variant="secondary"
              style={{ marginTop: 0, marginBottom: 0 }}
              onPress={() => {
                setAnchor(today);
                setSelDay(today);
              }}
            />
          </View>
        </Row>
        <View style={narrow ? { alignSelf: 'stretch' } : { width: 230 }}>
          <GlassSelect icon={CAL.icUser} value={salesName} placeholder="全部業務" onPress={() => setPickSales(true)} onClear={() => setSalesFilter('')} />
        </View>
      </View>

      <View style={styles.stats}>
        {statCard('行程總數', stats.total, CAL.icCalT, '#5FF0E4')}
        {statCard('已完成', stats.done, CAL.icCheck, '#5FF0E4')}
        {statCard('已排定', stats.scheduled, CAL.icCalClock, '#FFD84D')}
        {statCard('已取消', stats.cancelled, CAL.icX, '#FF8A86')}
      </View>

      <View
        style={{
          flexDirection: sideRight ? 'row' : 'column',
          gap: SP.lg,
          alignItems: 'flex-start',
        }}
      >
        <View
          style={{
            flex: sideRight ? 1 : undefined,
            alignSelf: 'stretch',
            minWidth: 0,
          }}
        >
          <GlassFrame kind="row" padding={12}>
            <View>
              {!sales.length ? (
                <Txt color={C.text3} center style={{ padding: SP.xl }}>
                  還沒有業務帳號
                </Txt>
              ) : mode === 'month' ? (
                monthView()
              ) : narrow ? (
                listView()
              ) : mode === 'week' ? (
                weekView()
              ) : (
                dayView()
              )}
            </View>
          </GlassFrame>
          <Row gap={SP.lg} style={{ flexWrap: 'wrap', marginTop: SP.lg }}>
            {(['done', 'scheduled', 'cancelled'] as St[]).map((k) => (
              <Row key={k} gap={6}>
                <View style={{ width: 30, height: 16 }}>
                  <NineImage src={ST[k].frame} slice={CAL.evSlice} width={6} />
                </View>
                <Txt size={T.small} color={C.text2}>
                  {ST[k].label}
                </Txt>
              </Row>
            ))}
            <Row gap={6}>
              <View style={styles.mgr}>
                <Txt size={10} weight="800" color="#FFFFFF">
                  主管
                </Txt>
              </View>
              <Txt size={T.small} color={C.text2}>
                主管安排
              </Txt>
            </Row>
            {mode === 'day' ? (
              <Row gap={6}>
                <View
                  style={{
                    width: 30,
                    height: 16,
                    borderRadius: 4,
                    overflow: 'hidden',
                    borderWidth: 1,
                    borderColor: 'rgba(0,229,255,0.3)',
                  }}
                >
                  <Image source={CAL.stripe} resizeMode="repeat" style={[StyleSheet.absoluteFill, { width: '100%', height: '100%', opacity: 0.5 }]} />
                </View>
                <Txt size={T.small} color={C.text2}>
                  空檔
                </Txt>
              </Row>
            ) : null}
          </Row>
        </View>
        {hasSide ? (
          <View
            style={{
              width: sideRight ? 330 : wide && sel ? 520 : undefined,
              alignSelf: sideRight || (wide && sel) ? 'flex-start' : 'stretch',
            }}
          >
            {side}
          </View>
        ) : null}
      </View>

      <Sheet visible={pickSales} onClose={() => setPickSales(false)} title="選擇業務" center>
        <ListRow
          title="全部業務"
          onPress={() => {
            setSalesFilter('');
            setPickSales(false);
          }}
        />
        {allSales.map((u) => (
          <ListRow
            key={u.id}
            title={u.name}
            sub={u.team}
            onPress={() => {
              setSalesFilter(u.id);
              setPickSales(false);
            }}
          />
        ))}
      </Sheet>
      {sheet ? (
        <ScheduleSheet key={sheet.key} visible onClose={() => setSheet(null)} editing={sheet.editing} date={sheet.date} salesId={sheet.salesId} defaultTime={sheet.time} salesOptions={allSales} />
      ) : null}
    </View>
  );
}

/** 右側行程詳細資訊 */
function Detail({ x, s, onEdit, onDeleted, onClose }: { x: Schedule; s: AppState; onEdit: () => void; onDeleted: () => void; onClose: () => void }) {
  const st = scheduleStatus(s, x);
  const c = customerById(s, x.customerId);
  const u = userById(s, x.salesId);
  const by = userById(s, x.createdBy);
  const d = parseYmd(x.date);
  const line = (icon: ImageSourcePropType, label: string, value?: string, tint?: boolean) => (
    <Row gap={10} style={{ alignItems: 'flex-start', marginBottom: 10 }}>
      <Image
        source={icon}
        style={{
          width: 20,
          height: 20,
          marginTop: 1,
          tintColor: tint ? '#5FF0E4' : undefined,
        }}
      />
      <Txt size={T.small} color={C.text2} style={{ width: 62 }}>
        {label}
      </Txt>
      <Txt size={T.small} weight="700" style={{ flex: 1 }}>
        {value || '—'}
      </Txt>
    </Row>
  );
  return (
    <GlassFrame kind="row" padding={16}>
      <Row
        style={{
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: SP.md,
        }}
      >
        <Row gap={10} style={{ flex: 1, alignItems: 'flex-start' }}>
          <Image source={CAL.icBuilding} style={{ width: 28, height: 28 }} />
          <View style={{ flex: 1 }}>
            <Txt size={T.h3} weight="800" style={st === 'cancelled' ? styles.strike : undefined}>
              {c?.name || '—'}
            </Txt>
            <Row gap={6} style={{ marginTop: 6, flexWrap: 'wrap' }}>
              <GlowChip tone={ST[st].chip} label={ST[st].label} />
              {isManagerArranged(x) ? <OrangeChip label="主管安排" /> : null}
            </Row>
          </View>
        </Row>
        <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="關閉">
          <Txt size={18} weight="800" color={C.text2}>
            ✕
          </Txt>
        </Pressable>
      </Row>
      {line(CAL.icUser, '業務', u ? `${u.name}${u.team ? `(${u.team})` : ''}` : undefined)}
      {line(CAL.icCalendar, '時間', `${x.date.replace(/-/g, '/')}(${WK0[d.getDay()]}) ${x.time}${x.endTime ? ` – ${x.endTime}` : ''}`)}
      {line(CAL.icTarget, '拜訪目的', x.purpose)}
      {line(RUI.layers, '題組', setById(s, x.questionSetId)?.name, true)}
      {line(CAL.icSpark, '拜訪類型', x.visitType)}
      {isManagerArranged(x) && by ? line(CAL.icPencil, '安排者', by.name) : null}
      {x.note ? (
        <View style={styles.noteBox}>
          <Row gap={8} style={{ marginBottom: 4 }}>
            <Image source={CAL.icComment} style={{ width: 18, height: 18 }} />
            <Txt size={T.small} weight="700" color={C.text2}>
              備註
            </Txt>
          </Row>
          <Txt size={T.small}>{x.note}</Txt>
        </View>
      ) : null}
      {st === 'cancelled' ? (
        <View
          style={[
            styles.noteBox,
            {
              borderColor: 'rgba(255,90,90,0.55)',
              backgroundColor: 'rgba(60,14,20,0.55)',
            },
          ]}
        >
          <Row gap={8} style={{ marginBottom: 4 }}>
            <Image source={CAL.icX} style={{ width: 18, height: 18 }} />
            <Txt size={T.small} weight="700" color="#FF8A86">
              取消原因
              {x.cancelledBy ? `(${userById(s, x.cancelledBy)?.name || ''})` : ''}
            </Txt>
          </Row>
          <Txt size={T.small}>{x.cancelReason || '未填寫'}</Txt>
        </View>
      ) : null}
      <Row gap={SP.md} style={{ marginTop: SP.md }}>
        <Pressable onPress={onEdit} accessibilityRole="button" accessibilityLabel="編輯" style={({ pressed }) => [styles.actBtn, { opacity: pressed ? 0.8 : 1 }]}>
          <Capsule3 l={LIST.fieldL} m={LIST.fieldM} r={LIST.fieldR} cap={48 * (104 / 168)} />
          <Image source={CAL.icPencil} style={{ width: 18, height: 18 }} />
          <Txt weight="800">編輯</Txt>
        </Pressable>
        <Pressable
          disabled={!!x.visitId}
          onPress={async () => {
            if (
              await confirmDialog({
                title: '刪除這個行程?',
                message: `${c?.name || ''} ${x.date} ${x.time}\n刪除後業務端也會一起移除。`,
                ok: '刪除',
                danger: true,
              })
            ) {
              deleteSchedule(x.id);
              onDeleted();
            }
          }}
          accessibilityRole="button"
          accessibilityLabel="刪除"
          style={({ pressed }) => [styles.actBtn, { opacity: x.visitId ? 0.4 : pressed ? 0.8 : 1 }]}
        >
          <Capsule3 l={CAL.btnRL} m={CAL.btnRM} r={CAL.btnRR} cap={48 * (74 / 120)} />
          <Image source={CAL.icTrash} style={{ width: 18, height: 18 }} />
          <Txt weight="800" color="#FFFFFF">
            刪除
          </Txt>
        </Pressable>
      </Row>
      {x.visitId ? (
        <Txt size={T.tiny + 1} color={C.text3} style={{ marginTop: 6 }}>
          已開始記錄的行程不能刪除
        </Txt>
      ) : null}
    </GlassFrame>
  );
}

const styles = StyleSheet.create({
  tr: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,229,255,0.14)',
  },
  th: { minHeight: 40, justifyContent: 'center' },
  nameCell: {
    width: NAME_W,
    paddingHorizontal: 10,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  dayCell: {
    minHeight: ROW_H + 16,
    padding: 6,
    gap: 6,
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(0,229,255,0.1)',
  },
  todayCol: { backgroundColor: 'rgba(255,138,31,0.07)' },
  ev: {
    minHeight: 58,
    paddingHorizontal: 10,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  evOn: {
    transform: [{ scale: 1.03 }],
    shadowColor: '#FFFFFF',
    shadowOpacity: 0.35,
    shadowRadius: 8,
  },
  strike: { textDecorationLine: 'line-through', color: '#FF8A86' },
  mgr: {
    backgroundColor: '#E8730F',
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  hourLbl: {
    position: 'absolute',
    top: 12,
    marginLeft: -18,
    width: 40,
    textAlign: 'center',
  },
  hourLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(0,229,255,0.1)',
  },
  gap: {
    position: 'absolute',
    top: 6,
    bottom: 6,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(0,229,255,0.16)',
  },
  nowWrap: {
    position: 'absolute',
    top: 2,
    bottom: 0,
    width: 80,
    alignItems: 'center',
  },
  nowLine: {
    flex: 1,
    width: 2,
    backgroundColor: '#FF8A1F',
    shadowColor: '#FF8A1F',
    shadowOpacity: 0.9,
    shadowRadius: 6,
  },
  mCell: { width: `${100 / 7}%`, minHeight: 96, padding: 10 },
  mCellBg: {
    margin: 3,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(0,229,255,0.16)',
    backgroundColor: 'rgba(5,24,31,0.55)',
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SP.md,
    marginBottom: SP.lg,
  },
  statWrap: { flexGrow: 1, flexBasis: 150, minHeight: 96, padding: 6 },
  statBig: {
    position: 'absolute',
    right: 12,
    top: '50%',
    marginTop: -32,
    width: 64,
    height: 64,
    opacity: 0.12,
  },
  ctrl: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: SP.md, marginBottom: SP.lg },
  ctrlNarrow: { flexDirection: 'column', alignItems: 'stretch', gap: SP.sm },
  nav: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 6,
    marginHorizontal: -4,
  },
  navBtn: { padding: 8 },
  noteBox: {
    marginTop: 4,
    marginBottom: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(0,229,255,0.3)',
    backgroundColor: 'rgba(3,20,26,0.6)',
    padding: 10,
  },
  actBtn: {
    flex: 1,
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
});
