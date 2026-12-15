import { Pressable, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/providers/ThemeProvider';

type Props = { name: keyof typeof Ionicons.glyphMap; size?: number; onPress?: () => void; color?: string; style?: ViewStyle };

export function IconButton({ name, size = 22, onPress, color, style }: Props) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      android_ripple={{ color: theme.colors.border, borderless: true }}
      style={({ pressed }) => [{
        width: 44,
        height: 44,
        borderRadius: theme.radius.full,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.6 : 1,
        transform: [{ scale: pressed ? 0.94 : 1 }],
      }, style]}
    >
      <Ionicons name={name} size={size} color={color ?? theme.colors.textPrimary} />
    </Pressable>
  );
}
