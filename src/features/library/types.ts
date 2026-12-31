// Normalized library models. Network JSON belongs in sync-model.ts.
export type MarkColor = "pink" | "purple" | "blue" | "green" | "yellow";
export type MarkStyle = "background" | "underline" | "wavy";

export interface TextBlockAnchor {
  block: number;
  text: string;
  start: number;
  end: number;
}

export interface LibraryAnnotation {
  id: string;
  entryId?: string;
  bodyKey?: string;
  quote: string;
  color: MarkColor;
  style: MarkStyle;
  hasHighlight: boolean;
  note?: string;
  anchors: TextBlockAnchor[];
  createdAtSeconds: number;
}

export interface LibraryEntry {
  id: string;
  canonicalUrl: string;
  title: string;
  author: string;
  summary: string;
  coverUrl?: string | null;
  kind: string;
  bodyRevision?: string;
  savedAtSeconds: number;
  updatedAtSeconds: number;
  isRead: boolean;
  isStarred: boolean;
  isArchived: boolean;
}

export interface LibraryQaRound {
  id: string;
  conversationId: string;
  bodyKey: string;
  question: string;
  answer: string;
  sources: { quote: string }[];
  editedAtMicros: number;
}

export interface LibraryVideoWord {
  id: string;
  sourceUrl: string;
  word: string;
  meaning: string;
  anchor: { startMs: number; endMs: number; text: string };
  trackId?: string;
  translation?: string;
  onBoard?: boolean;
}

export interface LibrarySentence {
  trackId?: string;
  kind?: "quote" | "note";
  onBoard?: boolean;
  id: string;
  startMs: number;
  endMs: number;
  text: string;
  sourceUrl: string;
  translation: string;
  note: string;
}

export interface LibraryArticle {
  sentences?: LibrarySentence[];
  videoWords?: LibraryVideoWord[];
  entry: LibraryEntry;
  content: { entryId?: string; bodyKey: string; resultJson: string };
  note?: { entryId?: string; body: string; editedAtMicros: number };
  position?: {
    entryId?: string;
    positionJson: string;
    progress: number;
    updatedAtSeconds?: number;
  };
  marks: LibraryAnnotation[];
  qa?: LibraryQaRound[];
  markdown: string;
  metadata: Record<string, unknown>;
}

export interface LibraryTag {
  id: string;
  name: string;
  createdAtSeconds?: number;
  // Local presentation only; the sync protocol has no color/order settings.
  color?: string;
  order?: number;
}

export interface LibraryFolder extends LibraryTag {
  parentId?: string | null;
}

export interface LibrarySnapshot {
  version: string;
  articles: LibraryArticle[];
  folders: LibraryFolder[];
  tags: LibraryTag[];
  entryFolders: { entryId: string; folderId: string }[];
  entryTags: { entryId: string; tagId: string }[];
}
