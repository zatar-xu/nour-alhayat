import { useFonts } from 'expo-font';
import { Fonts } from '@/constants/Fonts';

export function FontProvider({ children }: { children: React.ReactNode }) {
  // Never hold the native root behind font loading. A font asset/provider
  // failure must not turn into an apparent cold-start crash or a permanent
  // splash screen; React Native can render with platform fallback fonts.
  useFonts(Fonts);
  return <>{children}</>;
}
