export interface TeleprompterSettings {
  fontSize?: number;
  fontFamily?: string;
  textColor?: string;
  backgroundColor?: string;
  lineHeight?: number;
  horizontalMargin?: number;
  scrollSpeed?: number;
  mirrorHorizontal?: boolean;
  mirrorVertical?: boolean;
  readingLineOpacity?: number;
  readingLinePosition?: number;
  readingLineColor?: string;
}

export interface Script {
  id: string;
  user_id: string;
  title: string;
  content: string;
  language?: string;
  settings?: TeleprompterSettings;
  created_at: string;
  updated_at: string;
}
