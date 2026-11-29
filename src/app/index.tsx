import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { useAppState } from '../store/store';
import { currentUser } from '../store/selectors';
import { takeBootRoute } from '../store/lastRoute';
import { C } from '../theme';

const TAB_PATHS = ['/home', '/customers', '/me'];

/** 入口:依登入狀態與角色導向;App 或網頁整個關掉再打開時,回到上次停留的頁面 */
export default function Entry() {
  const s = useAppState();
  const me = currentUser(s);
  const ready = !!me && (me.role === 'admin' || s.onboarded);
  const [target] = useState(() => (ready && me ? takeBootRoute(me.id, me.role === 'admin') : null));

  useEffect(() => {
    if (!target || !me) return;
    const t = setTimeout(() => {
      if (me.role === 'admin' || TAB_PATHS.includes(target)) {
        router.replace(target as never);
      } else {
        // 先回首頁再推上次的頁面,這樣按返回鍵會回到首頁,而不是沒有上一頁
        router.replace('/home');
        setTimeout(() => router.push(target as never), 0);
      }
    }, 0);
    return () => clearTimeout(t);
  }, [target, me]);

  if (target) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  if (!me) return <Redirect href="/login" />;
  if (me.role === 'admin') return <Redirect href="/admin" />;
  if (!s.onboarded) return <Redirect href="/onboarding" />;
  return <Redirect href="/home" />;
}
