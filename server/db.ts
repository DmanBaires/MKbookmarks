import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface FolderRow {
  id: number;
  parent_id: number | null;
  name: string;
  sort_order: number;
  created_at: string;
  bookmark_count: number;
  path: string;
}

export interface BookmarkRow {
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

export interface SmartFolderRow {
  id: number;
  name: string;
  include_tags: string[];
  exclude_tags: string[];
  match_mode: 'ALL' | 'ANY';
  created_at: string;
}

function nowIso(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

export class MarkTreeDatabase {
  private db: DatabaseSync;

  constructor(dbFilePath?: string) {
    const dataDir = path.resolve(process.cwd(), 'data');
    fs.mkdirSync(dataDir, { recursive: true });
    const target = dbFilePath ?? path.join(dataDir, 'marktree.db');
    this.db = new DatabaseSync(target);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
    this.seedDefaultsIfEmpty();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS folders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        parent_id INTEGER REFERENCES folders(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS bookmarks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        url TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        thumbnail_url TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tags (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        path TEXT NOT NULL UNIQUE
      );

      CREATE TABLE IF NOT EXISTS bookmark_tags (
        bookmark_id INTEGER NOT NULL REFERENCES bookmarks(id) ON DELETE CASCADE,
        tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
        PRIMARY KEY (bookmark_id, tag_id)
      );

      CREATE TABLE IF NOT EXISTS smart_folders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        include_tags TEXT NOT NULL DEFAULT '[]',
        exclude_tags TEXT NOT NULL DEFAULT '[]',
        match_mode TEXT NOT NULL DEFAULT 'ALL',
        created_at TEXT NOT NULL
      );

      CREATE VIRTUAL TABLE IF NOT EXISTS bookmarks_fts USING fts5(
        bookmark_id UNINDEXED,
        title,
        url,
        description,
        tags,
        folder_path
      );
    `);
  }

  private seedDefaultsIfEmpty(): void {
    const cnt = this.db.prepare('SELECT COUNT(*) AS cnt FROM folders').get() as { cnt: number };
    if (cnt && cnt.cnt > 0) return;

    const fLinux = this.createFolder('Linux & Desktop', null);
    const fDebian = this.createFolder('Debian 13 & MX Linux', fLinux);
    const fXfce = this.createFolder('XFCE 4.20', fLinux);
    const fGtk = this.createFolder('GTK & Toolkits', null);
    const fKnowledge = this.createFolder('Knowledge Systems', null);

    this.createBookmark({
      folderId: fDebian,
      title: 'Debian 13 Trixie Release & Manuals',
      url: 'https://www.debian.org/releases/trixie/',
      description:
        'Official Debian 13 (Trixie) release documentation, APT package index, and desktop packaging references for dpkg-deb.',
      tags: ['linux/debian', 'docs/official', 'packaging/deb'],
      thumbnailUrl: '/src/assets/images/thumb_debian_docs_1796535876523.jpg',
    });

    this.createBookmark({
      folderId: fDebian,
      title: 'MX Linux 25.3 User Guide & Tools',
      url: 'https://mxlinux.org/manuals/',
      description:
        'MX Linux 25.3 desktop guide covering MX Package Installer, Snapshot utility, and XFCE workflow tweaks on Debian 13 base.',
      tags: ['linux/mx-linux', 'linux/debian', 'docs/official'],
      thumbnailUrl: '/src/assets/images/thumb_debian_docs_1796535876523.jpg',
    });

    this.createBookmark({
      folderId: fXfce,
      title: 'XFCE 4.20 Desktop Environment Docs',
      url: 'https://docs.xfce.org/',
      description:
        'Panel configuration, Thunar file manager custom actions, Greybird GTK3 styling, and Wayland/X11 session settings in XFCE 4.20.',
      tags: ['linux/xfce', 'desktop/theming', 'docs/official'],
      thumbnailUrl: '/src/assets/images/thumb_xfce_desktop_1796535876723.jpg',
    });

    this.createBookmark({
      folderId: fGtk,
      title: 'PyGObject GTK 3.0 Widget Reference',
      url: 'https://lazka.github.io/pgi-docs/Gtk-3.0/',
      description:
        'API reference for Gtk.Paned, Gtk.TreeView, Gtk.FlowBox, Gtk.TextView, and PangoCairo PDF export surfaces in Python 3.',
      tags: ['dev/gtk', 'dev/python', 'docs/api'],
      thumbnailUrl: '/src/assets/images/thumb_gtk_toolkit_1796535876918.jpg',
    });

    this.createBookmark({
      folderId: fKnowledge,
      title: 'Trilium Notes Hierarchical Tree Model',
      url: 'https://github.com/TriliumNext/Notes',
      description:
        'Reference inspiration for hierarchical attribute trees, inherited tag queries, and instant SQLite FTS5 full-text filtering.',
      tags: ['knowledge/pkm', 'architecture/tree', 'dev/sqlite'],
      thumbnailUrl: '/src/assets/images/thumb_trilium_notes_1796535876818.jpg',
    });

    this.createSmartFolder({
      name: 'Official Linux Docs',
      includeTags: ['linux', 'docs/official'],
      excludeTags: [],
      matchMode: 'ALL',
    });

    this.createSmartFolder({
      name: 'GTK & Knowledge Stack',
      includeTags: ['dev/gtk', 'knowledge'],
      excludeTags: [],
      matchMode: 'ANY',
    });
  }

  private getFolderPath(folderId: number): string {
    const parts: string[] = [];
    let curr: number | null = folderId;
    const seen = new Set<number>();
    while (curr !== null && !seen.has(curr)) {
      seen.add(curr);
      const row = this.db
        .prepare('SELECT id, parent_id, name FROM folders WHERE id = ?')
        .get(curr) as { id: number; parent_id: number | null; name: string } | undefined;
      if (!row) break;
      parts.push(row.name);
      curr = row.parent_id;
    }
    return parts.reverse().join(' / ');
  }

  private getBookmarkTags(bookmarkId: number): string[] {
    const rows = this.db
      .prepare(
        `SELECT t.path FROM tags t
         JOIN bookmark_tags bt ON bt.tag_id = t.id
         WHERE bt.bookmark_id = ?
         ORDER BY t.path COLLATE NOCASE ASC`,
      )
      .all(bookmarkId) as Array<{ path: string }>;
    return rows.map((r) => r.path);
  }

  private setBookmarkTags(bookmarkId: number, rawTags: string[]): void {
    const clean: string[] = [];
    const seen = new Set<string>();
    for (const raw of rawTags) {
      const normalized = raw
        .trim()
        .replace(/^#+/, '')
        .split('/')
        .map((p) => p.trim())
        .filter(Boolean)
        .join('/');
      if (normalized && !seen.has(normalized.toLowerCase())) {
        seen.add(normalized.toLowerCase());
        clean.push(normalized);
      }
    }

    this.db.prepare('DELETE FROM bookmark_tags WHERE bookmark_id = ?').run(bookmarkId);
    for (const tagPath of clean) {
      let existing = this.db
        .prepare('SELECT id FROM tags WHERE path = ?')
        .get(tagPath) as { id: number } | undefined;
      if (!existing) {
        const res = this.db.prepare('INSERT INTO tags (path) VALUES (?)').run(tagPath);
        existing = { id: Number(res.lastInsertRowid) };
      }
      this.db
        .prepare('INSERT OR IGNORE INTO bookmark_tags (bookmark_id, tag_id) VALUES (?, ?)')
        .run(bookmarkId, existing.id);
    }
    this.db.exec('DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM bookmark_tags)');
  }

  private syncFts(bookmarkId: number): void {
    this.db.prepare('DELETE FROM bookmarks_fts WHERE bookmark_id = ?').run(bookmarkId);
    const row = this.db
      .prepare('SELECT id, folder_id, title, url, description FROM bookmarks WHERE id = ?')
      .get(bookmarkId) as
      | { id: number; folder_id: number; title: string; url: string; description: string }
      | undefined;
    if (!row) return;
    const tags = this.getBookmarkTags(bookmarkId);
    const folderPath = this.getFolderPath(row.folder_id);
    this.db
      .prepare(
        `INSERT INTO bookmarks_fts (bookmark_id, title, url, description, tags, folder_path)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(bookmarkId, row.title, row.url, row.description, tags.join(' '), folderPath);
  }

  private hydrate(rows: Array<Record<string, unknown>>): BookmarkRow[] {
    return rows.map((r) => {
      const id = Number(r.id);
      const folderId = Number(r.folder_id);
      return {
        id,
        folder_id: folderId,
        folder_path: this.getFolderPath(folderId),
        title: String(r.title ?? ''),
        url: String(r.url ?? ''),
        description: String(r.description ?? ''),
        thumbnail_url: String(r.thumbnail_url ?? ''),
        tags: this.getBookmarkTags(id),
        created_at: String(r.created_at ?? ''),
        updated_at: String(r.updated_at ?? ''),
      };
    });
  }

  getFolders(): FolderRow[] {
    const rows = this.db
      .prepare(
        'SELECT id, parent_id, name, sort_order, created_at FROM folders ORDER BY sort_order ASC, name COLLATE NOCASE ASC',
      )
      .all() as Array<{
      id: number;
      parent_id: number | null;
      name: string;
      sort_order: number;
      created_at: string;
    }>;

    const countRows = this.db
      .prepare('SELECT folder_id, COUNT(*) AS cnt FROM bookmarks GROUP BY folder_id')
      .all() as Array<{ folder_id: number; cnt: number }>;
    const counts = new Map<number, number>(countRows.map((c) => [c.folder_id, c.cnt]));

    return rows.map((r) => ({
      ...r,
      bookmark_count: counts.get(r.id) ?? 0,
      path: this.getFolderPath(r.id),
    }));
  }

  createFolder(name: string, parentId: number | null = null): number {
    const res = this.db
      .prepare('INSERT INTO folders (parent_id, name, sort_order, created_at) VALUES (?, ?, 0, ?)')
      .run(parentId, name.trim() || 'New Folder', nowIso());
    return Number(res.lastInsertRowid);
  }

  renameFolder(id: number, name: string): void {
    this.db
      .prepare('UPDATE folders SET name = ? WHERE id = ?')
      .run(name.trim() || 'Untitled Folder', id);
    const affected = this.db
      .prepare('SELECT id FROM bookmarks WHERE folder_id = ?')
      .all(id) as Array<{ id: number }>;
    for (const b of affected) {
      this.syncFts(b.id);
    }
  }

  deleteFolder(id: number): void {
    this.db.prepare('DELETE FROM folders WHERE id = ?').run(id);
    this.db.exec('DELETE FROM bookmarks_fts WHERE bookmark_id NOT IN (SELECT id FROM bookmarks)');
    this.db.exec('DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM bookmark_tags)');
  }

  getAllBookmarks(): BookmarkRow[] {
    const rows = this.db
      .prepare('SELECT * FROM bookmarks ORDER BY title COLLATE NOCASE ASC')
      .all() as Array<Record<string, unknown>>;
    return this.hydrate(rows);
  }

  getBookmarksByFolder(folderId: number): BookmarkRow[] {
    const rows = this.db
      .prepare('SELECT * FROM bookmarks WHERE folder_id = ? ORDER BY title COLLATE NOCASE ASC')
      .all(folderId) as Array<Record<string, unknown>>;
    return this.hydrate(rows);
  }

  getBookmarksByFolderTree(folderId: number): BookmarkRow[] {
    const ids: number[] = [folderId];
    const queue: number[] = [folderId];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      const children = this.db
        .prepare('SELECT id FROM folders WHERE parent_id = ?')
        .all(curr) as Array<{ id: number }>;
      for (const c of children) {
        ids.push(c.id);
        queue.push(c.id);
      }
    }
    const placeholders = ids.map(() => '?').join(',');
    const rows = this.db
      .prepare(`SELECT * FROM bookmarks WHERE folder_id IN (${placeholders}) ORDER BY title COLLATE NOCASE ASC`)
      .all(...ids) as Array<Record<string, unknown>>;
    return this.hydrate(rows);
  }

  getBookmark(id: number): BookmarkRow | null {
    const row = this.db.prepare('SELECT * FROM bookmarks WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    return this.hydrate([row])[0];
  }

  createBookmark(input: {
    folderId: number;
    title: string;
    url: string;
    description?: string;
    tags?: string[];
    thumbnailUrl?: string;
  }): number {
    const ts = nowIso();
    const res = this.db
      .prepare(
        `INSERT INTO bookmarks (folder_id, title, url, description, thumbnail_url, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.folderId,
        input.title.trim() || input.url.trim(),
        input.url.trim(),
        input.description ?? '',
        input.thumbnailUrl ?? '',
        ts,
        ts,
      );
    const bid = Number(res.lastInsertRowid);
    if (input.tags?.length) {
      this.setBookmarkTags(bid, input.tags);
    }
    this.syncFts(bid);
    return bid;
  }

  updateBookmark(
    id: number,
    patch: {
      folderId?: number;
      title?: string;
      url?: string;
      description?: string;
      thumbnailUrl?: string;
      tags?: string[];
    },
  ): BookmarkRow | null {
    const curr = this.getBookmark(id);
    if (!curr) return null;
    this.db
      .prepare(
        `UPDATE bookmarks
         SET folder_id = ?, title = ?, url = ?, description = ?, thumbnail_url = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        patch.folderId ?? curr.folder_id,
        (patch.title ?? curr.title).trim() || curr.url,
        (patch.url ?? curr.url).trim(),
        patch.description ?? curr.description,
        patch.thumbnailUrl ?? curr.thumbnail_url,
        nowIso(),
        id,
      );
    if (patch.tags !== undefined) {
      this.setBookmarkTags(id, patch.tags);
    }
    this.syncFts(id);
    return this.getBookmark(id);
  }

  deleteBookmark(id: number): void {
    this.db.prepare('DELETE FROM bookmarks WHERE id = ?').run(id);
    this.db.prepare('DELETE FROM bookmarks_fts WHERE bookmark_id = ?').run(id);
    this.db.exec('DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM bookmark_tags)');
  }

  getAllTags(): string[] {
    const rows = this.db
      .prepare('SELECT path FROM tags ORDER BY path COLLATE NOCASE ASC')
      .all() as Array<{ path: string }>;
    return rows.map((r) => r.path);
  }

  private tagMatches(bookmarkTags: string[], pattern: string): boolean {
    const p = pattern.trim().replace(/^#+/, '').toLowerCase();
    return bookmarkTags.some((t) => {
      const tl = t.toLowerCase();
      return tl === p || tl.startsWith(`${p}/`);
    });
  }

  getBookmarksByTagPrefix(prefix: string): BookmarkRow[] {
    return this.getAllBookmarks().filter((b) => this.tagMatches(b.tags, prefix));
  }

  searchFullText(query: string): BookmarkRow[] {
    const q = query.trim();
    if (!q) return this.getAllBookmarks();
    const tokens = q
      .split(/\s+/)
      .map((t) => t.replace(/"/g, ''))
      .filter(Boolean);
    if (!tokens.length) return this.getAllBookmarks();
    const ftsExpr = tokens.map((t) => `"${t}"*`).join(' AND ');
    try {
      const rows = this.db
        .prepare(
          `SELECT b.* FROM bookmarks b
           JOIN bookmarks_fts f ON f.bookmark_id = b.id
           WHERE bookmarks_fts MATCH ?
           ORDER BY bm25(bookmarks_fts) ASC, b.title COLLATE NOCASE ASC`,
        )
        .all(ftsExpr) as Array<Record<string, unknown>>;
      return this.hydrate(rows);
    } catch {
      const like = `%${q}%`;
      const rows = this.db
        .prepare(
          `SELECT * FROM bookmarks
           WHERE title LIKE ? OR url LIKE ? OR description LIKE ?
           ORDER BY title COLLATE NOCASE ASC`,
        )
        .all(like, like, like) as Array<Record<string, unknown>>;
      return this.hydrate(rows);
    }
  }

  getSmartFolders(): SmartFolderRow[] {
    const rows = this.db
      .prepare('SELECT * FROM smart_folders ORDER BY name COLLATE NOCASE ASC')
      .all() as Array<{
      id: number;
      name: string;
      include_tags: string;
      exclude_tags: string;
      match_mode: string;
      created_at: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      include_tags: JSON.parse(r.include_tags),
      exclude_tags: JSON.parse(r.exclude_tags),
      match_mode: r.match_mode === 'ANY' ? 'ANY' : 'ALL',
      created_at: r.created_at,
    }));
  }

  createSmartFolder(input: {
    name: string;
    includeTags: string[];
    excludeTags?: string[];
    matchMode?: 'ALL' | 'ANY';
  }): number {
    const inc = input.includeTags.map((t) => t.trim().replace(/^#+/, '')).filter(Boolean);
    const exc = (input.excludeTags ?? []).map((t) => t.trim().replace(/^#+/, '')).filter(Boolean);
    const mode = input.matchMode === 'ANY' ? 'ANY' : 'ALL';
    const res = this.db
      .prepare(
        `INSERT INTO smart_folders (name, include_tags, exclude_tags, match_mode, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(
        input.name.trim() || 'Smart Folder',
        JSON.stringify(inc),
        JSON.stringify(exc),
        mode,
        nowIso(),
      );
    return Number(res.lastInsertRowid);
  }

  deleteSmartFolder(id: number): void {
    this.db.prepare('DELETE FROM smart_folders WHERE id = ?').run(id);
  }

  evaluateSmartFolder(id: number): BookmarkRow[] {
    const row = this.db.prepare('SELECT * FROM smart_folders WHERE id = ?').get(id) as
      | {
          include_tags: string;
          exclude_tags: string;
          match_mode: string;
        }
      | undefined;
    if (!row) return [];
    const inc: string[] = JSON.parse(row.include_tags);
    const exc: string[] = JSON.parse(row.exclude_tags);
    const mode = row.match_mode === 'ANY' ? 'ANY' : 'ALL';

    return this.getAllBookmarks().filter((b) => {
      if (exc.some((ex) => this.tagMatches(b.tags, ex))) return false;
      if (inc.length === 0) return true;
      return mode === 'ANY'
        ? inc.some((pat) => this.tagMatches(b.tags, pat))
        : inc.every((pat) => this.tagMatches(b.tags, pat));
    });
  }
}
