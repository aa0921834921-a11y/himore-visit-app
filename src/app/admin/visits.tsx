import React, { useMemo, useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { AdminTable, CardStats, PageTitle, Pager, Panel } from '../../components/admin';
import { Button, Checkbox, Chip, Field, Notice, Row, Segmented, Txt } from '../../components/ui';
import { CustomerPicker } from '../../components/Pickers';
import { C, SP, T } from '../../theme';
import { showToast, useAppState } from '../../store/store';
import { customerById, salesUsers, userById, visitKindOf } from '../../store/selectors';
import { audit } from '../../store/actions';
import { buildVisitsCsv, saveCsv, VISIT_STATUS_LABEL } from '../../services/export';
import { addDays, fmtShortDate, ymd } from '../../lib/util';
import type { Visit } from '../../types';
import { exportZipUrl, useSyncStatus } from '../../services/sync';

const PAGE = 12;

/** 日期快速選擇(起日、迄日) */
const RANGES: { label: string; range: () => [string, string] }[] = [
  {
    label: '本週',
    range: () => {
      const t = new Date();
      const dow = (t.getDay() + 6) % 7;
      return [ymd(addDays(t, -dow)), ymd(addDays(t, 6 - dow))];
    },
  },
  { label: '近兩週', range: () => [ymd(addDays(new Date(), -13)), ymd()] },
  {
    label: '本月',
    range: () => {
      const t = new Date();
      return [ymd(new Date(t.getFullYear(), t.getMonth(), 1)), ymd(new Date(t.getFullYear(), t.getMonth() + 1, 0))];
    },
  },
  { label: '近 30 天', range: () => [ymd(addDays(new Date(), -29)), ymd()] },
];

// B4 拜訪紀錄與匯出(T-B4-04~T-B4-17):篩選業務、客戶、日期、狀態;下載 CSV;ERP 自動拋送待決定
export default function AdminVisits() {
  const s = useAppState();
  const now = new Date();
  const [sales, setSales] = useState<string>('all');
  const [customerId, setCustomerId] = useState<string | undefined>();
  const [from, setFrom] = useState(ymd(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [to, setTo] = useState(ymd(new Date(now.getFullYear(), now.getMonth() + 1, 0)));
  const [status, setStatus] = useState<'all' | 'processing' | 'pending_confirm' | 'confirmed'>('all');
  const [restricted, setRestricted] = useState(false);
  const [kind, setKind] = useState<'all' | 'effective' | 'general'>('all');
  const [pick, setPick] = useState(false);
  const [page, setPage] = useState(1);

  const list = useMemo(
    () =>
      s.visits
        .filter((v) => v.status !== 'draft')
        .filter((v) => sales === 'all' || v.salesId === sales)
        .filter((v) => !customerId || v.customerId === customerId)
        .filter((v) => {
          const d = ymd(new Date(v.visitAt));
          return (!from || d >= from) && (!to || d <= to);
        })
        .filter((v) => kind === 'all' || (v.ai && visitKindOf(v) === kind))
        .filter((v) => status === 'all' || (status === 'processing' ? v.status === 'processing' || v.status === 'failed' : v.status === status))
        .sort((a, b) => b.visitAt.localeCompare(a.visitAt)),
    [s.visits, sales, customerId, from, to, status, kind],
  );
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const month = ymd().slice(0, 7);
  const monthCount = s.visits.filter((v) => v.status !== 'draft' && ymd(new Date(v.visitAt)).startsWith(month)).length;

  const sync = useSyncStatus();
  const [withAudio, setWithAudio] = useState(true);
  // 從中央資料伺服器打包原始檔(錄音、照片、文件)+每筆拜訪的報告摘要,依目前篩選的業務、客戶、日期
  const downloadZip = async () => {
    const url = exportZipUrl({ owner: sales === 'all' ? '' : sales, customer: customerId, from, to, audio: withAudio });
    audit('export', `下載原始檔 ZIP(${sales === 'all' ? '全部業務' : userById(s, sales)?.name})`);
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.open(url, '_blank');
    else await Linking.openURL(url);
  };

  const download = async () => {
    const csv = buildVisitsCsv(s, list, restricted);
    await saveCsv(`拜訪紀錄_${from}_${to}.csv`, csv);
    audit('export', `下載 CSV ${list.length} 筆${restricted ? '(含限定)' : ''}`);
    showToast(`已匯出 ${list.length} 筆`, 'success');
  };

  return (
    <View>
      <PageTitle
        title="拜訪紀錄與匯出"
        right={
          <Row gap={SP.sm}>
            {sync.active ? <Button title="下載原始檔 ZIP" small full={false} variant="secondary" icon="download" disabled={!list.length} onPress={downloadZip} /> : null}
            <Button title="下載 CSV" small full={false} icon="download" disabled={!list.length} onPress={download} />
          </Row>
        }
      />
      {sync.active ? (
        <Panel>
          <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }} gap={SP.sm}>
            <View style={{ flex: 1, minWidth: 240 }}>
              <Txt weight="800">中央資料伺服器</Txt>
              <Txt size={T.small} color={C.text2}>
                所有業務的拜訪紀錄都已同步到這裡。「下載原始檔 ZIP」會依下方篩選的業務、客戶、日期打包:每筆拜訪一個資料夾,含報告摘要、拜訪資料與原始錄音/照片/檔案(錄音保留 30 天)。
              </Txt>
            </View>
            <Checkbox checked={withAudio} onPress={() => setWithAudio((x) => !x)} label="包含錄音檔" />
          </Row>
        </Panel>
      ) : null}
      <Panel>
        <Txt size={T.small} color={C.text2} weight="600" style={{ marginBottom: 6 }}>
          業務
        </Txt>
        <Row style={{ flexWrap: 'wrap', marginBottom: SP.md }}>
          <Chip label="全部業務" tone={sales === 'all' ? 'orange' : 'gray'} onPress={() => setSales('all')} style={{ height: 30, paddingHorizontal: 12 }} />
          {salesUsers(s).map((u) => (
            <Chip key={u.id} label={u.name} tone={sales === u.id ? 'orange' : 'gray'} onPress={() => setSales(u.id)} style={{ height: 30, paddingHorizontal: 12 }} />
          ))}
        </Row>
        <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }} gap={SP.md}>
          <View style={{ minWidth: 200 }}>
            <Txt size={T.small} color={C.text2} weight="600" style={{ marginBottom: 6 }}>
              客戶
            </Txt>
            <Pressable
              onPress={() => setPick(true)}
              style={{ height: 46, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(145,167,173,0.75)', justifyContent: 'center', paddingHorizontal: 16, marginBottom: SP.md, backgroundColor: 'rgba(5,20,27,0.92)' }}
            >
              <Txt>{customerById(s, customerId)?.name || '全部客戶'}</Txt>
            </Pressable>
          </View>
          {customerId ? <Button title="清除" small full={false} variant="ghost" onPress={() => setCustomerId(undefined)} style={{ marginBottom: SP.md }} /> : null}
          <Field label="起日" value={from} onChangeText={setFrom} style={{ minWidth: 150 }} />
          <Field label="迄日" value={to} onChangeText={setTo} style={{ minWidth: 150 }} />
        </Row>
        <Row style={{ flexWrap: 'wrap', marginTop: -SP.xs, marginBottom: SP.md }}>
          {RANGES.map((r) => {
            const [a, b] = r.range();
            return (
              <Chip
                key={r.label}
                label={r.label}
                tone={from === a && to === b ? 'orange' : 'gray'}
                onPress={() => {
                  setFrom(a);
                  setTo(b);
                  setPage(1);
                }}
                style={{ height: 30, paddingHorizontal: 12 }}
              />
            );
          })}
        </Row>
        <Segmented
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          options={[
            { value: 'all', label: '全部' },
            { value: 'processing', label: '處理中' },
            { value: 'pending_confirm', label: '待確認' },
            { value: 'confirmed', label: '已入庫' },
          ]}
          style={{ maxWidth: 480 }}
        />
        <Segmented
          value={kind}
          onChange={(v) => {
            setKind(v);
            setPage(1);
          }}
          options={[
            { value: 'all', label: '全部拜訪' },
            { value: 'effective', label: '有效拜訪' },
            { value: 'general', label: '一般拜訪' },
          ]}
          style={{ maxWidth: 360, marginTop: SP.sm }}
        />
      </Panel>

      <AdminTable
        rows={list.slice((page - 1) * PAGE, page * PAGE)}
        keyOf={(r) => r.id}
        onRowPress={(r) => router.push(`/admin/review/${r.id}`)}
        accent={(r: Visit) => (r.status === 'confirmed' ? (r.review?.comment || r.review?.nextSetId ? C.teal : '#FF8A2A') : r.status === 'failed' ? '#FF5A55' : C.yellow)}
        card={(r: Visit) => {
          const answers = r.ai?.answers || [];
          const miss = answers.filter((x) => x.status !== 'answered').length;
          const got = answers.filter((x) => x.status === 'answered').length;
          const eff = r.ai ? visitKindOf(r) === 'effective' : null;
          const review =
            r.status !== 'confirmed' ? null : r.review?.nextSetId ? { t: '已排下次題組', tone: 'teal' as const } : r.review?.comment ? { t: '已審閱', tone: 'teal' as const } : { t: '待審閱', tone: 'orange' as const };
          return (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: SP.sm }}>
                <Txt weight="800" size={T.h3} style={{ flex: 1 }} numberOfLines={2}>
                  {customerById(s, r.customerId)?.name || '未指定客戶'}
                </Txt>
                <Chip label={VISIT_STATUS_LABEL[r.status]} tone={r.status === 'confirmed' ? 'teal' : r.status === 'failed' ? 'red' : 'yellow'} />
              </View>
              <Txt size={T.small} color={C.text3} style={{ marginTop: 2 }} numberOfLines={1}>
                {[fmtShortDate(r.visitAt), userById(s, r.salesId)?.name, r.code].filter(Boolean).join(' ・ ')}
              </Txt>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: SP.sm }}>
                {eff !== null ? <Chip label={eff ? '有效拜訪' : '一般拜訪'} tone={eff ? 'teal' : 'yellow'} /> : null}
                {review ? <Chip label={review.t} tone={review.tone} /> : null}
              </View>
              {r.ai && answers.length ? (
                <CardStats
                  items={[
                    { label: '題目已取得', icon: 'check', value: `${got}/${answers.length}`, color: C.teal },
                    { label: '待補問', icon: 'warn', value: miss ? String(miss) : '齊全', unit: miss ? '題' : undefined, color: miss ? '#FF6B66' : C.teal },
                    { label: '待辦', icon: 'flag', value: String(r.ai.todos?.length || 0), unit: '項' },
                  ]}
                />
              ) : null}
            </>
          );
        }}
        cols={[
          { key: 'code', title: '拜訪編號', width: 130, render: (r) => r.code },
          { key: 'c', title: '客戶', primary: true, render: (r) => customerById(s, r.customerId)?.name || '未指定' },
          { key: 'u', title: '業務', width: 90, render: (r) => userById(s, r.salesId)?.name || '—' },
          { key: 'd', title: '日期', width: 80, render: (r) => fmtShortDate(r.visitAt) },
          { key: 'k', title: '類別', width: 70, render: (r) => (r.ai ? <Chip label={visitKindOf(r) === 'effective' ? '有效' : '一般'} tone={visitKindOf(r) === 'effective' ? 'teal' : 'yellow'} /> : '—') },
          { key: 's', title: '狀態', width: 110, badge: true, render: (r) => <Chip label={VISIT_STATUS_LABEL[r.status]} tone={r.status === 'confirmed' ? 'teal' : r.status === 'failed' ? 'red' : 'yellow'} /> },
          {
            key: 'm',
            title: '未蒐集',
            width: 80,
            render: (r) => {
              const n = (r.ai?.answers || []).filter((x) => x.status === 'uncovered').length;
              return r.ai ? (
                <Txt size={T.small} weight="700" color={n ? '#FF6B66' : C.teal}>
                  {n ? `${n} 題` : '齊全'}
                </Txt>
              ) : (
                '—'
              );
            },
          },
          {
            key: 'r',
            title: '主管審閱',
            width: 110,
            render: (r) =>
              r.status !== 'confirmed' ? '—' : r.review?.nextSetId ? <Chip label="已排下次題組" tone="teal" /> : r.review?.comment ? <Chip label="已審閱" tone="teal" /> : <Chip label="待審閱" tone="orange" />,
          },
        ]}
      />
      <Txt size={T.small} color={C.text2} style={{ marginTop: SP.sm }}>
        篩選結果 {list.length} 筆・本月拜訪紀錄共 {monthCount} 筆
      </Txt>
      <Pager page={page} pages={pages} onChange={setPage} />

      <Panel style={{ marginTop: SP.lg }} title="CSV 匯出說明">
        <Txt size={T.small} color={C.text2} style={{ marginBottom: SP.sm }}>
          CSV 欄位:客戶(編號、名稱、統編、狀態、所屬產業)+拜訪互動(日期、人員、類型、有效/一般拜訪、目的、需求、追蹤事項)+題目與回覆+七大資訊分類各一欄+客戶資料更新、偏好與避免事項、補充內容、附件、確認時間。檔案為
          UTF-8,可直接用 Excel 開啟。
        </Txt>
        <Checkbox checked={restricted} onPress={() => setRestricted(!restricted)} label="包含「限定」敏感度的偏好與避免事項" sub="標為「限定」敏感度的偏好與避免事項,預設不匯出" />
        <Notice tone="gray" icon="sync" text="對外串接(Webhook / API):請到「系統設定 → 對外串接」設定;目前為預留,只排入佇列不實際送出。" />
      </Panel>

      <CustomerPicker
        visible={pick}
        selectedId={customerId}
        onClose={() => setPick(false)}
        onPick={(c) => {
          setCustomerId(c.id);
          setPick(false);
        }}
      />
    </View>
  );
}
