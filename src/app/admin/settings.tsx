import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { AdminTable, PageTitle, Panel, useWide } from '../../components/admin';
import { Button, Checkbox, Chip, Field, Row, Toggle, Txt } from '../../components/ui';
import { alertDialog, confirmDialog } from '../../components/Dialog';
import { C, SP, T } from '../../theme';
import { resetDemoData, showToast, useAppState } from '../../store/store';
import { userById } from '../../store/selectors';
import { updateSettings } from '../../store/actions';
import { loadDemoScenario, loadDemoTestSales } from '../../store/demoScenario';
import { ai } from '../../services/ai';
import { isActive as syncActive } from '../../services/sync';
import { IntegrationPanel } from '../../components/IntegrationPanel';
import { CustomerOptionsPanel } from '../../components/OptionsPanel';
import { AiServerForm } from '../../components/AiServerForm';
import { fmtDateTime } from '../../lib/util';
import type { AuditType } from '../../types';

const AUDIT_LABEL: Record<AuditType, string> = {
  consent: '錄音同意',
  confirm: '確認入庫',
  export: '匯出',
  login: '登入',
  briefing_view: '查看簡報',
  import: '匯入',
  correct: '更正',
  delete: '刪除',
};

// 系統設定:錄音同意文字版本、客戶選項、專有名詞詞庫、AI 服務、試用帳號上限、示範資料;稽核紀錄
export default function AdminSettings() {
  const s = useAppState();
  const wide = useWide();
  const st = s.settings;
  const [cap, setCap] = useState(String(st.trialAccountCap));
  const [consent, setConsent] = useState(st.consentText);
  const [term, setTerm] = useState('');
  const [filter, setFilter] = useState<AuditType | 'core'>('core');

  const audit = s.audit.filter((a) => (filter === 'core' ? a.type === 'consent' || a.type === 'confirm' || a.type === 'export' || a.type === 'correct' || a.type === 'delete' : a.type === filter)).slice(0, 100);

  const saveConsent = () => {
    if (consent.trim() === st.consentText) return;
    const n = Number(st.consentVersion.replace(/\D/g, '')) || 1;
    updateSettings({ consentText: consent.trim(), consentVersion: `v${n + 1}` });
    showToast(`錄音同意聲明已更新為 v${n + 1}`, 'success');
  };

  const col = (children: React.ReactNode) => <View style={wide ? { flex: 1 } : undefined}>{children}</View>;

  return (
    <View>
      <PageTitle title="系統設定" />
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: SP.lg }}>
        {col(
          <>
            <Panel title="錄音同意聲明" right={<Chip label={`目前版本 ${st.consentVersion}`} tone="gray" />}>
              <Field value={consent} onChangeText={setConsent} multiline />
              <Button title="儲存並更新版本" small variant="secondary" disabled={!consent.trim() || consent.trim() === st.consentText} onPress={saveConsent} />
            </Panel>
            <CustomerOptionsPanel />
            <Panel title="專有名詞詞庫">
              <Row style={{ flexWrap: 'wrap', marginBottom: SP.md }}>
                {st.glossary.map((g) => (
                  <Chip key={g} label={`${g} ✕`} tone="teal" onPress={() => updateSettings({ glossary: st.glossary.filter((x) => x !== g) })} />
                ))}
              </Row>
              <Row gap={SP.sm}>
                <View style={{ flex: 1 }}>
                  <Field value={term} onChangeText={setTerm} placeholder="新增名詞" style={{ marginBottom: 0 }} />
                </View>
                <Button
                  title="加入"
                  small
                  full={false}
                  disabled={!term.trim() || st.glossary.includes(term.trim())}
                  onPress={() => {
                    updateSettings({ glossary: [...st.glossary, term.trim()] });
                    setTerm('');
                  }}
                />
              </Row>
            </Panel>
          </>,
        )}
        {col(
          <>
            <Panel title="AI 服務與帳號">
              <Txt size={T.small} color={C.text2} style={{ marginBottom: SP.md }}>
                目前使用:{ai.name}
              </Txt>
              <AiServerForm />
              <View style={{ height: SP.lg }} />
              <Checkbox checked={st.aiTermsConfirmed} onPress={() => updateSettings({ aiTermsConfirmed: !st.aiTermsConfirmed })} label="已確認 AI 服務的資料使用條款允許處理客戶拜訪內容" />
              <Field label="試用帳號上限" value={cap} onChangeText={setCap} keyboardType="number-pad" style={{ marginTop: SP.md }} />
              <Button
                title="儲存上限"
                small
                variant="secondary"
                disabled={!Number(cap) || Number(cap) === st.trialAccountCap}
                onPress={() => {
                  updateSettings({ trialAccountCap: Math.max(1, Math.round(Number(cap))) });
                  showToast('已更新帳號上限', 'success');
                }}
              />
            </Panel>
            <Panel title="示範與測試">
              <Row style={{ justifyContent: 'space-between', marginBottom: SP.md }}>
                <Txt style={{ flex: 1 }}>示範模式</Txt>
                <Toggle value={st.demoMode} onChange={(v) => updateSettings({ demoMode: v })} />
              </Row>
              <View style={{ marginBottom: SP.md }}>
                <Button
                  title="載入專題 Demo 資料"
                  small
                  full={false}
                  onPress={async () => {
                    const ok = await confirmDialog({
                      title: '載入專題 Demo 資料?',
                      message: '加入 8 家示範客戶、近兩週的拜訪紀錄與這週行程;原有資料會保留。',
                      ok: '載入',
                    });
                    if (!ok) return;
                    try {
                      const r = loadDemoScenario();
                      showToast(`已載入:客戶 ${r.customers} 家、拜訪 ${r.visits} 筆、行程 ${r.schedules} 筆`, 'success');
                    } catch (e) {
                      alertDialog('無法載入', e instanceof Error ? e.message : String(e));
                    }
                  }}
                />
              </View>
              <View style={{ marginBottom: SP.md }}>
                <Button
                  title="建立測試業務(含行程)"
                  small
                  full={false}
                  variant="secondary"
                  onPress={async () => {
                    const ok = await confirmDialog({
                      title: '建立測試業務?',
                      message:
                        '新增業務帳號 test(密碼 1234,張志豪)、4 家示範客戶、3 筆已入庫拜訪與接下來兩週的行程(第 3 個工作天整天留空,方便示範找空檔)。再按一次會把日期更新到今天。' +
                        (syncActive()
                          ? '\n資料會同步到中央資料伺服器,重新登入、換裝置都還在。'
                          : '\n⚠ 這台還沒連上中央資料伺服器:資料只存在這台,而且之後用伺服器帳號登入時會被伺服器上的資料取代。建議先到「AI 伺服器」設定好、登出再登入後再建立。'),
                      ok: '建立',
                    });
                    if (!ok) return;
                    const r = loadDemoTestSales();
                    showToast(`已建立:${r.name}(帳號 ${r.account} / 密碼 ${r.password}),行程 ${r.schedules} 筆`, 'success');
                  }}
                />
              </View>
              <Button
                title="重設為示範資料"
                variant="danger"
                small
                onPress={async () => {
                  if (await confirmDialog({ title: '重設所有資料?', message: '這台裝置上的客戶、拜訪紀錄、題庫與帳號都會回到示範狀態,無法復原。', ok: '重設', danger: true })) {
                    await resetDemoData();
                    router.replace('/login');
                  }
                }}
              />
            </Panel>
          </>,
        )}
      </View>

      <IntegrationPanel />

      <Panel title="稽核紀錄">
        <Row style={{ flexWrap: 'wrap', marginBottom: SP.md }}>
          <Chip label="錄音同意+確認入庫+匯出+更正+刪除" tone={filter === 'core' ? 'orange' : 'gray'} onPress={() => setFilter('core')} style={{ height: 30, paddingHorizontal: 12 }} />
          {(Object.keys(AUDIT_LABEL) as AuditType[]).map((k) => (
            <Chip key={k} label={AUDIT_LABEL[k]} tone={filter === k ? 'orange' : 'gray'} onPress={() => setFilter(k)} style={{ height: 30, paddingHorizontal: 12 }} />
          ))}
        </Row>
        <AdminTable
          rows={audit}
          keyOf={(r) => r.id}
          empty="尚無紀錄"
          cols={[
            { key: 't', title: '時間', width: 150, render: (r) => fmtDateTime(r.at) },
            { key: 'u', title: '人員', width: 90, render: (r) => userById(s, r.userId)?.name || '系統' },
            { key: 'k', title: '類型', width: 100, render: (r) => <Chip label={AUDIT_LABEL[r.type]} tone={r.type === 'consent' ? 'teal' : r.type === 'confirm' ? 'orange' : 'gray'} /> },
            { key: 'd', title: '內容', render: (r) => r.detail },
          ]}
        />
      </Panel>
    </View>
  );
}
