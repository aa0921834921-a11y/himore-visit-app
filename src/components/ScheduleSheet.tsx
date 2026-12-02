import React, { useState } from 'react';
import { Image, StyleSheet, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Sheet } from './Sheet';
import { Button, Chip, ListRow, Row, Txt } from './ui';
import { GlassFieldRow } from './ListUI';
import { GlassFrame } from './GlassFrame';
import { CustomerPicker } from './Pickers';
import { DatePickerSheet, TimePickerSheet } from './DateTimePickers';
import { CAL, HOME_UI, LIST, RUI } from '../assets';
import { C, SP, T } from '../theme';
import { useAppState } from '../store/store';
import { upsertSchedule } from '../store/actions';
import { customerById, customerVisitType, setById, setsForCustomer, suggestedSetId, userById } from '../store/selectors';
import { addDays, parseYmd, ymd } from '../lib/util';
import type { Schedule, User } from '../types';

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
const fmtDate = (d: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  const x = parseYmd(d);
  return `${d.replace(/-/g, '/')}(${WEEK[x.getDay()]})`;
};

/**
 * 新增/編輯行程(GPT 設計稿):業務自己排;日期、時間完全自由設定(點選月曆、點選時間)
 * 後台主管安排時多一個「業務」欄位(salesOptions);主管安排的行程業務也可以改。
 * 呼叫端每次打開請給不同 key(重新掛載才會帶入新的初始值)。
 */
