import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Screen } from '../../components/Screen';
import { Button, EmptyState, Txt } from '../../components/ui';
import { AddButton, CustomerCard, GlassSearch, GlassSegment, GlowChip, PageHead, UpdateLine } from '../../components/ListUI';
import { LIST } from '../../assets';
import { QuickAddCustomer } from '../../components/Pickers';
import { BusinessCardFlow } from '../../components/BusinessCard';
import { Sheet } from '../../components/Sheet';
import { C, SP, T } from '../../theme';
import { useAppState, useOnline } from '../../store/store';
import { avoidItems, currentUser, customerVisitType, lastConfirmedVisit } from '../../store/selectors';
import { fmtDate, fmtDateTime } from '../../lib/util';

// S13 客戶清單(文案 T-S13-01~T-S13-12):只列出自己負責的客戶
export default function Customers() {
  const s = useAppState();
  const online = useOnline();
  const me = currentUser(s);
  const [q, setQ] = useState('');
  const [mode, setMode] = useState<'mine' | 'recent'>('mine');
  const [adding, setAdding] = useState(false);
  const [menu, setMenu] = useState(false);
  const [card, setCard] = useState(false);

  const list = useMemo(() => {
    const mine = s.customers.filter((c) => c.ownerId === me?.id);
    const withLast = mine.map((c) => ({ c, last: lastConfirmedVisit(s, c.id) }));
    const filtered = withLast.filter(
      ({ c }) => !q || c.name.includes(q) || c.code.includes(q) || c.contacts.some((x) => x.name.includes(q)),
    );
    if (mode === 'recent') return filtered.filter((x) => x.last).sort((a, b) => (b.last?.visitAt || '').localeCompare(a.last?.visitAt || ''));
    return filtered.sort((a, b) => a.c.name.localeCompare(b.c.name, 'zh-Hant'));
  }, [s, me, q, mode]);

  return (
    <Screen bg="base" bottomInset={false}>
      <PageHead title="客戶" right={<AddButton label="新增客戶" onPress={() => setMenu(true)} />} />
      <GlassSearch value={q} onChangeText={setQ} placeholder="搜尋公司名稱或聯絡人" style={{ marginBottom: SP.sm }} />
      <GlassSegment
        value={mode}
        onChange={setMode}
        options={[
          { value: 'mine', label: '我負責的', icon: LIST.icUser },
          { value: 'recent', label: '最近拜訪', icon: LIST.icCalendar },
        ]}
        style={{ marginBottom: SP.lg }}
      />

      {list.length === 0 ? (
        <EmptyState text="找不到符合的客戶,可改搜尋條件" />
      ) : (
        list.map(({ c, last }) => {
          const type = customerVisitType(s, c.id);
          const hasAvoid = avoidItems(s, c.id).length > 0;
          return (
            <CustomerCard
              key={c.id}
              name={c.name}
              sub={last ? `最近拜訪 ${fmtDate(last.visitAt)}` : '尚未拜訪'}
              onPress={() => router.push(`/customer/${c.id}`)}
              right={
                <View style={{ alignItems: 'flex-end', gap: 6, marginLeft: SP.sm }}>
                  <GlowChip tone={type === '初次' ? 'teal' : 'orange'} label={type} icon={type === '初次' ? LIST.icUser : LIST.icPeople} />
                  {hasAvoid ? <GlowChip tone="red" label="避免事項" dot /> : null}
                </View>
              }
            />
          );
        })
      )}

      <UpdateLine text={online ? `資料更新時間:${fmtDateTime(s.lastSyncAt)}` : `目前離線,顯示手機中的資料(${fmtDateTime(s.lastSyncAt)})`} />

      <Sheet
        visible={menu}
        onClose={() => setMenu(false)}
        title="新增客戶"
        footer={
          <>
            <Button
              title="拍名片建立(建議)"
              icon="photo"
              onPress={() => {
                setMenu(false);
                setCard(true);
              }}
            />
            <Button
              title="手動輸入公司名稱"
              variant="secondary"
              onPress={() => {
                setMenu(false);
                setAdding(true);
              }}
            />
          </>
        }
      >
        <Txt size={T.small} color={C.text2}>
          拍名片會自動帶入公司與聯絡人資料;也可以只輸入公司名稱,之後再補。
        </Txt>
      </Sheet>
      <BusinessCardFlow visible={card} onClose={() => setCard(false)} onDone={(c) => router.push(`/customer/${c.id}`)} />

      <QuickAddCustomer
        visible={adding}
        onClose={() => setAdding(false)}
        onAdded={(c) => {
          setAdding(false);
          router.push(`/customer/${c.id}`);
        }}
      />
    </Screen>
  );
}
