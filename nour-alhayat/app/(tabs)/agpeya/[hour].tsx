import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '@/components/ui/AppText';
import { Card } from '@/components/ui/Card';
import { IconButton } from '@/components/ui/IconButton';
import { Loading } from '@/components/ui/Loading';
import { useTheme } from '@/providers/ThemeProvider';
import { useAgpeyaHour } from '@/hooks/useAgpeyaHour';
import { AGPEYA_HOURS } from '@/constants/agpeyaHours';
import { AgpeyaHourId, AgpeyaSection } from '@/types/agpeya';
import { useAgpeyaStore } from '@/stores/agpeyaStore';
import { AudioPlayerBar } from '@/components/player/AudioPlayerBar';
import { downloadAgpeyaAudio, getLocalAgpeyaAudioPath, isAgpeyaAudioCached } from '@/services/agpeya/audio';

const FONT_KEY = '@nour/agpeya-font-size';
const VALID_HOURS: AgpeyaHourId[] = ['prime', 'terce', 'sext', 'none', 'vespers', 'compline', 'midnight'];

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default function AgpeyaReadingScreen() {
  const params = useLocalSearchParams<{ hour?: string | string[] }>();
  const requestedHour = firstParam(params.hour);
  const hourId: AgpeyaHourId = requestedHour && VALID_HOURS.includes(requestedHour as AgpeyaHourId) ? requestedHour as AgpeyaHourId : 'prime';
  const meta = AGPEYA_HOURS.find((hour) => hour.id === hourId) ?? AGPEYA_HOURS[0];
  const { theme, mode, setMode } = useTheme();
  const router = useRouter();
  const { data, loading, error, fromCache } = useAgpeyaHour(hourId);
  const setLastOpenedHour = useAgpeyaStore((state) => state.setLastOpenedHour);
  const [fontSize, setFontSize] = useState(18);
  const [showPanel, setShowPanel] = useState(false);
  const [audioUri, setAudioUri] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState(0);
  const downloadInFlightRef = useRef(false);
  const [selectedSection, setSelectedSection] = useState(-1);
  const [sectionFilter, setSectionFilter] = useState<'all' | 'psalms' | 'prayers'>('all');

  useEffect(() => {
    setLastOpenedHour(hourId);
    void AsyncStorage.getItem(FONT_KEY).then((value) => {
      if (value) {
        const stored = Number.parseInt(value, 10);
        if (Number.isFinite(stored)) setFontSize(Math.min(30, Math.max(14, stored)));
      }
    });
  }, [hourId, setLastOpenedHour]);

  const changeFont = (delta: number) => {
    const next = Math.min(30, Math.max(14, fontSize + delta));
    setFontSize(next);
    void AsyncStorage.setItem(FONT_KEY, String(next));
  };

  const startAudioDownload = async () => {
    if (downloadInFlightRef.current) return;
    downloadInFlightRef.current = true;
    setDownloading(true);
    setProgress(0);
    try {
      setAudioUri(await downloadAgpeyaAudio(hourId, setProgress));
    } catch (cause) {
      Alert.alert('خطأ', cause instanceof Error ? cause.message : 'فشل تحميل الصوت');
    } finally {
      downloadInFlightRef.current = false;
      setDownloading(false);
    }
  };

  const handleListen = async () => {
    if (downloadInFlightRef.current) return;
    try {
      if (await isAgpeyaAudioCached(hourId)) {
        setAudioUri(await getLocalAgpeyaAudioPath(hourId));
        return;
      }
      Alert.alert('تحميل الصوت', `سيتم تحميل ${meta.nameAr} للاستماع دون اتصال.`, [
        { text: 'إلغاء', style: 'cancel' },
        { text: 'تحميل', onPress: () => { void startAudioDownload(); } },
      ]);
    } catch (cause) {
      Alert.alert('خطأ', cause instanceof Error ? cause.message : 'تعذر تجهيز الصوت');
    }
  };

  if (loading) return <Loading message={`جارٍ تحميل ${meta.nameAr}...`} />;

  if (error || !data) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top']}>
        <View style={{ padding: theme.spacing.sm }}><IconButton name="chevron-forward" onPress={() => router.back()} /></View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: theme.spacing.xl }}>
          <Ionicons name="cloud-offline-outline" size={48} color={theme.colors.textTertiary} />
          <AppText variant="title" align="center" style={{ marginTop: theme.spacing.lg }}>تعذّر تحميل الصلاة</AppText>
          <AppText variant="bodySmall" color="secondary" align="center" style={{ marginTop: theme.spacing.sm }}>{error ?? 'تحقق من اتصالك بالإنترنت'}</AppText>
        </View>
      </SafeAreaView>
    );
  }

  const sections = [...data.sections].sort((a, b) => a.order - b.order);
  const visibleSections = selectedSection >= 0
    ? sections.filter((_, index) => index === selectedSection)
    : sections.filter((section) => sectionFilter === 'all' || (sectionFilter === 'psalms' ? section.type === 'psalm' : section.type !== 'psalm'));
  const psalmCount = sections.filter((section) => section.type === 'psalm').length;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }} edges={['top']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: theme.spacing.sm, paddingVertical: theme.spacing.xs }}>
        <IconButton name="chevron-forward" onPress={() => router.back()} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <AppText variant="title">{meta.nameAr}</AppText>
          <AppText variant="caption" color="tertiary">{meta.timeLabelAr}</AppText>
        </View>
        {downloading ? <ActivityIndicator color={theme.colors.primary} /> : <IconButton name={audioUri ? 'volume-high' : 'headset-outline'} onPress={() => { void handleListen(); }} />}
        <IconButton name="text-outline" onPress={() => setShowPanel((visible) => !visible)} />
      </View>

      {downloading && (
        <View style={{ paddingHorizontal: theme.spacing.xl, paddingBottom: theme.spacing.sm }}>
          <AppText variant="caption" color="secondary" align="center">جارٍ تحميل الصوت {Math.round(progress * 100)}%</AppText>
          <View style={{ height: 4, marginTop: theme.spacing.xs, backgroundColor: theme.colors.border, borderRadius: theme.radius.full }}>
            <View style={{ height: 4, width: `${progress * 100}%`, backgroundColor: theme.colors.primary, borderRadius: theme.radius.full }} />
          </View>
        </View>
      )}

      {fromCache && <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: theme.spacing.xs, paddingBottom: theme.spacing.xs }}><Ionicons name="checkmark-circle" size={12} color={theme.colors.success} /><AppText variant="caption" color="tertiary">محفوظة للعمل دون اتصال</AppText></View>}

      <ScrollView contentContainerStyle={{ padding: theme.spacing.lg, paddingBottom: 180 }}>
        <Card style={{ marginBottom: theme.spacing.lg }}><AppText variant="bodySmall" color="secondary">{meta.nameAr} — {meta.timeLabelAr}</AppText></Card>
        <View style={{ marginBottom: theme.spacing.lg }}>
          <AppText variant="caption" color="secondary" style={{ marginBottom: theme.spacing.sm }}>انتقل مباشرة إلى قسم الصلاة</AppText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.sm, paddingVertical: 2, flexDirection: 'row-reverse' }}>
            <Pressable onPress={() => { setSelectedSection(-1); setSectionFilter('all'); }} style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: theme.radius.full, backgroundColor: selectedSection < 0 && sectionFilter === 'all' ? theme.colors.primary : theme.colors.surfaceElevated }}><AppText variant="caption" style={{ color: selectedSection < 0 && sectionFilter === 'all' ? theme.colors.surface : theme.colors.textPrimary }}>كل الصلاة</AppText></Pressable>
            <Pressable onPress={() => { setSelectedSection(-1); setSectionFilter('psalms'); }} style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: theme.radius.full, backgroundColor: selectedSection < 0 && sectionFilter === 'psalms' ? theme.colors.accent : theme.colors.surfaceElevated }}><AppText variant="caption" style={{ color: selectedSection < 0 && sectionFilter === 'psalms' ? theme.colors.surface : theme.colors.textPrimary }}>المزامير ({psalmCount})</AppText></Pressable>
            <Pressable onPress={() => { setSelectedSection(-1); setSectionFilter('prayers'); }} style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: theme.radius.full, backgroundColor: selectedSection < 0 && sectionFilter === 'prayers' ? theme.colors.accent : theme.colors.surfaceElevated }}><AppText variant="caption" style={{ color: selectedSection < 0 && sectionFilter === 'prayers' ? theme.colors.surface : theme.colors.textPrimary }}>باقي الصلوات</AppText></Pressable>
            {sections.map((section, index) => <Pressable key={`${section.order}-${index}`} onPress={() => { setSectionFilter('all'); setSelectedSection(index); }} style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: theme.radius.full, backgroundColor: selectedSection === index ? theme.colors.primary : theme.colors.surfaceElevated }}><AppText variant="caption" numberOfLines={1} style={{ maxWidth: 150, color: selectedSection === index ? theme.colors.surface : theme.colors.textPrimary }}>{section.titleAr ?? (section.type === 'psalm' ? `مزمور ${index + 1}` : section.type === 'gospel' ? 'الإنجيل' : 'صلاة')}</AppText></Pressable>)}
          </ScrollView>
        </View>
        <Card onPress={() => { void handleListen(); }} style={{ marginBottom: theme.spacing.lg, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md, backgroundColor: theme.colors.surfaceElevated }}>
          <View style={{ width: 44, height: 44, borderRadius: theme.radius.full, backgroundColor: theme.colors.primary, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={audioUri ? 'volume-high' : 'headset'} size={22} color={theme.colors.surface} />
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="body" style={{ fontFamily: 'Cairo-SemiBold' }}>{downloading ? 'جارٍ التحميل...' : (audioUri ? 'قيد التشغيل' : 'استمع للصلاة')}</AppText>
            <AppText variant="caption" color="secondary">{audioUri ? 'يمكنك التحكم من الشريط السفلي' : 'حمّل الصوت للاستماع دون اتصال'}</AppText>
          </View>
          {downloading && <ActivityIndicator color={theme.colors.primary} />}
        </Card>
        {sections.length === 0 ? <AppText variant="body" color="secondary" align="center">لا توجد أقسام متاحة لهذه الساعة.</AppText> : visibleSections.map((section, index) => <SectionView key={`${section.order}-${index}`} section={section} fontSize={fontSize} />)}
        <View style={{ alignItems: 'center', marginTop: theme.spacing['2xl'], paddingBottom: theme.spacing.xl }}>
          <Ionicons name="sparkles-outline" size={20} color={theme.colors.accent} />
          <AppText variant="caption" color="tertiary" style={{ marginTop: theme.spacing.sm }}>انتهت {meta.nameAr}</AppText>
        </View>
      </ScrollView>

      {showPanel && (
        <View style={{ position: 'absolute', bottom: audioUri ? 190 : 0, left: 0, right: 0, backgroundColor: theme.colors.surface, padding: theme.spacing.xl, borderTopLeftRadius: theme.radius.xl, borderTopRightRadius: theme.radius.xl, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', ...theme.shadows.strong }}>
          <IconButton name="remove" onPress={() => changeFont(-2)} />
          <AppText variant="title">{fontSize}</AppText>
          <IconButton name="add" onPress={() => changeFont(2)} />
          <IconButton name={mode === 'dark' ? 'sunny' : 'moon'} onPress={() => setMode(mode === 'dark' ? 'light' : 'dark')} />
          <Pressable accessibilityRole="button" accessibilityLabel="إغلاق لوحة الخط" onPress={() => setShowPanel(false)}><AppText variant="caption" color="secondary">إغلاق</AppText></Pressable>
        </View>
      )}
      {audioUri && <AudioPlayerBar key={audioUri} source={audioUri} title={meta.nameAr} subtitle={`الأجبية • ${meta.timeLabelAr}`} onClose={() => setAudioUri(null)} onEnded={() => setAudioUri(null)} />}
    </SafeAreaView>
  );
}

function SectionView({ section, fontSize }: { section: AgpeyaSection; fontSize: number }) {
  const { theme } = useTheme();
  const isHeading = section.type === 'introduction' || section.type === 'conclusion';
  return (
    <Card style={{ marginBottom: theme.spacing.lg, backgroundColor: isHeading ? theme.colors.surfaceElevated : theme.colors.surface }}>
      {section.titleAr && <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, marginBottom: theme.spacing.md }}><View style={{ width: 3, height: 18, backgroundColor: theme.colors.accent, borderRadius: 2 }} /><AppText variant="body" style={{ fontFamily: 'Cairo-SemiBold', color: theme.colors.primary }}>{section.titleAr}</AppText></View>}
      {section.reference && <AppText variant="caption" color="accent" style={{ marginBottom: theme.spacing.sm }}>{section.reference}</AppText>}
      <AppText variant="bodyLarge" selectable style={{ color: theme.colors.textPrimary, fontSize, lineHeight: fontSize * 1.7, textAlign: 'right' }}>{section.content?.trim() || 'لا يوجد نص لهذا القسم.'}</AppText>
    </Card>
  );
}
