import { Slot } from 'expo-router';
import { Head } from 'expo-router/head';
import { View } from 'react-native';
import { ThemeProvider } from '@/providers/ThemeProvider';

export default function WebRootLayout() {
  return <><Head><title>نور الحياة</title><meta name="description" content="الكتاب المقدس والأجبية والترانيم" /><meta name="theme-color" content="#0f1720" /></Head><View style={{ flex: 1, backgroundColor: '#0f1720' }}><ThemeProvider><Slot /></ThemeProvider></View></>;
}
