import React, { useMemo, useState } from 'react';
import { Image, View } from 'react-native';
import { Loader } from './Loader';
import * as ImagePicker from 'expo-image-picker';
import { Button, Card, Checkbox, KeyValue, ListRow, Notice, Row, Txt } from './ui';
import { Sheet } from './Sheet';
import { alertDialog } from './Dialog';
import { CompanyForm } from './CompanyForm';
import { C, R, SP, T } from '../theme';
import { showToast } from '../store/store';
import { addContact } from '../store/actions';
import { addressOf } from '../store/options';
import { readBusinessCard, type CardPrefill } from '../services/card';
import type { Customer } from '../types';
import { remoteCompanyLookup, serverConfig, type CompanyLookupResult } from '../services/ai/remote';

type LookupRow = { key: string; label: string; value: string; source: '商工登記' | '官網' | 'AI 建議'; on: boolean; note?: string; apply: (c: Partial<Customer> & { name: string }) => Partial<Customer> & { name: string } };

/** 把查到的資料整理成可勾選的欄位;名片上已經有的欄位預設不勾(以名片為準),名片沒有的預設勾選 */
function lookupRows(r: CompanyLookupResult, card: Partial<Customer>): LookupRow[] {
  const rows: LookupRow[] = [];
  const g = r.registry;
  if (g) {
    if (g.name && g.name !== card.name) rows.push({ key: 'name', label: '公司登記名稱', value: g.name, source: '商工登記', on: false, note: `名片:${card.name || '—'}`, apply: (c) => ({ ...c, name: g.name }) });
    if (g.tax_id) rows.push({ key: 'taxId', label: '統一編號', value: g.tax_id, source: '商工登記', on: !card.taxId || card.taxId === g.tax_id, note: card.taxId && card.taxId !== g.tax_id ? `名片:${card.taxId}` : undefined, apply: (c) => ({ ...c, taxId: g.tax_id }) });
    if (g.responsible) rows.push({ key: 'principal', label: '負責人', value: g.responsible, source: '商工登記', on: !card.principal, apply: (c) => ({ ...c, principal: g.responsible }) });
    if (g.address) {
      const hasCardAddr = !!(card.addr?.city || card.addr?.street);
      rows.push({ key: 'addr', label: '登記地址', value: g.address, source: '商工登記', on: !hasCardAddr, note: hasCardAddr ? '名片已有地址(可能是工廠地址),預設以名片為準' : undefined, apply: (c) => ({ ...c, addr: g.addr ? { city: g.addr.city || undefined, district: g.addr.district || undefined, street: g.addr.street || undefined } : c.addr }) });
    }
  }
  if (r.website && r.website_ok && !card.website) rows.push({ key: 'website', label: '網址', value: r.website, source: '官網', on: true, apply: (c) => ({ ...c, website: r.website }) });
  const sg = r.suggest || {};
  if (sg.customer_types?.length) rows.push({ key: 'types', label: '客戶類型', value: sg.customer_types.join('、'), source: 'AI 建議', on: true, apply: (c) => ({ ...c, customerTypes: sg.customer_types }) });
  if (sg.industries?.length) rows.push({ key: 'industries', label: '所屬產業', value: sg.industries.join('、'), source: 'AI 建議', on: true, apply: (c) => ({ ...c, industries: sg.industries }) });
  if (sg.products?.length) rows.push({ key: 'products', label: '射出產品', value: sg.products.join('、'), source: 'AI 建議', on: true, apply: (c) => ({ ...c, products: sg.products }) });
  if (sg.employee_scale) rows.push({ key: 'scale', label: '員工規模', value: sg.employee_scale, source: 'AI 建議', on: true, apply: (c) => ({ ...c, employeeScale: sg.employee_scale }) });
  return rows;
}

/**
 * 拍名片建立客戶:拍照或選照片 → AI 讀出公司與聯絡人 → 檢查是否已有這家客戶 → 預填表單,業務確認後建立。
 */