export function ScheduleSheet({
  visible,
  onClose,
  editing,
  date,
  salesId,
  salesOptions,
  defaultTime,
  customerId,
}: {
  visible: boolean;
  onClose: () => void;
  editing?: Schedule;
  date: string;
  salesId?: string;
  salesOptions?: User[];
  defaultTime?: string;
  /** 從客戶檔案「安排下次拜訪」打開時,預先帶入客戶 */
  customerId?: string;
}) {
  const s = useAppState();
  const [f, setF] = useState(() =>
    editing
      ? { date: editing.date, time: editing.time, endTime: editing.endTime || '', salesId: editing.salesId, customerId: editing.customerId, questionSetId: editing.questionSetId || '', purpose: editing.purpose || '', note: editing.note || '' }
      : {
          date,
          time: defaultTime || '',
          endTime: '',
          salesId: salesId || '',
          customerId: customerId || '',
          questionSetId: customerId ? suggestedSetId(s, customerId, customerVisitType(s, customerId)) || '' : '',
          purpose: '',
          note: '',
        },
  );
  const [pick, setPick] = useState<'' | 'customer' | 'set' | 'date' | 'time' | 'end' | 'sales'>('');
  const [err, setErr] = useState('');

  const customer = customerById(s, f.customerId);
  const set = setById(s, f.questionSetId);
  const sales = userById(s, f.salesId);

  const save = () => {
    if (salesOptions && !f.salesId) return setErr('請選擇業務');
    if (!f.time) return setErr('請選擇開始時間');
    if (f.endTime && f.endTime <= f.time) return setErr('結束時間要晚於開始時間');
    if (!f.customerId) return setErr('請選擇客戶');
    upsertSchedule({
      id: editing?.id,
      date: f.date,
      time: f.time,
      endTime: f.endTime || undefined,
      salesId: f.salesId,
      customerId: f.customerId,
      visitType: customerVisitType(s, f.customerId),
      questionSetId: f.questionSetId,
      purpose: f.purpose.trim() || undefined,
      note: f.note.trim() || undefined,
      visitId: editing?.visitId,
      status: editing?.status,
    });
    onClose();
  };

  const down = <Image source={HOME_UI.chevron} style={styles.down} />;
  const quick = [
    { n: 0, label: '今天' },
    { n: 1, label: '明天' },
    { n: 2, label: '後天' },
  ];

  return (
    <>
      <Sheet
        visible={visible && !pick}
        onClose={onClose}
        title={editing ? '編輯行程' : salesOptions ? '安排拜訪' : '新增行程'}
        center
        maxHeight="92%"
        footer={
          <Row gap={SP.md}>
            <Button title="取消" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
            <Button title="儲存行程" onPress={save} style={{ flex: 1 }} />
          </Row>
        }
      >
        {salesOptions ? (
          <>
            <GlassFieldRow icon={CAL.icUser} label="業務" onPress={() => setPick('sales')} right={down}>
              <Txt weight="800" color={sales ? C.text : C.text3} numberOfLines={1}>
                {sales ? `${sales.name}${sales.team ? `(${sales.team})` : ''}` : '請選擇業務'}
              </Txt>
            </GlassFieldRow>
            <View style={styles.gap} />
          </>
        ) : null}
        <GlassFieldRow icon={CAL.icCalendar} label="日期" onPress={() => setPick('date')} right={<Image source={CAL.icCalT} style={{ width: 24, height: 24 }} />}>
          <Txt size={T.h3} weight="800">
            {fmtDate(f.date)}
          </Txt>
        </GlassFieldRow>
        <Row gap={8} style={{ justifyContent: 'center', marginTop: 6, marginBottom: SP.md }}>
          {quick.map((q) => {
            const d = ymd(addDays(new Date(), q.n));
            return <Chip key={q.n} label={q.label} tone="teal" selected={f.date === d} onPress={() => setF({ ...f, date: d })} />;
          })}
        </Row>
        <Row gap={SP.sm}>
          <View style={{ flex: 1 }}>
            <GlassFieldRow icon={CAL.icClock} label="開始" labelWidth={32} onPress={() => setPick('time')}>
              <Txt size={T.body + 1} weight="800" color={f.time ? C.text : C.text3} numberOfLines={1}>
                {f.time || '--:--'}
              </Txt>
            </GlassFieldRow>
          </View>
          <View style={{ flex: 1 }}>
            <GlassFieldRow icon={CAL.icClock} label="結束" labelWidth={32} onPress={() => setPick('end')}>
              <Txt size={f.endTime ? T.body + 1 : T.small} weight="800" color={f.endTime ? C.text : C.text3} numberOfLines={1}>
                {f.endTime || '可略過'}
              </Txt>
            </GlassFieldRow>
          </View>
        </Row>
        <View style={styles.gap} />
        <GlassFieldRow icon={LIST.icPeople} label="客戶" onPress={() => setPick('customer')} right={down}>
          <Txt weight="800" color={customer ? C.text : C.text3} numberOfLines={1}>
            {customer?.name || '請選擇客戶'}
          </Txt>
        </GlassFieldRow>
        <View style={styles.gap} />
        <GlassFieldRow icon={CAL.icTarget} label="拜訪目的">
          <TextInput value={f.purpose} onChangeText={(t) => setF({ ...f, purpose: t })} placeholder="例:醫療線擴線需求確認" placeholderTextColor={C.text3} style={styles.input} />
        </GlassFieldRow>
        <View style={styles.gap} />
        <GlassFieldRow icon={RUI.layers} label="題組" onPress={() => setPick('set')} right={down}>
          <Txt weight="800" color={set ? C.text : C.text3} numberOfLines={1}>
            {set?.name || '選擇題組'}
          </Txt>
        </GlassFieldRow>
        <Txt size={T.tiny + 1} color={C.text3} style={{ textAlign: 'right', marginTop: 2, marginBottom: SP.sm }}>
          可略過
        </Txt>
        <GlassFrame kind="row" padding={12}>
          <Row gap={SP.sm}>
            <Image source={CAL.icPencil} style={{ width: 22, height: 22 }} />
            <View style={styles.sep} />
            <Txt size={T.small} weight="700" color="#CFE0E4">
              備註
            </Txt>
          </Row>
          <TextInput
            value={f.note}
            onChangeText={(t) => setF({ ...f, note: t })}
            placeholder="例如:記得帶型錄"
            placeholderTextColor={C.text3}
            multiline
            style={styles.note}
          />
        </GlassFrame>
        {err ? (
          <Txt size={T.small} color="#FF8A86" style={{ marginTop: SP.sm }}>
            {err}
          </Txt>
        ) : null}
        {editing && editing.status !== 'cancelled' && !salesOptions ? (
          <Button
            title="前往拜訪簡報・開始記錄"
            variant="secondary"
            style={{ marginTop: SP.md }}
            onPress={() => {
              onClose();
              router.push({ pathname: '/customer/[id]/briefing', params: { id: editing.customerId, scheduleId: editing.id } });
            }}
          />
        ) : null}
      </Sheet>

      {pick === 'date' ? <DatePickerSheet visible value={f.date} onClose={() => setPick('')} onPick={(d) => setF({ ...f, date: d })} /> : null}
      {pick === 'time' || pick === 'end' ? (
        <TimePickerSheet
          visible
          title={pick === 'time' ? '開始時間' : '結束時間'}
          value={pick === 'time' ? f.time || '09:00' : f.endTime || (f.time ? `${String(Math.min(23, Number(f.time.slice(0, 2)) + 1)).padStart(2, '0')}:${f.time.slice(3)}` : '10:00')}
          allowClear={pick === 'end'}
          onClose={() => setPick('')}
          onPick={(t) => setF(pick === 'time' ? { ...f, time: t } : { ...f, endTime: t })}
        />
      ) : null}
      <CustomerPicker
        visible={visible && pick === 'customer'}
        selectedId={f.customerId}
        onClose={() => setPick('')}
        onPick={(c) => {
          const next = { ...f, customerId: c.id };
          if (!f.questionSetId) next.questionSetId = suggestedSetId(s, c.id, customerVisitType(s, c.id)) || '';
          setF(next);
          setPick('');
        }}
      />
      <Sheet visible={visible && pick === 'set'} onClose={() => setPick('')} title="選擇題組" center>
        <ListRow
          title="不使用題組"
          onPress={() => {
            setF({ ...f, questionSetId: '' });
            setPick('');
          }}
          right={!f.questionSetId ? <Chip label="已選" tone="teal" /> : undefined}
        />
        {setsForCustomer(s, f.customerId).map((x) => (
          <ListRow
            key={x.id}
            title={`${x.scope === 'customer' ? '專屬・' : ''}${x.name}`}
            sub={`共 ${x.items.length} 題`}
            onPress={() => {
              setF({ ...f, questionSetId: x.id });
              setPick('');
            }}
            right={x.id === f.questionSetId ? <Chip label="已選" tone="teal" /> : undefined}
          />
        ))}
      </Sheet>
      {salesOptions ? (
        <Sheet visible={visible && pick === 'sales'} onClose={() => setPick('')} title="選擇業務" center>
          {salesOptions.map((u) => (
            <ListRow
              key={u.id}
              title={u.name}
              sub={u.team}
              onPress={() => {
                setF({ ...f, salesId: u.id });
                setPick('');
              }}
              right={u.id === f.salesId ? <Chip label="已選" tone="teal" /> : undefined}
            />
          ))}
        </Sheet>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  gap: { height: SP.md },
  down: { width: 16, height: 16, transform: [{ rotate: '90deg' }] },
  input: { color: C.text, fontSize: T.body, fontWeight: '700', paddingVertical: 6, outlineStyle: 'none' as never },
  sep: { width: 1, height: 22, backgroundColor: 'rgba(0,229,255,0.35)' },
  note: {
    marginTop: SP.sm,
    minHeight: 90,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(0,229,255,0.35)',
    backgroundColor: 'rgba(3,20,26,0.6)',
    padding: 12,
    color: C.text,
    fontSize: T.body,
    textAlignVertical: 'top',
    outlineStyle: 'none' as never,
  },
});
