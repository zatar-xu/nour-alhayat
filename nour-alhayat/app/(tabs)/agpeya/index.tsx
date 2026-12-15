import { useEffect, useState } from 'react';
import type { ComponentType } from 'react';
import { View, ScrollView } from 'react-native';
import { Href, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeIn } from 'react-native-reanimated';
import { AppText } from '@/components/ui/AppText';
import { Card } from '@/components/ui/Card';
import { useTheme } from '@/providers/ThemeProvider';
import { AGPEYA_HOURS, getCurrentAgpeyaHour, getNextAgpeyaHour } from '@/constants/agpeyaHours';
import { isHourCached } from '@/services/storage/agpeyaCache';
import { isAgpeyaAudioCached } from '@/services/agpeya/audio';
import { AgpeyaHourId } from '@/types/agpeya';
import { useAgpeyaStore } from '@/stores/agpeyaStore';

type MotionViewProps = React.ComponentProps<typeof View> & { entering?: unknown };
const MotionView = Animated.View as unknown as ComponentType<MotionViewProps>;

export default function AgpeyaHome() {
  const { theme } = useTheme();
  const router = useRouter();
  const current = getCurrentAgpeyaHour();
  const next = getNextAgpeyaHour();
  const setCachedHours = useAgpeyaStore((state) => state.setCachedHours);
  const [cached, setCached] = useState<Set<AgpeyaHourId>>(new Set());
  const [audioCached, setAudioCached] = useState<Set<AgpeyaHourId>>(new Set());

  useEffect(() => {
    let cancelled = false;
    async function loadCachedHours(): Promise<void> {
      const ids: AgpeyaHourId[] = [];
      const audioIds: AgpeyaHourId[] = [];
      for (const hour of AGPEYA_HOURS) {
        if (await isHourCached(hour.id)) ids.push(hour.id);
        if (await isAgpeyaAudioCached(hour.id)) audioIds.push(hour.id);
      }
      if (!cancelled) {
        setCached(new Set(ids));
        setAudioCached(new Set(audioIds));
        setCachedHours(ids);
      }
    }
    void loadCachedHours();
    return () => { cancelled = true; };
  }, [setCachedHours]);

  const goToHour = (hourId: AgpeyaHourId) => {
    router.push({ pathname: '/(tabs)/agpeya/[hour]', params: { hour: hourId } } as Href);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: theme.spacing.xl, paddingBottom: 120 }}>
        <MotionView entering={FadeIn}>
          <AppText variant="heading">الأجبية</AppText>
          <AppText variant="bodySmall" color="secondary" style={{ marginTop: theme.spacing.xs }}>صلوات الساعات القبطية الأرثوذكسية</AppText>
        </MotionView>

        <MotionView entering={FadeIn} style={{ marginTop: theme.spacing.xl }}>
          <Card onPress={() => goToHour(current.id)} style={{ backgroundColor: theme.colors.primary, padding: theme.spacing.xl }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <AppText variant="caption" style={{ color: theme.colors.surface }}>الساعة الحالية</AppText>
                <AppText variant="title" style={{ color: theme.colors.surface, marginTop: theme.spacing.xs }}>{current.nameAr}</AppText>
                <AppText variant="caption" style={{ color: theme.colors.surface, marginTop: 2 }}>{current.timeLabelAr}</AppText>
              </View>
              <Ionicons name={current.icon as keyof typeof Ionicons.glyphMap} size={48} color={theme.colors.surface} />
            </View>
          </Card>
          <AppText variant="caption" color="tertiary" align="center" style={{ marginTop: theme.spacing.sm }}>التالي: {next.nameAr} • {next.timeLabelAr}</AppText>
        </MotionView>

        <MotionView entering={FadeIn} style={{ marginTop: theme.spacing.xl }}>
          <AppText variant="title" style={{ marginBottom: theme.spacing.md }}>كل الساعات</AppText>
          {AGPEYA_HOURS.map((hour) => {
            const isCurrent = hour.id === current.id;
            return (
              <Card key={hour.id} onPress={() => goToHour(hour.id)} style={{ marginBottom: theme.spacing.sm }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
                  <View style={{ width: 44, height: 44, borderRadius: theme.radius.full, backgroundColor: isCurrent ? theme.colors.primary : theme.colors.surfaceElevated, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={hour.icon as keyof typeof Ionicons.glyphMap} size={22} color={isCurrent ? theme.colors.surface : theme.colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText variant="body" style={{ fontFamily: 'Cairo-SemiBold' }}>{hour.nameAr}</AppText>
                    <AppText variant="caption" color="secondary">{hour.timeLabelAr}</AppText>
                  </View>
                  {cached.has(hour.id) && <Ionicons name="checkmark-circle" size={18} color={theme.colors.success} />}
                  {audioCached.has(hour.id) && <Ionicons name="volume-high" size={17} color={theme.colors.primary} />}
                  <Ionicons name="chevron-back" size={18} color={theme.colors.textTertiary} />
                </View>
              </Card>
            );
          })}
        </MotionView>
      </ScrollView>
    </SafeAreaView>
  );
}
