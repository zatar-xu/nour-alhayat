import { ActivityIndicator, View } from 'react-native';
import { AppText } from './AppText';
import { useTheme } from '@/providers/ThemeProvider';

export function Loading({ message = 'جارٍ التحميل...' }: { message?: string }) {
  const { theme } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: theme.spacing.lg, backgroundColor: theme.colors.background }}>
      <ActivityIndicator size="large" color={theme.colors.primary} />
      <AppText variant="bodySmall" color="secondary">{message}</AppText>
    </View>
  );
}
