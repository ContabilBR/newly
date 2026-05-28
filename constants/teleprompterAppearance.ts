import { Platform } from 'react-native';

export const FONT_FAMILIES = [
  { label: 'System', value: 'System' },
  { label: 'Serif', value: Platform.OS === 'ios' ? 'Georgia' : 'serif' },
  { label: 'Mono', value: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
];

export const TEXT_COLORS = ['#ffffff', '#f0f0f0', '#ffd700', '#90ee90', '#87ceeb', '#ffb6c1'];
export const BG_COLORS = ['#000000', '#1a1a1a', '#0a0a2e', '#1a0f30', '#0d1b2a', '#1a1a00'];
export const READING_LINE_COLORS = ['#d946ef', '#ec4899', '#ffffff', '#ffd700', '#90ee90', '#87ceeb'];
