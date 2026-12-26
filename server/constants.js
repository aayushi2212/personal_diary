export const FONTS = [
  {
    id: 'lora',
    name: 'Classic Serif',
    family: "'Lora', Georgia, 'Times New Roman', serif",
    sample: 'Quiet thoughts on warm parchment',
  },
  {
    id: 'playfair',
    name: 'Editorial Book',
    family: "'Playfair Display', Georgia, serif",
    sample: 'Chapters of every passing day',
  },
  {
    id: 'caveat',
    name: 'Handwritten',
    family: "'Caveat', 'Segoe Script', cursive",
    sample: 'Notes penned by candlelight',
  },
  {
    id: 'merriweather',
    name: 'Journal Serif',
    family: "'Merriweather', Georgia, serif",
    sample: 'Steady words for daily keepsakes',
  },
  {
    id: 'jetbrains',
    name: 'Typewriter',
    family: "'JetBrains Mono', 'Courier New', monospace",
    sample: '19:30 — Recorded in ink & memory',
  },
];

export const INK_COLORS = [
  {
    id: 'espresso',
    name: 'Espresso Ink',
    light: '#2C1A0E',
    dark: '#F2E4D0',
  },
  {
    id: 'sepia',
    name: 'Warm Sepia',
    light: '#6D4322',
    dark: '#DDA972',
  },
  {
    id: 'mahogany',
    name: 'Mahogany Rose',
    light: '#7A2A20',
    dark: '#E58F80',
  },
  {
    id: 'forest',
    name: 'Moss Green',
    light: '#2A4B34',
    dark: '#8EC49D',
  },
  {
    id: 'indigo',
    name: 'Midnight Ink',
    light: '#223659',
    dark: '#93B2E6',
  },
  {
    id: 'plum',
    name: 'Mulberry Ink',
    light: '#562948',
    dark: '#D4A1C6',
  },
  {
    id: 'ochre',
    name: 'Amber Ochre',
    light: '#8A5710',
    dark: '#EAC06F',
  },
];

export const VALID_FONT_IDS = new Set(FONTS.map((f) => f.id));
export const VALID_INK_IDS = new Set(INK_COLORS.map((c) => c.id));
export const RECOVERY_WINDOW_MS = 24 * 60 * 60 * 1000;
