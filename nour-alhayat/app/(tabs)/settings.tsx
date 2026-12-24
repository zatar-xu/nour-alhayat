import { Pressable, Switch, View } from 'react-native';
import { useEffect, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '@/components/ui/AppText';
import { useTheme } from '@/providers/ThemeProvider';
import { formatBytes, getPwaStorageInfo, requestPwaStorage } from '@/services/web/pwaStorage';

export default function Settings() {
  const { theme, mode, setMode } = useTheme();
  const [storage, setStorage] = useState<{ usage: number; quota: number; persisted: boolean } | null>(null);
  const [installReady, setInstallReady] = useState(false);
  useEffect(() => {
    if (process.env.EXPO_OS !== 'web' || typeof window === 'undefined') return undefined;
    void getPwaStorageInfo().then(setStorage);
    const onInstall = () => setInstallReady(true);
    window.addEventListener?.('beforeinstallprompt', onInstall);
    return () => window.removeEventListener?.('beforeinstallprompt', onInstall);
  }, []);
  const enableStorage = async () => { await requestPwaStorage(); setStorage(await getPwaStorageInfo()); };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <View style={{ padding: theme.spacing.xl }}>
        <AppText variant="heading" style={{ marginBottom: theme.spacing.xl }}>الإعدادات</AppText>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <AppText variant="body">الوضع الداكن</AppText>
          <Switch
            value={mode === 'dark'}
            onValueChange={(value) => setMode(value ? 'dark' : 'light')}
            trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
            thumbColor={theme.colors.surface}
          />
        </View>
        {process.env.EXPO_OS === 'web' && <View style={{ marginTop: 28, gap: 10 }}>
          <AppText variant="heading">تخزين نسخة الويب</AppText>
          <AppText variant="caption" color="secondary">يتم حفظ إعداداتك وملفات الترانيم في مساحة المتصفح. لا تعتمد النسخة على مساحة الهاتف الداخلية.</AppText>
          {storage && <AppText variant="caption" color="secondary">المستخدم: {formatBytes(storage.usage)} من {formatBytes(storage.quota)} • {storage.persisted ? 'محمي من الحذف التلقائي' : 'غير محمي بعد'}</AppText>}
          <Pressable onPress={() => { void enableStorage(); }} style={{ backgroundColor: theme.colors.primary, padding: 12, borderRadius: 10, alignItems: 'center' }}><AppText style={{ color: '#FFF' }}>تفعيل مساحة أوفلاين دائمة</AppText></Pressable>
          {installReady && <AppText variant="caption" color="secondary">يمكن تثبيت التطبيق من قائمة المتصفح أو زر التثبيت الظاهر في شريط العنوان.</AppText>}
        </View>}
      </View>
    </SafeAreaView>
  );
}
