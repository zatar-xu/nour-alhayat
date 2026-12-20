import { Stack } from 'expo-router';
import { Head } from 'expo-router/head';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useEffect } from 'react';
import { ThemeProvider } from '@/providers/ThemeProvider';
import WebHome from './index.web';

export default function WebRootLayout() {
  const browserPath = typeof window === 'undefined' ? '/' : window.location.pathname;
  const isRoot = browserPath === '/' || browserPath.endsWith('/nour-alhayat') || browserPath.endsWith('/nour-alhayat/');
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
      <link rel="manifest" href="./manifest.json" />
      <link rel="apple-touch-icon" href="./icons/icon-192.png" />
    </Head>
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <View style={{ flex: 1, backgroundColor: '#0f1720' }}>
          <ThemeProvider>
            {isRoot ? <WebHome /> : <Stack screenOptions={{ headerShown: false }} />}
          </ThemeProvider>
        </View>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  </>;
}
