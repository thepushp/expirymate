export interface Palette {
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  border: string;
  primary: string;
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
}

export const lightPalette: Palette = {
  background: '#F5F7F4',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF2EF',
  text: '#1B1F1D',
  textMuted: '#556059',
  border: '#DCE2DE',
  primary: '#1F7A4D',
  onPrimary: '#FFFFFF',
  danger: '#B3261E',
  dangerBg: '#FDECEA',
  warning: '#8F5200',
  warningBg: '#FFF0D6',
  ok: '#1B6E45',
  okBg: '#E3F3E9',
  neutral: '#4F5A54',
  neutralBg: '#E9EDEA',
  overlay: 'rgba(0,0,0,0.45)',
};

export const darkPalette: Palette = {
  background: '#0F1311',
  surface: '#1A201D',
  surfaceAlt: '#232B27',
  text: '#EDF1EE',
  textMuted: '#A5B0AA',
  border: '#2E3833',
  primary: '#4CC38A',
  onPrimary: '#06210F',
  danger: '#FF9D94',
  dangerBg: '#3D1A17',
  warning: '#FFB85C',
  warningBg: '#3A2A0A',
  ok: '#76D8A4',
  okBg: '#133423',
  neutral: '#B4BEB8',
  neutralBg: '#252D29',
  overlay: 'rgba(0,0,0,0.65)',
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;
export const MIN_TOUCH = 48;

export const typography = {
  title: { fontSize: 28, fontWeight: '700' as const, lineHeight: 34 },
  heading: { fontSize: 20, fontWeight: '700' as const, lineHeight: 26 },
  subheading: { fontSize: 17, fontWeight: '600' as const, lineHeight: 22 },
  body: { fontSize: 16, fontWeight: '400' as const, lineHeight: 22 },
  caption: { fontSize: 14, fontWeight: '400' as const, lineHeight: 19 },
  label: { fontSize: 14, fontWeight: '600' as const, lineHeight: 19 },
};
