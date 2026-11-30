import React from 'react';
import { router } from 'expo-router';
import { Header, Screen } from '../../components/Screen';
import { EmptyState } from '../../components/ui';
import { CustomerCard, GlowChip, PageHead } from '../../components/ListUI';
import { LIST } from '../../assets';
import { useAppState } from '../../store/store';
import { currentUser, customerById, pendingConfirmVisits, processingVisits, requiredProgress } from '../../store/selectors';
import { fmtDateTime } from '../../lib/util';

// 待確認清單(底部導覽的分頁,也可由首頁進入):未確認的內容不會出現在客戶檔案與拜訪前簡報
// 卡片:有客戶顯示公司第一個字,未指定客戶顯示「文件+時鐘」圖示
export default function Pending() {
  const s = useAppState();
  const me = currentUser(s);
  if (!me) return null;
  const pending = pendingConfirmVisits(s, me.id);
  const proc = processingVisits(s, me.id);
  return (
    <Screen header={<Header title="待確認" back={false} />}>
      <PageHead title={`待確認(${pending.length})`} small />
      {pending.length === 0 ? <EmptyState text="目前沒有待確認的紀錄" /> : null}
      {pending.map((v) => {
        const p = requiredProgress(v);
        const c = customerById(s, v.customerId);
        return (
          <CustomerCard
            key={v.id}
            name={c?.name || '未指定客戶'}
            icon={c ? undefined : LIST.docClock}
            sub={`${fmtDateTime(v.visitAt)}・${v.code}`}
            subIcon={false}
            chevron
            onPress={() => router.push(`/visit/${v.id}/confirm`)}
            badge={p.total ? <GlowChip tone={p.unhandled.length ? 'red' : 'teal'} label={`必答 ${p.handled}/${p.total}`} /> : undefined}
          />
        );
      })}
      {proc.length ? (
        <>
          <PageHead title={`處理中(${proc.length})`} small />
          {proc.map((v) => {
            const c = customerById(s, v.customerId);
            const failed = v.status === 'failed';
            return (
              <CustomerCard
                key={v.id}
                name={c?.name || '未指定客戶'}
                icon={c ? undefined : LIST.docClock}
                sub={fmtDateTime(v.visitAt)}
                subIcon={false}
                chevron
                onPress={() => router.push(`/visit/${v.id}/processing`)}
                badge={<GlowChip tone={failed ? 'red' : 'teal'} label={failed ? '處理失敗' : '處理中'} />}
              />
            );
          })}
        </>
      ) : null}
    </Screen>
  );
}
