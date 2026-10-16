import { useColorScheme } from 'react-native';

import { useApp } from '@/features/app/AppProvider';
import { darkPalette, lightPalette, type Palette } from './index';

export function useTheme(): { colors: Palette; isDark: boolean } {
  const system = useColorScheme();
  const { settings } = useApp();
  const isDark = settings.theme === 'system' ? system === 'dark' : settings.theme === 'dark';
  return { colors: isDark ? darkPalette : lightPalette, isDark };
}
