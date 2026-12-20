import { memo, useCallback } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '@/components/ui/AppText';
import { useTheme } from '@/providers/ThemeProvider';
import { addAutomationPoint, removeAutomationPoint, updateAutomationPoint, type AutomationLane, type AutomationPoint } from '@/services/mixer/automation';

type AutomationPanelProps = {
  lane: AutomationLane;
  enabled: boolean;
  onToggle: () => void;
  onChange: (lane: AutomationLane) => void;
};

const formatTime = (timeMs: number) => `${(timeMs / 1000).toFixed(1)}s`;

function AutomationPanel({ lane, enabled, onToggle, onChange }: AutomationPanelProps) {
  const { theme } = useTheme();

  const updatePoint = useCallback((index: number, patch: Partial<AutomationPoint>) => {
    onChange(updateAutomationPoint(lane, index, patch));
  }, [lane, onChange]);

  const reset = useCallback(() => {
    onChange({ ...lane, points: lane.points.map((point) => ({ ...point, value: 0.85 })) });
  }, [lane, onChange]);

  return (
    <View accessibilityLabel="محرر أتمتة مستوى الصوت" style={{ marginTop: 12, padding: 14, borderRadius: 18, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: enabled ? '#22C55E' : theme.colors.border }}>
      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <View style={{ flex: 1, alignItems: 'flex-end' }}>
          <AppText variant="body">أتمتة مستوى الصوت</AppText>
          <AppText variant="caption" color="tertiary">{lane.points.length} نقاط • تعمل أثناء التشغيل</AppText>
        </View>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: enabled }} accessibilityLabel={enabled ? 'إيقاف الأتمتة' : 'تشغيل الأتمتة'} onPress={onToggle} style={{ minWidth: 92, minHeight: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: enabled ? '#22C55E' : theme.colors.surfaceElevated, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <Ionicons name={enabled ? 'pulse' : 'pause-circle-outline'} size={17} color={enabled ? '#06130A' : theme.colors.textSecondary} />
          <AppText variant="caption" style={{ color: enabled ? '#06130A' : theme.colors.textPrimary }}>{enabled ? 'مفعلة' : 'متوقفة'}</AppText>
        </Pressable>
      </View>
      <View style={{ marginTop: 14, gap: 8 }}>
        {lane.points.map((point: AutomationPoint, index: number) => (
          <View key={`${point.timeMs}-${index}`} style={{ minHeight: 92, padding: 10, borderRadius: 12, backgroundColor: theme.colors.surfaceElevated, gap: 8 }}>
            <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
              <View style={{ width: 48, alignItems: 'center' }}>
              <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: enabled ? '#22C55E' : theme.colors.textTertiary }} />
              <AppText variant="caption" color="tertiary">{formatTime(point.timeMs)}</AppText>
              </View>
              <View accessibilityLabel={`قيمة النقطة ${index + 1} ${Math.round(point.value * 100)} بالمئة`} style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: theme.colors.border, overflow: 'hidden' }}>
              <View style={{ height: '100%', width: `${point.value * 100}%`, backgroundColor: enabled ? '#22C55E' : theme.colors.textTertiary }} />
              </View>
              <AppText variant="caption" style={{ width: 42, textAlign: 'center' }}>{Math.round(point.value * 100)}%</AppText>
            </View>
            <View style={{ flexDirection: 'row-reverse', justifyContent: 'flex-start', gap: 4 }}>
              <Pressable accessibilityRole="button" accessibilityLabel={`خفض النقطة ${index + 1}`} hitSlop={8} onPress={() => updatePoint(index, {value: point.value - 0.05})} style={{ minWidth: 40, minHeight: 36, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="remove-circle-outline" size={22} color={theme.colors.textSecondary} /></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`رفع النقطة ${index + 1}`} hitSlop={8} onPress={() => updatePoint(index, {value: point.value + 0.05})} style={{ minWidth: 40, minHeight: 36, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="add-circle-outline" size={22} color={theme.colors.primary} /></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`تقديم النقطة ${index + 1} نصف ثانية`} hitSlop={8} onPress={() => updatePoint(index, {timeMs: point.timeMs + 500})} style={{ minWidth: 40, minHeight: 36, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="arrow-forward-circle-outline" size={22} color={theme.colors.primary} /></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`حذف النقطة ${index + 1}`} hitSlop={8} disabled={lane.points.length <= 1} onPress={() => onChange(removeAutomationPoint(lane, index))} style={{ minWidth: 40, minHeight: 36, alignItems: 'center', justifyContent: 'center', opacity: lane.points.length <= 1 ? 0.35 : 1 }}><Ionicons name="trash-outline" size={20} color="#EF4444" /></Pressable>
            </View>
          </View>
        ))}
      </View>
      <View style={{ marginTop: 10, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' }}>
        <AppText variant="caption" color="tertiary">تغيير تدريجي بين النقاط</AppText>
        <View style={{ flexDirection: 'row-reverse', gap: 8 }}><Pressable accessibilityRole="button" accessibilityLabel="إضافة نقطة أتمتة جديدة" onPress={() => onChange(addAutomationPoint(lane))} style={{ minHeight: 40, paddingHorizontal: 12, borderRadius: 10, backgroundColor: theme.colors.primary, justifyContent: 'center' }}><AppText variant="caption" style={{ color: theme.colors.surface }}>إضافة نقطة</AppText></Pressable><Pressable accessibilityRole="button" accessibilityLabel="إعادة ضبط نقاط الأتمتة" onPress={reset} style={{ minHeight: 40, paddingHorizontal: 12, borderRadius: 10, backgroundColor: theme.colors.surfaceElevated, justifyContent: 'center' }}><AppText variant="caption" style={{ color: theme.colors.primary }}>إعادة الضبط</AppText></Pressable></View>
      </View>
    </View>
  );
}

export default memo(AutomationPanel);
