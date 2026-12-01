import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Sheet } from './Sheet';
import { Button, Row, Txt } from './ui';
import { HOME_UI } from '../assets';
import { C, SP, T } from '../theme';
import { addDays, parseYmd, ymd } from '../lib/util';

const WEEK = ['一', '二', '三', '四', '五', '六', '日'];

/** 選日期:月曆格(週一開始),左右切換月份 */
export function DatePickerSheet({ visible, value, onClose, onPick }: { visible: boolean; value: string; onClose: () => void; onPick: (d: string) => void }) {
  const init = /^\d{4}-\d{2}-\d{2}$/.test(value) ? parseYmd(value) : new Date();
  const [month, setMonth] = useState(new Date(init.getFullYear(), init.getMonth(), 1));
  const first = month;
  const start = addDays(first, -((first.getDay() + 6) % 7));
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const today = ymd();
  return (
    <Sheet visible={visible} onClose={onClose} title="選擇日期" center>
      <Row style={{ justifyContent: 'space-between', marginBottom: SP.sm }}>
        <Pressable onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} hitSlop={10} accessibilityLabel="上個月" style={{ padding: 6 }}>
          <Image source={HOME_UI.chevron} style={{ width: 18, height: 18, transform: [{ rotate: '180deg' }] }} />
        </Pressable>
        <Txt size={T.h3} weight="800">
          {month.getFullYear()} 年 {month.getMonth() + 1} 月
        </Txt>
        <Pressable onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} hitSlop={10} accessibilityLabel="下個月" style={{ padding: 6 }}>
          <Image source={HOME_UI.chevron} style={{ width: 18, height: 18 }} />
        </Pressable>
      </Row>
      <View style={styles.grid}>
        {WEEK.map((w) => (
          <Txt key={w} size={T.small} color={C.text2} center style={styles.cell}>
            {w}
          </Txt>
        ))}
        {cells.map((d) => {
          const k = ymd(d);
          const inMonth = d.getMonth() === month.getMonth();
          const on = k === value;
          return (
            <Pressable
              key={k}
              onPress={() => {
                onPick(k);
                onClose();
              }}
              style={[styles.cell, styles.day, on && styles.dayOn, k === today && !on && styles.dayToday]}
              accessibilityRole="button"
              accessibilityLabel={`${d.getMonth() + 1}月${d.getDate()}日`}
            >
              <Txt weight={on ? '800' : '600'} color={on ? '#FFFFFF' : inMonth ? C.text : C.text3}>
                {d.getDate()}
              </Txt>
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

/** 選時間:點小時、點分鐘(每 5 分鐘一格),時間完全自由設定 */
export function TimePickerSheet({ visible, title, value, onClose, onPick, allowClear }: { visible: boolean; title: string; value: string; onClose: () => void; onPick: (t: string) => void; allowClear?: boolean }) {
  const m = /^(\d{2}):(\d{2})$/.exec(value);
  const [h, setH] = useState(m ? Number(m[1]) : 9);
  const [mi, setMi] = useState(m ? Number(m[2]) : 0);
  const fmt = (x: number) => String(x).padStart(2, '0');
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const mins = Array.from({ length: 12 }, (_, i) => i * 5);
  if (m && !mins.includes(Number(m[2]))) mins.push(Number(m[2]));
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title}
      center
      footer={
        <Row gap={SP.md}>
          {allowClear ? (
            <Button
              title="清除"
              variant="secondary"
              style={{ flex: 1 }}
              onPress={() => {
                onPick('');
                onClose();
              }}
            />
          ) : null}
          <Button
            title={`確定 ${fmt(h)}:${fmt(mi)}`}
            style={{ flex: 2 }}
            onPress={() => {
              onPick(`${fmt(h)}:${fmt(mi)}`);
              onClose();
            }}
          />
        </Row>
      }
    >
      <Txt size={T.small} color={C.text2} weight="700" style={{ marginBottom: 6 }}>
        時
      </Txt>
      <View style={styles.chips}>
        {hours.map((x) => (
          <Pressable key={x} onPress={() => setH(x)} style={[styles.chip, x === h && styles.chipOn]} accessibilityRole="button" accessibilityLabel={`${x} 點`}>
            <Txt weight="700" color={x === h ? '#FFFFFF' : C.text}>
              {fmt(x)}
            </Txt>
          </Pressable>
        ))}
      </View>
      <Txt size={T.small} color={C.text2} weight="700" style={{ marginTop: SP.md, marginBottom: 6 }}>
        分
      </Txt>
      <View style={styles.chips}>
        {mins
          .sort((a, b) => a - b)
          .map((x) => (
            <Pressable key={x} onPress={() => setMi(x)} style={[styles.chip, x === mi && styles.chipOn]} accessibilityRole="button" accessibilityLabel={`${x} 分`}>
              <Txt weight="700" color={x === mi ? '#FFFFFF' : C.text}>
                {fmt(x)}
              </Txt>
            </Pressable>
          ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, paddingVertical: 6 },
  day: { alignItems: 'center', justifyContent: 'center', height: 42, borderRadius: 12 },
  dayOn: { backgroundColor: '#E8730F', shadowColor: '#FF8A1F', shadowOpacity: 0.7, shadowRadius: 8 },
  dayToday: { borderWidth: 1, borderColor: 'rgba(0,229,255,0.6)' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { width: 54, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(0,229,255,0.45)', backgroundColor: 'rgba(8,40,48,0.8)' },
  chipOn: { backgroundColor: '#E8730F', borderColor: '#FFB066' },
});
