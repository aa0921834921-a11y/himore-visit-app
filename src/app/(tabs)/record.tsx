import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import StartRecord from '../record/start';

/**
 * 底部導覽中間的「記錄」分頁:內容就是開始記錄頁,但保留底部導覽列。
 * 每次按記錄按鈕都會帶一個新的 t,用來重新開始(清掉上次選的客戶與題組);
 * 從錄音等下一頁返回時 t 不變,已選的內容會保留。
 */
export default function RecordTab() {
  const { t } = useLocalSearchParams<{ t?: string }>();
  return <StartRecord key={t ?? 'first'} />;
}
