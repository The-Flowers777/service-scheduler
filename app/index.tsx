import React from 'react';
import { Redirect } from 'expo-router';

/**
 * 应用入口：根路径 "/" 重定向到「今日排期」。
 * 缺少该文件会导致 Expo Router 在启动时显示 "Unmatched Route / Page could not be found"。
 */
export default function Index() {
  return <Redirect href="/today" />;
}
