export const HIGHLIGHT_COLORS = ["red", "yellow", "green", "blue", "purple"] as const;

export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

export interface HighlightAnchor {
  /** Rendered plain text of the passage, whitespace collapsed. */
  quote: string;
  /** Up to 40 characters before the quote, whitespace collapsed. */
  prefix: string;
  /** Up to 40 characters after the quote, whitespace collapsed. */
  suffix: string;
  /** Heading path at the moment of creation, outermost first. */
  heading: string[];
  /** Normalized document offset at creation; used only as a hint. */
  offset: number;
  /** Raw Markdown offset snapshot, best effort. */
  fromRaw?: number;
  toRaw?: number;
}

export interface Highlight {
  id: string;
  color: HighlightColor;
  note: string;
  /** Free-form tags for grouping and filtering. */
  tags?: string[];
  /** Pinned highlights sort to the top of the sidebar. */
  pinned?: boolean;
  createdAt: number;
  updatedAt: number;
  anchor: HighlightAnchor;
}

export interface NoteHighlightFile {
  version: 1;
  source: string;
  updatedAt: number;
  highlights: Highlight[];
  /** id -> deletion timestamp (ms). Optional; used by three-way sync merging. */
  tombstones?: Record<string, number>;
}

export interface ResolvedRange {
  from: number;
  to: number;
  score: number;
  method: "exact" | "compact" | "fuzzy";
}

export interface CompressedIndex {
  raw: string;
  norm: string;
  normToRaw: number[];
  rawToNorm: number[];
}

export type UiLanguage = "auto" | "zh" | "en";

export interface MarginSettings {
  language: UiLanguage;
  defaultColor: HighlightColor;
  colors: Record<HighlightColor, string>;
  fillOpacity: number;
  style: "background" | "underline";
  showSelectionToolbar: boolean;
  toolbarLayout: "horizontal" | "vertical";
  autoOpenSidebar: boolean;
  rememberPosition: boolean;
  continuousHighlight: boolean;
  sidebarDensity: "comfortable" | "compact";
  sidebarFontSize: "small" | "normal" | "large";
  keepDeletedNotes: boolean;
  storageFolder: string;
  exportFolder: string;
  includeNoteInExport: boolean;
  openExportAfterCreate: boolean;
}

export const DEFAULT_SETTINGS: MarginSettings = {
  language: "auto",
  defaultColor: "red",
  colors: {
    red: "#f2555a",
    yellow: "#e9b949",
    green: "#35b56f",
    blue: "#4c8dff",
    purple: "#a76bdd",
  },
  fillOpacity: 0.3,
  style: "background",
  showSelectionToolbar: true,
  toolbarLayout: "horizontal",
  autoOpenSidebar: false,
  rememberPosition: true,
  continuousHighlight: false,
  sidebarDensity: "comfortable",
  sidebarFontSize: "normal",
  keepDeletedNotes: true,
  storageFolder: "reading-margin",
  exportFolder: "阅读边注",
  includeNoteInExport: true,
  openExportAfterCreate: true,
};

export interface PositionRecord {
  ratio: number;
  updatedAt: number;
}

export interface ProgressFile {
  version: 1;
  notes: Record<string, PositionRecord>;
}

/** One reading position, stored in its own file per note. */
export interface PositionFile extends PositionRecord {
  version: 1;
  source: string;
}

export interface VaultHighlightEntry {
  source: string;
  highlight: Highlight;
}