import { Stack, usePathname } from 'expo-router';
import { Head } from 'expo-router/head';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useEffect } from 'react';
import { ThemeProvider } from '@/providers/ThemeProvider';
import WebHome from './index.web';
import BibleHome from './(tabs)/bible/index';
import BibleBook from './(tabs)/bible/[bookId]';
import BibleChapter from './(tabs)/bible/[bookId]/[chapter]';
import AgpeyaHome from './(tabs)/agpeya/index';
import AgpeyaHour from './(tabs)/agpeya/[hour]';
import HymnsHome from './(tabs)/hymns/index';
import HymnsLibrary from './(tabs)/hymns/library';
import HymnVideo from './(tabs)/hymns/[videoId].web';
import Mixer from './(tabs)/mixer';
import Settings from './(tabs)/settings';
import WebBottomNav from '@/components/web/WebBottomNav';

export default function WebRootLayout() {
  const pathname = usePathname();
  const routePath = pathname.replace(/^\/nour-alhayat/, '').replace(/^\/+|\/+$/g, '');
  const segments = routePath ? routePath.split('/') : [];
  const isRoot = segments.length === 0;
  const routeComponent = isRoot ? <WebHome />
    : segments[0] === 'bible' && segments.length === 1 ? <BibleHome />
    : segments[0] === 'bible' && segments.length >= 3 ? <BibleChapter />
    : segments[0] === 'bible' ? <BibleBook />
    : segments[0] === 'agpeya' && segments.length === 1 ? <AgpeyaHome />
    : segments[0] === 'agpeya' ? <AgpeyaHour />
    : segments[0] === 'hymns' && segments.length === 1 ? <HymnsHome />
    : segments[0] === 'hymns' && segments[1] === 'library' ? <HymnsLibrary />
    : segments[0] === 'hymns' ? <HymnVideo />
    : segments[0] === 'mixer' ? <Mixer />
    : segments[0] === 'settings' ? <Settings />
    : null;
  useEffect(() => {
    const showRuntimeError = (message: string) => {
      const root = document.getElementById('root');
      if (root && !root.textContent?.trim()) {
        root.innerHTML = `<div dir="rtl" style="min-height:100vh;background:#0f1720;color:#fff;font-family:Arial,sans-serif;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center"><div><h2>نور الحياة</h2><p style="color:#ff9b9b">حدث خطأ في تشغيل نسخة الويب</p><small style="color:#aebbc5">${message.slice(0, 240)}</small><br/><button onclick="location.reload()" style="margin-top:18px;padding:12px 24px;border:0;border-radius:10px;background:#3f8f8a;color:#fff">إعادة المحاولة</button></div></div>`;
      }
    };
    const onError = (event: ErrorEvent) => showRuntimeError(event.message || 'JavaScript error');
    const onReject = (event: PromiseRejectionEvent) => showRuntimeError(String(event.reason || 'Promise rejection'));
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onReject);
    if ('serviceWorker' in navigator) {
      // public/sw.js is copied to the export root. Resolve from the document
      // base so GitHub Pages project paths keep the correct scope.
      const serviceWorkerUrl = new URL('sw.js', document.baseURI);
      const scope = new URL('./', serviceWorkerUrl).pathname;
      void navigator.serviceWorker.register(serviceWorkerUrl, { scope }).catch(() => undefined);
    }
    return () => { window.removeEventListener('error', onError); window.removeEventListener('unhandledrejection', onReject); };
  }, []);
  return <>
    <Head>
      <title>نور الحياة</title>
      <meta name="description" content="الكتاب المقدس والأجبية والترانيم" />
      <meta name="theme-color" content="#0f1720" />
      <meta name="mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-title" content="نور الحياة" />
      <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
      <meta name="apple-touch-fullscreen" content="yes" />
      <meta name="format-detection" content="telephone=no" />
      <link rel="manifest" href="./manifest.json" />
      <link rel="apple-touch-icon" href="./icons/icon-192.png" />
    </Head>
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <View style={{ flex: 1, backgroundColor: '#0f1720' }}>
          <ThemeProvider>
            {routeComponent || <Stack screenOptions={{ headerShown: false }} />}
            <WebBottomNav />
          </ThemeProvider>
        </View>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  </>;
}
