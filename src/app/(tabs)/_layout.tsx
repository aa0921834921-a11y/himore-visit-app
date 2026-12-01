import React from 'react';
import { Redirect, Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TabBar } from '../../components/TabBar';
import { TAB_BAR_H, TabSpace } from '../../components/tabSpace';
import { useAppState } from '../../store/store';
import { currentUser } from '../../store/selectors';

export default function TabsLayout() {
  const s = useAppState();
  const insets = useSafeAreaInsets();
  const me = currentUser(s);
  if (!me) return <Redirect href="/login" />;
  if (me.role === 'admin') return <Redirect href="/admin" />;
  // 導覽列浮在頁面上,頁面底部要預留的空間
  const space = TAB_BAR_H + Math.max(insets.bottom - 8, 2) + 4;
  return (
    <TabSpace.Provider value={space}>
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar state={props.state} navigateToTab={props.navigateToTab} />}>
      <Tabs.Screen name="home" options={{ title: '首頁' }} />
      <Tabs.Screen name="customers" options={{ title: '客戶' }} />
      <Tabs.Screen name="record" options={{ title: '記錄' }} />
      <Tabs.Screen name="pending" options={{ title: '待確認' }} />
      <Tabs.Screen name="me" options={{ title: '我的' }} />
      <Tabs.Screen name="schedule" options={{ title: '我的行程' }} />
    </Tabs>
    </TabSpace.Provider>
  );
}
