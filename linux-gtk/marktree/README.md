MarkTree — Hierarchical Bookmark Manager for Debian 13, MX Linux 25.3 & XFCE 4.20
=================================================================================

MarkTree is a centralized, cross-browser GTK3 bookmark manager backed by a local
SQLite FTS5 database (~/.local/share/marktree/bookmarks.db).

Key Features
------------
- Panel 1: Nested folders, Trilium-style hierarchical tags (#linux/debian),
  dynamic Smart Folders (AND/OR tag combinations), and right-click Export Folder.
- Panel 2: Bookmark list (rows or horizontal strip). Left-click empty space to
  add a bookmark; right-click a bookmark to add, open in a chosen browser,
  copy URL, export bookmark, or delete.
- Panel 3: Editable title, clickable URL, installed browser chooser, clipboard
  copy, website thumbnail fetcher & local image upload, tags, and notes.
- Full-text search (Ctrl+K) via SQLite FTS5.
- Import Netscape bookmarks.html from Firefox, Chromium, Chrome, or Brave.
- Export to CSV (.csv), LibreOffice Calc (.ods), or per-page PDF (.pdf) with
  each bookmark rendered on its own page including folder header and thumbnail.

Install on Debian 13 / MX Linux 25.3
------------------------------------
  sudo apt update
  sudo apt install ./marktree_1.0.0_all.deb

Build .deb from Source
----------------------
  ./build-deb.sh
