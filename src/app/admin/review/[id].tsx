import React, { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { PageTitle, Panel, useWide } from '../../../components/admin';
import { Button, Chip, Field, KeyValue, Notice, Row, Txt } from '../../../components/ui';
import { CoverageList } from '../../../components/Report';
import { CorrectionNote } from '../../../components/CorrectionNote';
import { CategoryList, PrefsList, ProfileUpdatesCard, VisitKindCard } from '../../../components/VisitInsights';
import { visitFiles, VisitFiles } from '../../../components/Attachments';
import { C, SP, T } from '../../../theme';
import { showToast, useAppState } from '../../../store/store';
import { currentUser, customerById, setById, userById, visitById } from '../../../store/selectors';
import { audit, deleteVisit, reviewVisit } from '../../../store/actions';
import { confirmDialog } from '../../../components/Dialog';
import { buildVisitReport, reportToText } from '../../../services/report';
import { copyText, saveTextFile, VISIT_STATUS_LABEL } from '../../../services/export';
import { fmtDateTime } from '../../../lib/util';

const NUM = ['一', '二', '三', '四', '五', '六'];

// B5 主管審閱:看拜訪報告(問題蒐集狀況、七大資訊分類)→ 寫審閱意見 → 匯出 → 設計下次訪談
export default function AdminReview() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useAppState();
  const wide = useWide();
  const v = visitById(s, id);
  const me = currentUser(s);
  const [comment, setComment] = useState(v?.review?.comment || '');
  if (!v) return <Notice tone="gray" text="找不到這筆拜訪紀錄。" />;
  const c = customerById(s, v.customerId);
  const r = buildVisitReport(s, v);
  const nextSet = setById(s, v.review?.nextSetId);
  const fname = `拜訪報告_${c?.name || v.code}_${v.code}`;
  const sups = (v.raw.supplements || []).filter((x) => x.text);
  const hasFiles = sups.length > 0 || visitFiles(v).length > 0;
  const custLine = [r.customer.taxId ? `統編 ${r.customer.taxId}` : '', r.customer.category, r.customer.industries.join('、')].filter(Boolean).join('|');
  // 沒有內容的區塊不顯示,標題編號跟著順延
  let n = 0;
  const no = (t: string) => `${NUM[n++]}、${t}`;

  const left = (
    <View style={wide ? { flex: 1.2 } : undefined}>
      <Panel title={no('問題蒐集狀況')}>
        <CoverageList r={r} v={v} />
      </Panel>
      <Panel title={no('拜訪摘要|七大資訊分類')}>
        {v.ai ? (
          <>
            <VisitKindCard v={v} editable={false} />
            <CategoryList v={v} editable={false} />
          </>
        ) : (
          <Txt color={C.text3}>尚未整理完成。</Txt>
        )}
      </Panel>
    </View>
  );

  const right = (
    <View style={wide ? { flex: 1 } : undefined}>
      {v.ai ? (
        <Panel title={no('偏好與避免事項')}>
          <PrefsList v={v} />
        </Panel>
      ) : null}
      {v.ai?.profileUpdates?.length ? (
        <Panel title={no('客戶資料更新')}>
          <ProfileUpdatesCard v={v} editable={false} />
        </Panel>
      ) : null}
      {hasFiles ? (
        <Panel title={no('附件與檔案')}>
          {sups.map((x) => (
            <Txt key={x.id} size={T.small} color={C.text2} style={{ marginBottom: 4 }}>
              ・{x.kind === 'text' ? '補充文字' : '補充口述'}:{x.text}
            </Txt>
          ))}
          <VisitFiles v={v} />
        </Panel>
      ) : null}
      <Panel title={no('主管審閱')}>
        {v.status !== 'confirmed' ? <Notice tone="yellow" text="業務尚未確認入庫,內容可能還會修改。" /> : null}
        <Field label="審閱意見(業務端會看到)" multiline value={comment} onChangeText={setComment} placeholder="例:預算與決策流程要再釐清;下次請帶 GT 系列實績案例" />
        <Button
          title={v.review?.comment ? '更新審閱意見' : '完成審閱'}
          small
          disabled={!comment.trim()}
          onPress={() => {
            reviewVisit(v.id, comment.trim());
            showToast('已儲存審閱意見', 'success');
          }}
        />
        {v.review?.at ? (
          <Txt size={T.tiny + 1} color={C.text3} style={{ marginTop: SP.xs }}>
            上次審閱:{userById(s, v.review.by)?.name}・{fmtDateTime(v.review.at)}
          </Txt>
        ) : null}
        <View style={{ height: SP.lg }} />
        <Txt weight="700">下一次訪談</Txt>
        {nextSet ? (
          <>
            <Txt size={T.small} color={C.text2} style={{ marginTop: 4 }}>
              已設計題組「{nextSet.name}」,共 {nextSet.items.length} 題
            </Txt>
            <Button title="查看/調整題組" small variant="secondary" style={{ marginTop: SP.sm }} onPress={() => router.push('/admin/questions')} />
          </>
        ) : (
          <Button title="設計第二次訪談問題" small icon="bank" style={{ marginTop: SP.sm }} disabled={!v.customerId || !v.ai} onPress={() => router.push(`/admin/followup/${v.id}`)} />
        )}
      </Panel>
    </View>
  );

  return (
    <View>
      <PageTitle
        title="拜訪報告與審閱"
        backTo="/admin/visits"
        right={
          <Row style={{ flexWrap: 'wrap' }}>
            <Button
              title="複製文字"
              small
              full={false}
              variant="secondary"
              onPress={async () => {
                await copyText(reportToText(r));
                showToast('已複製報告', 'success');
              }}
            />
            <Button
              title="匯出 .txt"
              small
              full={false}
              variant="secondary"
              icon="download"
              onPress={async () => {
                await saveTextFile(`${fname}.txt`, reportToText(r), 'text/plain');
                audit('export', `匯出報告 ${v.code}(txt)`, { visitId: v.id });
              }}
            />
            {/* 只有管理者(最高權限)可以刪除;刪除會同步到所有裝置,並寫入稽核紀錄 */}
            {me?.role === 'admin' ? (
              <Button
                title="刪除拜訪紀錄"
                small
                full={false}
                variant="danger"
                icon="trash"
                onPress={async () => {
                  const nTodo = s.todos.filter((t) => t.visitId === v.id).length;
                  const nPref = s.preferences.filter((p) => p.sourceVisitId === v.id).length;
                  const ok = await confirmDialog({
                    title: '刪除這筆拜訪紀錄?',
                    message: `${c?.name || '未指定客戶'}・${v.code}\n\n會一起刪除:逐字稿、錄音與附件連結、AI 整理結果${nTodo ? `、這次拜訪的待辦 ${nTodo} 筆` : ''}${nPref ? `、寫入客戶檔案的偏好與避免事項 ${nPref} 筆` : ''}。\n已寫入客戶檔案的公司資料(產業、設備等)會保留。\n\n刪除後所有裝置都會同步刪除,無法復原。`,
                    ok: '刪除',
                    cancel: '取消',
                    danger: true,
                  });
                  if (!ok) return;
                  deleteVisit(v.id, { withDerived: true });
                  showToast('已刪除拜訪紀錄', 'success');
                  router.replace('/admin/visits');
                }}
              />
            ) : null}
          </Row>
        }
      />
      <Panel>
        <Row style={{ justifyContent: 'space-between' }}>
          <Txt size={T.h3} weight="700">
            {c?.name || '未指定客戶'}
          </Txt>
          {c ? <Button title="客戶資料" small full={false} variant="ghost" onPress={() => router.push('/admin/customers')} /> : null}
        </Row>
        {custLine ? (
          <Txt size={T.small} color={C.text2}>
            {custLine}
          </Txt>
        ) : null}
        <Row style={{ flexWrap: 'wrap', marginVertical: SP.sm }}>
          <Chip label={v.visitType} tone="orange" />
          <Chip label={VISIT_STATUS_LABEL[v.status]} tone={v.status === 'confirmed' ? 'teal' : 'yellow'} />
          {r.questionSet ? <Chip label={`${r.questionSet.scope === 'customer' ? '專屬' : '模板'}:${r.questionSet.name}`} tone="gray" icon="bank" /> : null}
        </Row>
        <KeyValue k="拜訪編號" v={v.code} />
      </Panel>
      <Panel title="拜訪互動">
        <KeyValue k="拜訪日期" v={fmtDateTime(r.interaction.date)} />
        <KeyValue k="拜訪人員" v={r.interaction.staff} />
        {r.interaction.purpose ? <KeyValue k="目的" v={r.interaction.purpose} /> : null}
        {r.interaction.needs ? <KeyValue k="需求" v={r.interaction.needs} /> : null}
        {r.interaction.followUps.length ? (
          <>
            <Txt size={T.small} color={C.text2} style={{ marginTop: SP.xs }}>
              追蹤事項
            </Txt>
            {r.interaction.followUps.map((x, i) => (
              <View key={i}>
                <Txt style={{ marginTop: 2 }}>・{x}</Txt>
                <CorrectionNote v={v} text={r.outOfScope.todos[i]?.content} />
              </View>
            ))}
          </>
        ) : null}
        {r.customer.contacts.length ? (
          <Txt size={T.small} color={C.text2} style={{ marginTop: SP.sm }}>
            聯絡人:{r.customer.contacts.map((x) => `${x.name}${x.decisionRole ? `(${x.decisionRole})` : ''}`).join('、')}
          </Txt>
        ) : null}
      </Panel>
      {wide ? (
        <Row style={{ alignItems: 'flex-start' }} gap={SP.lg}>
          {left}
          {right}
        </Row>
      ) : (
        <>
          {left}
          {right}
        </>
      )}
    </View>
  );
}
