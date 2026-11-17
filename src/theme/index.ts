export interface Palette {
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  border: string;
  primary: string;
  /** A very light tint of the primary colour, for selected states and quiet highlights. */
  primarySoft: string;
  onPrimary: string;
  danger: string;
  dangerBg: string;
  warning: string;
  warningBg: string;
  ok: string;
  okBg: string;
  neutral: string;
  neutralBg: string;
  overlay: string;
  /** Shadow colour; the only place pure black is allowed besides the camera backdrop. */
  shadow: string;
  /** Backdrop behind the live camera preview. */
  camera: string;
}

export const lightPalette: Palette = {
  background: '#FAF9F6',
  surface: '#FFFFFF',
  surfaceAlt: '#F3F2EE',
  text: '#1D2320',
  textMuted: '#656C67',
  border: '#ECEAE4',
  primary: '#1B7A45',
  primarySoft: '#E6F2EA',
  onPrimary: '#FFFFFF',
  danger: '#B3403A',
  dangerBg: '#FAEDEC',
  warning: '#9C5A08',
  warningBg: '#FBF1DD',
  ok: '#2A7549',
  okBg: '#EAF3ED',
  neutral: '#656C67',
  neutralBg: '#F0EFEA',
  overlay: 'rgba(20,24,22,0.40)',
  shadow: '#000000',
  camera: '#000000',
};

export const darkPalette: Palette = {
  background: '#101412',
  surface: '#181D1A',
  surfaceAlt: '#202622',
  text: '#ECEFEC',
  textMuted: '#9AA39D',
  border: '#262D29',
  primary: '#5BC98A',
  primarySoft: '#1B2B22',
  onPrimary: '#06210F',
  danger: '#F29A94',
  dangerBg: '#33201F',
  warning: '#EDB35A',
  warningBg: '#332712',
  ok: '#7BD3A0',
  okBg: '#16291F',
  neutral: '#9AA39D',
  neutralBg: '#222824',
  overlay: 'rgba(0,0,0,0.60)',
  shadow: '#000000',
  camera: '#000000',
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 } as const;
export const MIN_TOUCH = 48;

export const typography = {
  display: { fontSize: 28, fontWeight: '700' as const, lineHeight: 34, letterSpacing: -0.4 },
  title: { fontSize: 24, fontWeight: '700' as const, lineHeight: 30, letterSpacing: -0.3 },
  heading: { fontSize: 18, fontWeight: '600' as const, lineHeight: 24 },
  subheading: { fontSize: 16, fontWeight: '600' as const, lineHeight: 22 },
  body: { fontSize: 16, fontWeight: '400' as const, lineHeight: 22 },
  caption: { fontSize: 14, fontWeight: '400' as const, lineHeight: 19 },
  label: { fontSize: 14, fontWeight: '600' as const, lineHeight: 19 },
};
