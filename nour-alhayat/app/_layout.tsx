import { Stack } from 'expo-router';
import { Head } from 'expo-router/head';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useEffect } from 'react';
import { ThemeProvider } from '@/providers/ThemeProvider';
import { FontProvider } from '@/providers/FontProvider';
import { AppErrorBoundary } from '@/components/AppErrorBoundary';
import { bootstrapAudioSession } from '@/services/audioBootstrap';

export default function RootLayout() {
  useEffect(() => {
    void bootstrapAudioSession();
  }, []);

  useEffect(() => {
    if (process.env.EXPO_OS === 'web' && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const serviceWorkerUrl = new URL('sw.js', document.baseURI);
      void navigator.serviceWorker.register(serviceWorkerUrl, { scope: new URL('./', serviceWorkerUrl).pathname }).catch(() => undefined);
    }
  }, []);

  return (
    <AppErrorBoundary>
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <FontProvider>
            <Head>
              <title>MyBible</title>
              <meta name="description" content="MyBible — الكتاب المقدس والأجبية والترانيم" />
              <meta name="theme-color" content="#2C5F5D" />
              <meta name="mobile-web-app-capable" content="yes" />
              <meta name="apple-mobile-web-app-capable" content="yes" />
              <meta name="apple-mobile-web-app-status-bar-style" content="default" />
              <link rel="manifest" href="./manifest.json" />
              <link rel="apple-touch-icon" href="./icons/icon-192.png" />
            </Head>
            <StatusBar style="auto" />
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="+not-found" />
            </Stack>
          </FontProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
    </AppErrorBoundary>
  );
}
