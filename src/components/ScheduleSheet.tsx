import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Sheet } from './Sheet';
import { Button, Chip, Field, ListRow, Row, Txt } from './ui';
import { GlassSelect } from './ListUI';
import { CustomerPicker } from './Pickers';
import { LIST, RUI } from '../assets';
import { C, SP, T } from '../theme';
import { useAppState } from '../store/store';
import { upsertSchedule } from '../store/actions';
import { customerById, customerVisitType, setById, setsForCustomer, suggestedSetId } from '../store/selectors';
import { addDays, ymd } from '../lib/util';
import type { Schedule } from '../types';

/** 時間輸入:接受 930、9:30、0930 → 09:30 */
function normTime(t: string): string | null {
  const m = t.trim().replace(':', ':').match(/^(\d{1,2}):?(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
}

/**
 * 新增/編輯行程(業務自己排;日期、時間完全自由設定)
 * 主管在後台安排的行程也可以在這裡改。
 */
export function ScheduleSheet({ visible, onClose, editing, date, salesId }: { visible: boolean; onClose: () => void; editing?: Schedule; date: string; salesId: string }) {
  const s = useAppState();
  // 每次打開都會重新建立(呼叫端用 key 重新掛載),初始值直接取自要編輯的行程
  const [f, setF] = useState(() =>
    editing
      ? { date: editing.date, time: editing.time, endTime: editing.endTime || '', customerId: editing.customerId, questionSetId: editing.questionSetId || '', purpose: editing.purpose || '', note: editing.note || '' }
      : { date, time: '', endTime: '', customerId: '', questionSetId: '', purpose: '', note: '' },
  );
  const [pickCustomer, setPickCustomer] = useState(false);
  const [pickSet, setPickSet] = useState(false);
  const [err, setErr] = useState('');

  const customer = customerById(s, f.customerId);
  const set = setById(s, f.questionSetId);

  const save = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) return setErr('日期格式請用 2026-12-02');
    const t = normTime(f.time);
    if (!t) return setErr('請填開始時間,例如 09:30');
    const e = f.endTime.trim() ? normTime(f.endTime) : undefined;
    if (e === null) return setErr('結束時間格式請用 10:30');
    if (e && e <= t) return setErr('結束時間要晚於開始時間');
    if (!f.customerId) return setErr('請選擇客戶');
    upsertSchedule({
      id: editing?.id,
      date: f.date,
      time: t,
      endTime: e || undefined,
      salesId: editing?.salesId || salesId,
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

  const quick = [
    { n: 0, label: '今天' },
    { n: 1, label: '明天' },
    { n: 2, label: '後天' },
  ];

  return (
    <>
      <Sheet
        visible={visible && !pickCustomer && !pickSet}
        onClose={onClose}
        title={editing ? '編輯行程' : '新增行程'}
        footer={
          <Row gap={SP.md}>
            <Button title="取消" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
            <Button title="儲存行程" onPress={save} style={{ flex: 1 }} />
          </Row>
        }
      >
        <Field label="日期" value={f.date} onChangeText={(t) => setF({ ...f, date: t })} placeholder="2026-12-02" autoCapitalize="none" />
        <Row gap={6} style={{ marginTop: -SP.sm, marginBottom: SP.md, flexWrap: 'wrap' }}>
          {quick.map((q) => (
            <Chip key={q.n} label={q.label} tone="teal" selected={f.date === ymd(addDays(new Date(), q.n))} onPress={() => setF({ ...f, date: ymd(addDays(new Date(), q.n)) })} />
          ))}
        </Row>
        <Row gap={SP.md}>
          <Field label="開始時間" value={f.time} onChangeText={(t) => setF({ ...f, time: t })} placeholder="14:00" keyboardType="numbers-and-punctuation" style={{ flex: 1 }} />
          <Field label="結束時間(可略過)" value={f.endTime} onChangeText={(t) => setF({ ...f, endTime: t })} placeholder="15:00" keyboardType="numbers-and-punctuation" style={{ flex: 1 }} />
        </Row>
        <Txt size={T.small} color={C.text2} weight="600" style={{ marginBottom: 6 }}>
          客戶
        </Txt>
        <GlassSelect icon={LIST.icPeople} value={customer?.name} placeholder="請選擇客戶" onPress={() => setPickCustomer(true)} glow={false} />
        <View style={{ height: SP.md }} />
        <Field label="拜訪目的" value={f.purpose} onChangeText={(t) => setF({ ...f, purpose: t })} placeholder="例:醫療線擴線需求確認" />
        <Txt size={T.small} color={C.text2} weight="600" style={{ marginBottom: 6 }}>
          題組(可略過)
        </Txt>
        <GlassSelect icon={RUI.layers} value={set?.name} placeholder="選擇題組" onPress={() => setPickSet(true)} onClear={() => setF({ ...f, questionSetId: '' })} glow={false} />
        <View style={{ height: SP.md }} />
        <Field label="備註" value={f.note} onChangeText={(t) => setF({ ...f, note: t })} placeholder="例如:記得帶型錄" multiline />
        {err ? (
          <Txt size={T.small} color="#FF8A86" style={{ marginBottom: SP.sm }}>
            {err}
          </Txt>
        ) : null}
        {editing && editing.status !== 'cancelled' ? (
          <Button
            title="前往拜訪簡報・開始記錄"
            variant="secondary"
            onPress={() => {
              onClose();
              router.push({ pathname: '/customer/[id]/briefing', params: { id: editing.customerId, scheduleId: editing.id } });
            }}
          />
        ) : null}
      </Sheet>
      <CustomerPicker
        visible={visible && pickCustomer}
        selectedId={f.customerId}
        onClose={() => setPickCustomer(false)}
        onPick={(c) => {
          // 選了客戶:題組沒選的話,自動帶入建議題組(初次/複訪)
          const next = { ...f, customerId: c.id };
          if (!f.questionSetId) next.questionSetId = suggestedSetId(s, c.id, customerVisitType(s, c.id)) || '';
          setF(next);
          setPickCustomer(false);
        }}
      />
      <Sheet visible={visible && pickSet} onClose={() => setPickSet(false)} title="選擇題組">
        {setsForCustomer(s, f.customerId).map((x) => (
          <ListRow
            key={x.id}
            title={`${x.scope === 'customer' ? '專屬・' : ''}${x.name}`}
            sub={`共 ${x.items.length} 題`}
            onPress={() => {
              setF({ ...f, questionSetId: x.id });
              setPickSet(false);
            }}
            right={x.id === f.questionSetId ? <Chip label="已選" tone="teal" /> : undefined}
          />
        ))}
        {!setsForCustomer(s, f.customerId).length ? (
          <Txt color={C.text2} style={{ paddingVertical: SP.md }}>
            目前沒有可用的題組。
          </Txt>
        ) : null}
      </Sheet>
    </>
  );
}

