import { Slot } from 'expo-router';
import { Head } from 'expo-router/head';
import { View } from 'react-native';
import { useEffect } from 'react';
import { ThemeProvider } from '@/providers/ThemeProvider';

export default function WebRootLayout() {
  useEffect(() => {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.getRegistrations().then((registrations) => Promise.all(registrations.map((registration) => registration.update())));
    }
  }, []);
  return <><Head><title>نور الحياة</title><meta name="description" content="الكتاب المقدس والأجبية والترانيم" /><meta name="theme-color" content="#0f1720" /></Head><View style={{ flex: 1, backgroundColor: '#0f1720' }}><ThemeProvider><Slot /></ThemeProvider></View></>;
}
