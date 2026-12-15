import { View } from 'react-native';
import { useTheme } from '@/providers/ThemeProvider';

export function Divider({ orientation = 'horizontal' }: { orientation?: 'horizontal' | 'vertical' }) {
  const { theme } = useTheme();
  return (
    <View style={{
      backgroundColor: theme.colors.border,
      height: orientation === 'horizontal' ? 1 : '100%',
      width: orientation === 'vertical' ? 1 : '100%',
    }} />
  );
}
