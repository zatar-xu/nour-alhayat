import { useFonts } from 'expo-font';
import { ActivityIndicator, View } from 'react-native';
import { Fonts } from '@/constants/Fonts';
import { useTheme } from '@/providers/ThemeProvider';

export function FontProvider({ children }: { children: React.ReactNode }) {
  const { theme } = useTheme();
  const [loaded, error] = useFonts(Fonts);

  if (error) console.warn('Font load error', error);
  if (error) return <>{children}</>;
  if (!loaded) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.background }}>
        <ActivityIndicator color={theme.colors.primary} size="large" />
      </View>
    );
  }
  return <>{children}</>;
}
