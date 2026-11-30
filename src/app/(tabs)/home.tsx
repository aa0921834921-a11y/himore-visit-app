import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Screen } from '../../components/Screen';
import { Chip, Icon, Row, Txt } from '../../components/ui';
import { Loader } from '../../components/Loader';
import { NetworkBanner } from '../../components/Banners';
import { BRAND, HOME, HOME_UI } from '../../assets';
import { GlassFrame } from '../../components/GlassFrame';
import { C, R, SP, T } from '../../theme';
import { useAppState, useOnline } from '../../store/store';
import {
  currentUser,
  customerById,
  pendingConfirmVisits,
  pendingUploads,
  processingVisits,
  setById,
  todaySchedules,
  todosDue,
  visitById,
} from '../../store/selectors';
import { toggleTodo } from '../../store/actions';
import { fmtDate, fmtShortDate, weekday, ymd } from '../../lib/util';

// S02 首頁(文案 T-S02-01~T-S02-11)
export default function Home() {
  const s = useAppState();
  const online = useOnline();
  const me = currentUser(s);
  if (!me) return null;
  const schedules = todaySchedules(s, me.id);
  const pending = pendingConfirmVisits(s, me.id);
  const proc = processingVisits(s, me.id);
  const uploads = pendingUploads(s, me.id);
  const todos = todosDue(s, me.id);
  const hour = new Date().getHours();
  const greet = hour < 11 ? '早安' : hour < 18 ? '午安' : '晚安';
  const today = ymd();

  const failedUp = uploads.some((v) => v.upload === 'failed');
  const cloud = !online || failedUp ? HOME.icCloudWarn : uploads.length ? HOME.icCloudUp : HOME.icCloudDone;
  const upText = !online ? (uploads.length ? `${uploads.length} 筆等待網路` : '目前離線') : failedUp ? '有上傳失敗,點此查看' : uploads.length ? `${uploads.length} 筆上傳中` : '全部已完成';

  return (
    <Screen bg="home" bottomInset={false}>
      {/* 頁首:問候+日期,右上 Logo 與橘色光線 */}
      <View style={styles.header}>
        <Image source={HOME.swoosh} style={styles.swoosh} resizeMode="stretch" />
        <View style={{ flex: 1 }}>
          <Row gap={SP.sm}>
            <Image source={HOME_UI.titleBar} style={styles.bar} />
            <Txt size={T.h2} weight="800">
              {me.name},{greet}
            </Txt>
          </Row>
          <Txt size={T.small} color={C.text2} style={{ marginLeft: 12, marginTop: 2 }}>
            {fmtDate(today)}(週{weekday(today)})・{me.team}
          </Txt>
        </View>
        <Image source={BRAND.logo} style={{ width: 110, height: 110 / BRAND.logoRatio, marginTop: 4 }} resizeMode="contain" />
      </View>

      <NetworkBanner />

      {/* 今日拜訪 */}
      <GlassFrame kind="big" overlay={<Image source={HOME.cardGlow} style={styles.cardGlow} resizeMode="stretch" />}>
        <Row style={{ justifyContent: 'space-between', marginBottom: SP.sm }}>
          <Row gap={SP.sm}>
            <Image source={HOME_UI.titleBar} style={styles.bar} />
            <Txt size={T.h3} weight="800">
              今日拜訪({schedules.length} 場)
            </Txt>
          </Row>
          <GlassChip label="由管理者安排" />
        </Row>
        {schedules.length === 0 ? (
          <Txt color={C.text2} style={{ paddingVertical: SP.md }}>
            今天沒有安排拜訪。臨時拜訪可按下方新增。
          </Txt>
        ) : (
          schedules.map((x, i) => {
            const c = customerById(s, x.customerId);
            const set = setById(s, x.questionSetId);
            const v = visitById(s, x.visitId);
            const status = v ? (v.status === 'confirmed' ? '已入庫' : v.status === 'pending_confirm' ? '待確認' : v.status === 'draft' ? '記錄中' : '處理中') : undefined;
            return (
              <Pressable
                key={x.id}
                onPress={() => router.push({ pathname: '/customer/[id]/briefing', params: { id: x.customerId, scheduleId: x.id } })}
                style={({ pressed }) => [styles.visitRow, i > 0 && styles.visitRowBorder, pressed && { opacity: 0.7 }]}
              >
                <Txt size={T.h3} weight="700" color={C.teal} style={{ width: 58 }}>
                  {x.time}
                </Txt>
                <View style={{ flex: 1 }}>
                  <Txt weight="600" numberOfLines={1}>
                    {c?.name || '未知客戶'}
                  </Txt>
                  <Txt size={T.small} color={C.text2} numberOfLines={1}>
                    題組:{set?.name || '未指定'}
                  </Txt>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Chip label={x.visitType} tone={x.visitType === '初次' ? 'teal' : 'orange'} style={{ alignSelf: 'flex-end' }} />
                  {status ? (
                    <Txt size={T.tiny} color={status === '已入庫' ? C.teal : C.yellow}>
                      {status}
                    </Txt>
                  ) : null}
                </View>
              </Pressable>
            );
          })
        )}
        <OrangeButton title="新增臨時拜訪" onPress={() => router.navigate({ pathname: '/record', params: { adhoc: '1', t: String(Date.now()) } })} />
      </GlassFrame>

      {/* 待確認/上傳狀態 */}
      <Row style={{ marginTop: SP.md, alignItems: 'stretch' }} gap={SP.md}>
        <GlassFrame kind="mini" padding={9} style={styles.mini} onPress={() => router.navigate('/pending')}>
          <Image source={HOME.icPending} style={styles.miniIcon} />
          <View style={{ flex: 1 }}>
            <Txt size={14} weight="800" numberOfLines={1}>
              待確認 {pending.length} 筆
            </Txt>
            <Txt size={T.tiny} color={C.text2} numberOfLines={1}>
              {proc.length ? `另有 ${proc.length} 筆處理中` : '確認後才會入庫'}
            </Txt>
          </View>
          <Image source={HOME_UI.chevron} style={styles.chev} />
        </GlassFrame>
        <GlassFrame kind="mini" padding={9} style={styles.mini} onPress={() => router.navigate('/me')}>
          <Image source={cloud} style={styles.miniIcon} />
          <View style={{ flex: 1 }}>
            <Txt size={14} weight="800" numberOfLines={1}>
              上傳狀態
            </Txt>
            <Txt size={T.tiny} color={!online || failedUp ? C.orange : C.text2} numberOfLines={1}>
              {upText}
            </Txt>
          </View>
          <Image source={HOME_UI.chevron} style={styles.chev} />
        </GlassFrame>
      </Row>

      {proc.length ? (
        <>
          <OrangeTitle title={`處理中(${proc.length})`} />
          {proc.map((v) => (
            <GlassFrame key={v.id} kind="row" padding={14} style={{ marginBottom: SP.sm + 4 }} onPress={() => router.push(`/visit/${v.id}/processing`)}>
              <Row>
                {v.status === 'failed' ? <Icon name="warn" size={20} color={C.red} /> : <Loader size={22} />}
                <Txt style={{ flex: 1 }} numberOfLines={1}>
                  {customerById(s, v.customerId)?.name || '未指定客戶'}
                </Txt>
                <Txt size={T.small} color={v.status === 'failed' ? '#FF6B66' : C.text2}>
                  {v.status === 'failed' ? '處理失敗' : v.upload === 'pending' ? '等待上傳' : '處理中'}
                </Txt>
              </Row>
            </GlassFrame>
          ))}
        </>
      ) : null}

      <OrangeTitle title={`今日待辦(${todos.filter((t) => !t.done).length})`} />
      {todos.length === 0 ? (
        <Txt color={C.text2}>今天沒有到期的待辦。</Txt>
      ) : (
        todos.map((t) => (
          // 點勾選框=完成/取消;點其他地方=打開客戶檔案
          <GlassFrame key={t.id} kind="row" padding={14} style={{ marginBottom: SP.sm + 4 }} onPress={t.customerId ? () => router.push(`/customer/${t.customerId}`) : undefined}>
            <Row gap={SP.md}>
              <Pressable onPress={() => toggleTodo(t.id)} hitSlop={12} accessibilityRole="checkbox" accessibilityState={{ checked: t.done }} accessibilityLabel={t.done ? '取消完成' : '標示完成'}>
                <Image source={t.done ? HOME_UI.cbOn : HOME_UI.cbOff} style={styles.cb} />
              </Pressable>
              <View style={{ flex: 1 }}>
                <Txt weight="700" color={t.done ? C.text3 : C.text} style={t.done ? { textDecorationLine: 'line-through' } : undefined} numberOfLines={2}>
                  {t.content}
                </Txt>
                <Txt size={T.small} color={t.due && t.due < today && !t.done ? C.orange : C.text2} numberOfLines={1}>
                  {`${customerById(s, t.customerId)?.name || ''}${t.due ? `・${t.due < today ? '已逾期 ' : ''}${fmtShortDate(t.due)}` : ''}`}
                </Txt>
              </View>
              {t.customerId ? <Image source={HOME_UI.chevron} style={styles.chev} /> : null}
            </Row>
          </GlassFrame>
        ))
      )}
      <View style={{ height: SP.xl }} />
    </Screen>
  );
}

