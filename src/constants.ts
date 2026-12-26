import type { CoverStyle, FontId, InkId, ThemeMode } from './types';

export interface FontOption {
  id: FontId;
  name: string;
  family: string;
  sample: string;
}

export interface InkOption {
  id: InkId;
  name: string;
  light: string;
  dark: string;
}

export const FONT_OPTIONS: FontOption[] = [
  {
    id: 'lora',
    name: 'Classic Serif',
    family: "'Lora', Georgia, 'Times New Roman', serif",
    sample: 'Warm parchment serif',
  },
  {
    id: 'playfair',
    name: 'Editorial Book',
    family: "'Playfair Display', Georgia, serif",
    sample: 'Storybook display',
  },
  {
    id: 'caveat',
    name: 'Handwritten',
    family: "'Caveat', 'Segoe Script', cursive",
    sample: 'Candlelight script',
  },
  {
    id: 'merriweather',
    name: 'Journal Serif',
    family: "'Merriweather', Georgia, serif",
    sample: 'Steady diary prose',
  },
  {
    id: 'jetbrains',
    name: 'Typewriter',
    family: "'JetBrains Mono', 'Courier New', monospace",
    sample: 'Crisp field notes',
  },
];

export const INK_OPTIONS: InkOption[] = [
  { id: 'espresso', name: 'Espresso', light: '#2C1A0E', dark: '#F2E4D0' },
  { id: 'sepia', name: 'Warm Sepia', light: '#6D4322', dark: '#DDA972' },
  { id: 'mahogany', name: 'Mahogany', light: '#7A2A20', dark: '#E58F80' },
  { id: 'forest', name: 'Moss Ink', light: '#2A4B34', dark: '#8EC49D' },
  { id: 'indigo', name: 'Midnight', light: '#223659', dark: '#93B2E6' },
  { id: 'plum', name: 'Mulberry', light: '#562948', dark: '#D4A1C6' },
  { id: 'ochre', name: 'Amber', light: '#8A5710', dark: '#EAC06F' },
];

export const COVER_OPTIONS: { id: CoverStyle; name: string; swatch: string }[] = [
  { id: 'walnut', name: 'Roasted Walnut', swatch: '#6B4226' },
  { id: 'tan', name: 'Saddle Tan', swatch: '#A67549' },
  { id: 'mahogany', name: 'Mahogany Leather', swatch: '#7A3428' },
  { id: 'sand', name: 'Warm Kraft', swatch: '#C5A27B' },
  { id: 'espresso', name: 'Dark Espresso', swatch: '#3B2316' },
];

export function getFontFamily(fontId: FontId): string {
  return FONT_OPTIONS.find((f) => f.id === fontId)?.family ?? FONT_OPTIONS[0].family;
}

export function getInkHex(inkId: InkId, theme: ThemeMode): string {
  const ink = INK_OPTIONS.find((c) => c.id === inkId) ?? INK_OPTIONS[0];
  return theme === 'dark' ? ink.dark : ink.light;
}
