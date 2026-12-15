import { Text, TextProps } from 'react-native';
import { typography, TypographyVariant } from '@/constants/Theme';
import { useTheme } from '@/providers/ThemeProvider';

type ColorKey = 'primary' | 'secondary' | 'tertiary' | 'accent' | 'danger' | 'success' | 'warning';
type Props = TextProps & {
  variant?: TypographyVariant;
  color?: ColorKey;
  align?: 'left' | 'right' | 'center' | 'justify';
  children: React.ReactNode;
};

export function AppText({ variant = 'body', color = 'primary', align = 'right', style, children, ...rest }: Props) {
  const { theme } = useTheme();
  const colorMap: Record<ColorKey, string> = {
    primary: theme.colors.textPrimary,
    secondary: theme.colors.textSecondary,
    tertiary: theme.colors.textTertiary,
    accent: theme.colors.accent,
    danger: theme.colors.danger,
    success: theme.colors.success,
    warning: theme.colors.warning,
  };

  return (
    <Text style={[typography[variant], { color: colorMap[color], textAlign: align }, style]} {...rest}>
      {children}
    </Text>
  );
}