/** 標籤:GPT 畫的膠囊框(左/中/右三段)+日曆圖示 */
function GlassChip({ label }: { label: string }) {
  return (
    <View style={styles.chip}>
      <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
        <Image source={HOME_UI.chipL} style={{ width: 20, height: '100%' }} resizeMode="stretch" />
        <Image source={HOME_UI.chipM} style={{ flex: 1, height: '100%' }} resizeMode="stretch" />
        <Image source={HOME_UI.chipR} style={{ width: 20, height: '100%' }} resizeMode="stretch" />
      </View>
      <Image source={HOME_UI.calendar} style={{ width: 15, height: 15 }} />
      <Txt size={T.small} weight="700" color="#DDE7EA">
        {label}
      </Txt>
    </View>
  );
}

/** 橘色膠囊按鈕:設計圖切成左/中/右三段,寬度可伸縮不變形;按下時換成按下的圖 */
function OrangeButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={{ marginTop: SP.md }}>
      {({ pressed }) => (
        <View style={styles.obtn}>
          <View style={[StyleSheet.absoluteFill, { flexDirection: 'row', opacity: pressed ? 0 : 1 }]}>
            <Image source={HOME.btnL} style={styles.obCap} resizeMode="stretch" />
            <Image source={HOME.btnM} style={styles.obMid} resizeMode="stretch" />
            <Image source={HOME.btnR} style={styles.obCap} resizeMode="stretch" />
          </View>
          <View style={[StyleSheet.absoluteFill, { flexDirection: 'row', opacity: pressed ? 1 : 0 }]}>
            <Image source={HOME.btnPL} style={styles.obCap} resizeMode="stretch" />
            <Image source={HOME.btnPM} style={styles.obMid} resizeMode="stretch" />
            <Image source={HOME.btnPR} style={styles.obCap} resizeMode="stretch" />
          </View>
          <Row gap={SP.sm} style={{ paddingBottom: 3 }}>
            <Txt size={26} weight="800" color={C.white} style={{ marginTop: -3 }}>
              +
            </Txt>
            <Txt size={T.h3} weight="800" color={C.white}>
              {title}
            </Txt>
          </Row>
          <Txt size={22} weight="800" color="rgba(255,255,255,0.9)" style={styles.obArrow}>
            »
          </Txt>
        </View>
      )}
    </Pressable>
  );
}

