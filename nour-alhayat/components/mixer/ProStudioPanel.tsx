import { Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '@/components/ui/AppText';
import { useTheme } from '@/providers/ThemeProvider';
import { PRO_STUDIO_PRESETS, type ProStudioPreset } from '@/services/mixer/proStudioPresets';

type ProModule = 'voice' | 'restoration' | 'saturation' | 'analyzer';

type Props = {
  selectedId: string;
  onSelect: (preset: ProStudioPreset) => void;
  modules: { voice: boolean; restoration: boolean; saturation: boolean; analyzer: boolean };
  onToggle: (module: ProModule) => void;
};

export default function ProStudioPanel({ selectedId, onSelect, modules, onToggle }: Props) {
  const { theme } = useTheme();
  return <View style={{ gap: 14 }}>
    <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' }}>
      <View><AppText variant="title">PRO DIGITAL STUDIO</AppText><AppText variant="caption" color="tertiary">JUCE DSP • LIVE SCENES • NATIVE SIGNAL FLOW</AppText></View>
      <Ionicons name="radio" size={24} color="#D7A84E" />
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: 'row-reverse', gap: 8 }}>
      {PRO_STUDIO_PRESETS.map((preset) => <Pressable key={preset.id} accessibilityRole="button" accessibilityState={{ selected: selectedId === preset.id }} onPress={() => onSelect(preset)} style={{ width: 156, minHeight: 82, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: selectedId === preset.id ? '#D7A84E' : theme.colors.border, backgroundColor: selectedId === preset.id ? '#352D1B' : theme.colors.surfaceElevated }}><AppText variant="caption" style={{ color: selectedId === preset.id ? '#FBBF24' : theme.colors.textPrimary, fontFamily: 'Cairo-SemiBold' }}>{preset.name}</AppText><AppText variant="caption" color="tertiary" numberOfLines={2}>{preset.subtitle}</AppText></Pressable>)}
    </ScrollView>
    <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
      {([['voice', 'إبراز المرنم', 'mic-outline'], ['restoration', 'Restoration', 'sparkles-outline'], ['saturation', 'Tape / Tube', 'flame-outline'], ['analyzer', 'تحليل حي', 'pulse-outline']] as const).map(([key, label, icon]) => <Pressable key={key} accessibilityRole="switch" accessibilityState={{ checked: modules[key] }} onPress={() => onToggle(key)} style={{ flexGrow: 1, minWidth: 138, minHeight: 50, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: modules[key] ? '#39D98A' : theme.colors.border, backgroundColor: modules[key] ? '#17382B' : theme.colors.surfaceElevated, flexDirection: 'row-reverse', gap: 7, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={16} color={modules[key] ? '#62E6A4' : theme.colors.textSecondary} /><AppText variant="caption">{label}</AppText></Pressable>)}
    </View>
    <AppText variant="caption" color="tertiary">كل preset يغيّر Reverb/Delay/Compressor/Stereo/Voice/Restoration داخل جلسة JUCE نفسها، وليس مجرد تغيير ألوان الواجهة.</AppText>
  </View>;
}
