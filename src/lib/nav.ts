import { useCallback, useEffect, useRef } from 'react';
import { router, usePreventRemove } from 'expo-router';

/**
 * 全 App 統一的「返回」規則
 * 1. 有上一頁就回上一頁;沒有上一頁(例如從書籤直接打開內頁)就回首頁。
 * 2. 左上角返回鍵、Android 實體返回鍵、iPhone 右滑返回,三者行為一致。
 * 3. 有尚未送出的內容時(錄音、口述、文字、選好的錄音檔),離開前一律跳出同一種確認視窗。
 */
export function goBack(fallback: string = '/home') {
  if (router.canGoBack()) router.back();
  else router.replace(fallback as never);
}

/**
 * 記錄流程頁面用的離開保護
 * - dirty:是否有尚未送出的內容;有的話,不論用哪一種方式返回都先呼叫 confirm 詢問
 * - onLeave:確定離開時執行(例如停止錄音、刪除草稿);沒有內容直接返回時也會執行
 * - 回傳 allowLeave():往下一步前進前呼叫(例如送出後換到補充頁),就不會被攔下、也不會刪除草稿
 */
export function useLeaveGuard({ dirty, confirm, onLeave }: { dirty: boolean; confirm: () => Promise<boolean>; onLeave: () => void | Promise<void> }) {
  const pass = useRef(false);
  const leaveRef = useRef(onLeave);
  const confirmRef = useRef(confirm);
  useEffect(() => {
    leaveRef.current = onLeave;
    confirmRef.current = confirm;
  }, [onLeave, confirm]);

  const disableRef = useRef<() => void>(() => {});
  const disable = usePreventRemove(dirty, ({ repeat }) => {
    confirmRef.current().then(async (ok) => {
      if (!ok) return;
      pass.current = true;
      await leaveRef.current();
      disableRef.current();
      repeat();
    });
  });
  useEffect(() => {
    disableRef.current = disable;
  }, [disable]);

  // 沒有內容、直接離開時(不會被攔下),在頁面關閉時清掉草稿
  useEffect(
    () => () => {
      if (!pass.current) void leaveRef.current();
    },
    [],
  );

  return useCallback(() => {
    pass.current = true;
    disableRef.current();
  }, []);
}