/** 區塊標題:左側橘色豎線 */
function OrangeTitle({ title }: { title: string }) {
  return (
    <Row gap={SP.sm} style={{ marginTop: SP.xl, marginBottom: SP.md }}>
      <Image source={HOME_UI.titleBar} style={styles.bar} />
      <Txt size={T.h3} weight="800">
        {title}
      </Txt>
    </Row>
  );
}

const BTN_H = 54; // 橘色按鈕高度(含光暈)
const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', marginTop: SP.md, marginBottom: SP.lg, minHeight: 64 },
  swoosh: { position: 'absolute', right: -SP.lg, top: 6, width: 330, height: 48 },
  bar: { width: 5, height: 24 },
  chip: { height: 34, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14 },
  chev: { width: 14, height: 14, opacity: 0.85 },
  cb: { width: 30, height: 30 },
  glass: {
    borderRadius: 22,
    padding: SP.lg,
    borderWidth: 1.5,
    borderColor: 'rgba(0,229,255,0.38)',
    backgroundColor: 'rgba(16,52,62,0.62)',
    overflow: 'hidden',
    shadowColor: '#00E5FF',
    shadowOpacity: 0.22,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  // 上半部一層淡淡的亮面,做出玻璃感
  glassShine: { position: 'absolute', left: 0, right: 0, top: 0, height: '45%', backgroundColor: 'rgba(255,255,255,0.035)' },
  cardGlow: { position: 'absolute', left: 0, bottom: 0, width: 150, height: 150 * (412 / 700), opacity: 0.85 },
  mini: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  miniIcon: { width: 40, height: 40 },
  obtn: { height: BTN_H, alignItems: 'center', justifyContent: 'center', marginHorizontal: SP.lg },
  obCap: { width: BTN_H * (170 / 150), height: BTN_H },
  obMid: { flex: 1, height: BTN_H },
  obArrow: { position: 'absolute', right: 30, top: (BTN_H - 30) / 2 - 2 },
  visitRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: SP.md, gap: SP.sm },
  visitRowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.lineSoft },
  dot: { width: 8, height: 8, borderRadius: R.pill },
});
