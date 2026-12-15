import { Pressable, View, ViewStyle } from 'react-native';
import { useTheme } from '@/providers/ThemeProvider';

type Props = { children: React.ReactNode; onPress?: () => void; style?: ViewStyle; padding?: number };

export function Card({ children, onPress, style, padding = 16 }: Props) {
  const { theme } = useTheme();
  const content = (
    <View style={[{
      backgroundColor: theme.colors.surface,
      borderRadius: theme.radius.lg,
      padding,
      ...theme.shadows.subtle,
    }, style]}>
      {children}
    </View>
  );

  if (!onPress) return content;
  return <Pressable onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.9 : 1 })}>{content}</Pressable>;
}
