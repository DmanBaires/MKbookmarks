export interface Folder {
  id: number;
  parent_id: number | null;
  name: string;
  sort_order: number;
  created_at: string;
  bookmark_count: number;
  path: string;
}

export interface Bookmark {
  id: number;
  folder_id: number;
  folder_path: string;
  title: string;
  url: string;
  description: string;
  thumbnail_url: string;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface SmartFolder {
  id: number;
  name: string;
  include_tags: string[];
  exclude_tags: string[];
  match_mode: 'ALL' | 'ANY';
  created_at: string;
}

export type SelectionFilter =
  | { mode: 'all' }
  | { mode: 'folder'; folderId: number; label: string }
  | { mode: 'tag'; tag: string; label: string }
  | { mode: 'smart'; smartId: number; label: string };

export const LINUX_BROWSERS = [
  { id: 'default', label: 'System Default Browser (xdg-open)', binary: 'xdg-open' },
  { id: 'firefox-esr', label: 'Firefox ESR', binary: 'firefox-esr' },
  { id: 'chromium', label: 'Chromium', binary: 'chromium' },
  { id: 'brave', label: 'Brave Browser', binary: 'brave-browser' },
  { id: 'librewolf', label: 'LibreWolf', binary: 'librewolf' },
  { id: 'vivaldi', label: 'Vivaldi', binary: 'vivaldi' },
  { id: 'falkon', label: 'Falkon (Qt/XFCE)', binary: 'falkon' },
] as const;
