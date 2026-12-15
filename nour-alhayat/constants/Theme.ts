export type ThemeMode = 'light' | 'dark' | 'system';
export type TypographyVariant = 'display' | 'heading' | 'title' | 'bodyLarge' | 'body' | 'bodySmall' | 'caption' | 'button';

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, '2xl': 32, '3xl': 48, '4xl': 64 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 24, '2xl': 32, full: 9999 } as const;
export const shadows = {
  none: {},
  subtle: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 2, elevation: 1 },
  medium: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 8, elevation: 3 },
  strong: { shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.12, shadowRadius: 16, elevation: 6 },
} as const;

export const lightTheme = {
  background: '#F8F6F0', surface: '#FFFFFF', surfaceElevated: '#FDFCF9',
  textPrimary: '#1C1B1F', textSecondary: '#5F5B54', textTertiary: '#9B9589',
  border: '#E5E0D5', primary: '#2C5F5D', primaryPressed: '#1F4442',
  accent: '#C9A96E', danger: '#B5443D', success: '#4A7C59', warning: '#C28A3C',
  overlay: 'rgba(0,0,0,0.4)',
};

export const darkTheme = {
  background: '#0F0E0C', surface: '#1A1815', surfaceElevated: '#252220',
  textPrimary: '#F2EDE3', textSecondary: '#B8B0A0', textTertiary: '#736C60',
  border: '#2F2B26', primary: '#7BAFA8', primaryPressed: '#9DC3BD',
  accent: '#D4B87D', danger: '#E07B70', success: '#7BAF8F', warning: '#D9A860',
  overlay: 'rgba(0,0,0,0.7)',
};

export type ColorScheme = typeof lightTheme;
export type Theme = {
  colors: ColorScheme;
  spacing: typeof spacing;
  radius: typeof radius;
  shadows: typeof shadows;
};

export const typography = {
  display: { fontFamily: 'Cairo-Bold', fontSize: 36, lineHeight: 44 },
  heading: { fontFamily: 'Cairo-SemiBold', fontSize: 28, lineHeight: 36 },
  title: { fontFamily: 'Cairo-SemiBold', fontSize: 20, lineHeight: 28 },
  bodyLarge: { fontFamily: 'NotoNaskh-Regular', fontSize: 20, lineHeight: 32 },
  body: { fontFamily: 'NotoNaskh-Regular', fontSize: 16, lineHeight: 26 },
  bodySmall: { fontFamily: 'NotoNaskh-Regular', fontSize: 14, lineHeight: 22 },
  caption: { fontFamily: 'Cairo-Regular', fontSize: 12, lineHeight: 16 },
  button: { fontFamily: 'Cairo-SemiBold', fontSize: 16, lineHeight: 24 },
} as const;

export const animation = {
  duration: { fast: 150, normal: 300, slow: 500 },
  easing: { easeInOut: [0.4, 0, 0.2, 1] },
} as const;
