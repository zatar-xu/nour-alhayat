import { ScrollView, useWindowDimensions, View } from 'react-native';
import type { ComponentType } from 'react';
import { Href, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '@/components/ui/AppText';
import { Card } from '@/components/ui/Card';
import { IconButton } from '@/components/ui/IconButton';
import { useTheme } from '@/providers/ThemeProvider';

type MotionViewProps = React.ComponentProps<typeof View> & { entering?: unknown };
const MotionView = Animated.View as unknown as ComponentType<MotionViewProps>;

function greeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'صباح الخير ☀️';
  if (hour >= 12 && hour < 17) return 'نهارك سعيد 🌤️';
  if (hour >= 17 && hour < 21) return 'مساء الخير 🌆';
  return 'تصبح على خير 🌙';
}

const quickActions = [
  { label: 'الكتاب المقدس', icon: 'book-outline' as const, route: '/(tabs)/bible' as Href },
  { label: 'الأجبية', icon: 'flame-outline' as const, route: '/(tabs)/agpeya' as Href },
  { label: 'الترانيم', icon: 'musical-notes-outline' as const, route: '/(tabs)/hymns' as Href },
  { label: 'الإعدادات', icon: 'settings-outline' as const, route: '/(tabs)/settings' as Href },
];

export default function Home() {
  const { theme } = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isTablet = width >= 600;
  const today = new Intl.DateTimeFormat('ar-EG', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: theme.spacing.xl, paddingBottom: 120 }}>
        <MotionView entering={FadeIn}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: theme.spacing.xs }}>
            <AppText variant="bodySmall" color="secondary">{greeting()}</AppText>
            <IconButton name="settings-outline" onPress={() => router.push('/(tabs)/settings')} />
          </View>
          <AppText variant="display">MyBible</AppText>
          <AppText variant="caption" color="tertiary">{today}</AppText>
        </MotionView>

        <MotionView entering={FadeIn} style={{ marginTop: theme.spacing.xl }}>
          <LinearGradient
            colors={[theme.colors.primary, theme.colors.accent]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ borderRadius: theme.radius.xl, padding: theme.spacing.xl, minHeight: 200, justifyContent: 'space-between' }}
          >
            <AppText variant="caption" color="primary">آية اليوم</AppText>
            <AppText variant="title" align="right" style={{ color: theme.colors.surface, marginVertical: theme.spacing.lg }}>
              «لأَنَّهُ هكَذَا أَحَبَّ اللهُ الْعَالَمَ حَتَّى بَذَلَ ابْنَهُ الْوَحِيدَ»
            </AppText>
            <AppText variant="caption" style={{ color: theme.colors.surface }}>يوحنا 3:16</AppText>
          </LinearGradient>
        </MotionView>

        <MotionView entering={FadeIn} style={{ marginTop: theme.spacing.xl }}>
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
              <View style={{ width: 48, height: 48, borderRadius: theme.radius.full, backgroundColor: theme.colors.surfaceElevated, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="headset-outline" size={24} color={theme.colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText variant="body" style={{ fontFamily: 'Cairo-SemiBold' }}>متابعة الاستماع</AppText>
                <AppText variant="caption" color="tertiary">لم تبدأ بعد</AppText>
              </View>
              <Ionicons name="chevron-back" size={20} color={theme.colors.textTertiary} />
            </View>
          </Card>
        </MotionView>

        <MotionView entering={FadeIn} style={{ marginTop: theme.spacing.xl }}>
          <AppText variant="title" style={{ marginBottom: theme.spacing.md }}>اختصارات</AppText>
          <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', gap: isTablet ? theme.spacing.lg : theme.spacing.xs }}>
            {quickActions.map((item) => (
              <Card key={item.label} onPress={() => router.push(item.route)} padding={isTablet ? 16 : 8} style={{ flex: 1, minHeight: isTablet ? 112 : 92, alignItems: 'center', justifyContent: 'center', borderRadius: isTablet ? theme.radius.xl : theme.radius.md }}>
                <Ionicons name={item.icon} size={isTablet ? 30 : 24} color={theme.colors.primary} />
                <AppText variant="caption" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72} style={{ width: '100%', textAlign: 'center', marginTop: theme.spacing.sm, fontFamily: 'Cairo-SemiBold' }}>{item.label}</AppText>
              </Card>
            ))}
          </View>
        </MotionView>
      </ScrollView>
    </SafeAreaView>
  );
}