export function BusinessCardFlow({ visible, onClose, onDone, canEditOwner }: { visible: boolean; onClose: () => void; onDone?: (c: Customer) => void; canEditOwner?: boolean }) {
  const [step, setStep] = useState<'choose' | 'reading' | 'result' | 'form'>('choose');
  const [photo, setPhoto] = useState<string | null>(null);
  const [progress, setProgress] = useState('');
  const [res, setRes] = useState<CardPrefill | null>(null);
  // 上網查公司資料(經濟部商工登記+官網+AI 建議)
  const [lk, setLk] = useState<{ status: 'idle' | 'loading' | 'done' | 'error'; progress?: string; data?: CompanyLookupResult; error?: string }>({ status: 'idle' });
  const [off, setOff] = useState<Record<string, boolean>>({}); // 使用者改過勾選:key → 是否勾選
  const rows = useMemo(() => (lk.data && res ? lookupRows(lk.data, res.customer) : []), [lk.data, res]);
  const isOn = (r: LookupRow) => off[r.key] ?? r.on;

  const runLookup = async (cardRes: CardPrefill, taxId?: string) => {
    if (!serverConfig() || cardRes.demo || !cardRes.customer.name) return;
    setLk({ status: 'loading', progress: '準備查詢' });
    setOff({});
    try {
      const data = await remoteCompanyLookup(
        { name: cardRes.customer.name, tax_id: taxId || cardRes.customer.taxId, website: cardRes.customer.website, email: cardRes.contact?.email, raw: cardRes.raw },
        (m) => setLk((x) => ({ ...x, progress: m })),
      );
      setLk({ status: 'done', data });
    } catch (e) {
      setLk({ status: 'error', error: e instanceof Error ? e.message : '查詢失敗' });
    }
  };

  /** 建立客戶時:名片資料+勾選採用的查詢結果 */
  const merged = () => {
    if (!res) return null;
    let c = { ...res.customer };
    rows.filter(isOn).forEach((r) => (c = r.apply(c)));
    return c;
  };

  const reset = () => {
    setStep('choose');
    setPhoto(null);
    setRes(null);
    setProgress('');
    setLk({ status: 'idle' });
    setOff({});
  };
  const close = () => {
    reset();
    onClose();
  };

  const pick = async (camera: boolean) => {
    try {
      if (camera) {
        const p = await ImagePicker.requestCameraPermissionsAsync();
        if (!p.granted) {
          alertDialog('相機權限已關閉', '請到手機設定開啟相機權限,或改從相簿選擇。');
          return;
        }
      }
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6 };
      const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      if (r.canceled || !r.assets?.[0]) return;
      const a = r.assets[0];
      setPhoto(a.uri);
      setStep('reading');
      const out = await readBusinessCard(a.uri, a.fileName || 'card.jpg', a.mimeType || 'image/jpeg', setProgress);
      setRes(out);
      setStep('result');
      runLookup(out); // 背景上網查公司資料,不影響業務先看名片結果
    } catch (e) {
      setStep('choose');
      alertDialog('名片辨識失敗', e instanceof Error ? e.message : '請重新拍攝,名片置中、光線充足、避免反光。');
    }
  };

  if (!visible) return null;
  if (step === 'form' && res) {
    return (
      <CompanyForm
        visible
        title="確認並建立客戶"
        initial={merged() || res.customer}
        canEditOwner={canEditOwner}
        onClose={close}
        onSaved={(c) => {
          showToast(`已建立客戶${res.contact ? `與聯絡人 ${res.contact.name}` : ''}`, 'success');
          onDone?.(c);
        }}
      />
    );
  }

  return (
    <Sheet
      visible
      onClose={close}
      title="拍名片建立客戶"
      footer={
        step === 'choose' ? (
          <>
            <Button title="拍攝名片" icon="photo" onPress={() => pick(true)} />
            <Button title="從相簿選擇" variant="secondary" onPress={() => pick(false)} />
          </>
        ) : step === 'result' && res ? (
          <>
            <Button title="建立新客戶" disabled={!res.customer.name} onPress={() => setStep('form')} />
            {res.duplicates[0] && res.contact ? (
              <Button
                title={`加為「${res.duplicates[0].name}」的聯絡人`}
                variant="secondary"
                onPress={() => {
                  const dup = res.duplicates[0];
                  if (!dup.contacts.some((x) => x.name === res.contact!.name)) addContact(dup.id, res.contact!);
                  showToast(`已加入聯絡人 ${res.contact!.name}`, 'success');
                  onDone?.(dup);
                  close();
                }}
              />
            ) : null}
            <Button title="重新拍攝" variant="ghost" onPress={reset} />
          </>
        ) : undefined
      }
    >
      {step === 'choose' ? (
        <Txt size={T.small} color={C.text2}>
          拍下新客戶的名片,AI 會讀出公司名稱、電話、地址、網址,以及聯絡人的姓名、職稱、部門、手機與 Email,預先填好客戶資料,確認後建立。{'\n\n'}
          拍攝建議:名片放平、置中,光線充足,避免反光與手指遮擋。
        </Txt>
      ) : null}

      {step === 'reading' ? (
        <View style={{ alignItems: 'center', paddingVertical: SP.xl }}>
          {photo ? <Image source={{ uri: photo }} style={{ width: 220, height: 130, borderRadius: R.md, marginBottom: SP.lg }} resizeMode="cover" /> : null}
          <Loader size={64} />
          <Txt size={T.small} color={C.text2} style={{ marginTop: SP.sm }}>
            {progress || '辨識名片中…'}
          </Txt>
        </View>
      ) : null}

      {step === 'result' && res ? (
        <>
          {res.demo ? <Notice tone="yellow" icon="warn" text="示範模式:沒有設定 AI 伺服器,以下是示範名片資料。設定 AI 伺服器並開啟照片辨識模型後,會讀取實際名片。" /> : null}
          <Row style={{ alignItems: 'flex-start' }} gap={SP.md}>
            {photo ? <Image source={{ uri: photo }} style={{ width: 110, height: 66, borderRadius: R.sm }} resizeMode="cover" /> : null}
            <View style={{ flex: 1 }}>
              <Txt weight="700">{res.customer.name || '(沒有讀到公司名稱)'}</Txt>
              <Txt size={T.small} color={C.text2}>
                {res.contact ? `${res.contact.name}${res.contact.title ? `・${res.contact.title}` : ''}` : '沒有讀到聯絡人'}
              </Txt>
            </View>
          </Row>
          <Card style={{ marginTop: SP.md }}>
            <Txt size={T.small} weight="700" color={C.teal} style={{ marginBottom: 4 }}>
              公司資料
            </Txt>
            <KeyValue k="公司電話" v={res.customer.phone} />
            <KeyValue k="地址" v={addressOf(res.customer as Customer) || undefined} />
            <KeyValue k="網址" v={res.customer.website} />
            <KeyValue k="統一編號" v={res.customer.taxId} />
          </Card>
          {lk.status !== 'idle' ? (
            <Card style={{ marginTop: SP.sm }}>
              <Row style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                <Txt size={T.small} weight="700" color={C.teal}>
                  網路查到的公司資料
                </Txt>
                {lk.status === 'done' || lk.status === 'error' ? (
                  <Button title="重新查詢" small full={false} variant="ghost" onPress={() => runLookup(res)} />
                ) : null}
              </Row>
              {lk.status === 'loading' ? (
                <Row gap={SP.sm} style={{ paddingVertical: SP.sm }}>
                  <Loader size={26} />
                  <Txt size={T.small} color={C.text2}>
                    {lk.progress || '查詢中'}…(約 10~30 秒,可以先看下方聯絡人)
                  </Txt>
                </Row>
              ) : null}
              {lk.status === 'error' ? <Txt size={T.small} color={C.yellow}>{lk.error}</Txt> : null}
              {lk.status === 'done' && lk.data ? (
                <>
                  {lk.data.suggest?.summary ? (
                    <Txt size={T.small} color={C.text} style={{ marginBottom: SP.sm }}>
                      {lk.data.suggest.summary}
                    </Txt>
                  ) : null}
                  {!lk.data.found && lk.data.candidates.length ? (
                    <>
                      <Txt size={T.small} color={C.text2} style={{ marginBottom: 4 }}>
                        經濟部登記有 {lk.data.candidates.length} 家名稱相近的公司,請選擇是哪一家:
                      </Txt>
                      {lk.data.candidates.map((c) => (
                        <ListRow key={c.tax_id} title={c.name} sub={`統編 ${c.tax_id}・${c.address || ''}`} onPress={() => runLookup(res, c.tax_id)} />
                      ))}
                    </>
                  ) : null}
                  {!lk.data.found && !lk.data.candidates.length ? (
                    <Txt size={T.small} color={C.text2}>經濟部商工登記查不到「{res.customer.name}」。名片上可能是簡稱或品牌名,建立客戶時可手動輸入。</Txt>
                  ) : null}
                  {rows.map((r) => (
                    <Checkbox
                      key={r.key}
                      checked={isOn(r)}
                      onPress={() => setOff((x) => ({ ...x, [r.key]: !isOn(r) }))}
                      label={`${r.label}:${r.value}`}
                      sub={`來源:${r.source}${r.note ? `・${r.note}` : ''}`}
                    />
                  ))}
                  {lk.data.items.length ? (
                    <Txt size={T.tiny + 1} color={C.text3} style={{ marginTop: 4 }} numberOfLines={3}>
                      登記營業項目:{lk.data.items.join('、')}
                    </Txt>
                  ) : null}
                  {lk.data.errors.map((e) => (
                    <Txt key={e} size={T.tiny + 1} color={C.yellow} style={{ marginTop: 2 }}>
                      {e}
                    </Txt>
                  ))}
                  {rows.length ? (
                    <Txt size={T.tiny + 1} color={C.text3} style={{ marginTop: 4 }}>
                      勾選的欄位會在「建立新客戶」時預先填入,仍可再修改。AI 建議的分類請確認後再存檔。
                    </Txt>
                  ) : null}
                </>
              ) : null}
            </Card>
          ) : null}
          {lk.status === 'idle' ? (
            <Txt size={T.tiny + 1} color={C.text3} style={{ marginTop: SP.sm }}>
              {res.demo || !serverConfig() ? '連上 AI 伺服器後,會自動依公司名稱上網查詢統編、負責人、產業等資料。' : !res.customer.name ? '沒有讀到公司名稱,無法上網查詢公司資料。' : ''}
            </Txt>
          ) : null}
          {res.contact ? (
            <Card style={{ marginTop: SP.sm }}>
              <Txt size={T.small} weight="700" color={C.teal} style={{ marginBottom: 4 }}>
                聯絡人
              </Txt>
              <KeyValue k="姓名" v={res.contact.name} />
              <KeyValue k="職稱" v={res.contact.title} />
              <KeyValue k="部門" v={res.contact.department} />
              <KeyValue k="手機" v={res.contact.phone} />
              <KeyValue k="Email" v={res.contact.email} />
            </Card>
          ) : null}
          {res.duplicates.length ? (
            <Notice tone="red" icon="warn" text={`系統裡已經有相似的客戶:${res.duplicates.map((d) => d.name).join('、')}。若是同一家公司,請改為「加為聯絡人」,避免重複建立。`} />
          ) : null}
          <Txt size={T.tiny + 1} color={C.text3} style={{ marginTop: SP.sm }}>
            按「建立新客戶」後可再修改所有欄位;沒查到的資料(例如所屬產業、射出產品),之後拜訪時由 AI 補上。
          </Txt>
        </>
      ) : null}
    </Sheet>
  );
}
