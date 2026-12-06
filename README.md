# MarkTree — Hierarchical Bookmark Manager

MarkTree is a centralized, cross-browser web bookmark manager designed for **Debian 13 (Trixie)**, **MX Linux 25.3**, and the **XFCE 4.20** desktop environment (while working across all Linux desktop environments). It combines Trilium-style hierarchical trees, nested tags, smart folders, and SQLite FTS5 full-text search in a clean 3-panel interface.

This repository includes:
1. **Native GTK3 Desktop Application & `.deb` Package** (`linux-gtk/`) — Python 3 + PyGObject GTK3 desktop application packaged for Debian 13 & MX Linux 25.3.
2. **Interactive Web Workspace** (`src/`, `server/`, `server.ts`) — React + Express + SQLite FTS5 web workspace for live testing, bookmark management, exports, and `.deb` download.

---

## Features

- **3-Panel Workspace**
  - **Panel 1 (Library Tree)**: Create nested folders and categories, browse Trilium-style hierarchical tags (e.g., `#linux/debian`, `#dev/gtk` where selecting `#linux` matches all child tags), create dynamic **Smart Folders** (`ALL`/`ANY` include & exclude tag combinations), and right-click any folder to **Export Folder** (`PDF`, `CSV`, or LibreOffice `.ods`).
  - **Panel 2 (Bookmarks List)**: View bookmarks in horizontal rows or toggle to a horizontal strip view. Left-click empty space to open the **Add Bookmark** menu, or right-click any bookmark to **Add Bookmark**, **Open in Default Browser**, **Open With Browser** (auto-discovers installed `.desktop` browsers on Linux), **Copy Link Address**, **Export Bookmark**, or **Delete**.
  - **Panel 3 (Inspector & Editor)**: View and edit the folder category, bookmark name, clickable URL, browser selector, copy link button, website thumbnail (auto-fetched from OpenGraph/favicon or uploaded locally), hierarchical tags, and description/notes.
- **Full-Text Search (`Ctrl+K`)**: Instant SQLite FTS5 search across bookmark titles, URLs, tags, folder paths, and descriptions.
- **Cross-Browser Import**: Import standard Netscape `bookmarks.html` exports from Firefox, Chromium, Chrome, Brave, or Edge while preserving folder structure.
- **Document Exports**:
  - **CSV (`.csv`)**: UTF-8 spreadsheet export with folder category, title, URL, tags, description, and timestamp.
  - **LibreOffice Calc (`.ods`)**: Spec-compliant OpenDocument Spreadsheet with formatted header and column widths.
  - **Per-Page PDF (`.pdf`)**: Multi-page PDF placing each bookmark on its own individual page with the **Folder Category** header at the top, title, clickable URL, embedded thumbnail, tags, and notes.

---

## Installing the `.deb` Package (Debian 13 / MX Linux 25.3)

Download `marktree_1.0.0_all.deb` from the **Download .deb** button in the web app (or build it from `linux-gtk/`), then install with `apt` so all Debian repository dependencies resolve automatically:

```bash
sudo apt update
sudo apt install ./marktree_1.0.0_all.deb
```

Launch from the XFCE Applications menu (**MarkTree Bookmarks**) or from a terminal:

```bash
marktree
```

### Debian Package Dependencies

All dependencies are available in standard Debian 13 and MX Linux 25.3 repositories:
- `python3 (>= 3.11)`
- `python3-gi`, `python3-gi-cairo`
- `gir1.2-gtk-3.0`, `gir1.2-gdkpixbuf-2.0`, `gir1.2-pango-1.0`
- `xdg-utils`

Local data and thumbnails are stored in `~/.local/share/marktree/` (`bookmarks.db` is created with `0600` permissions).

### Rebuilding the `.deb` from Source

```bash
cd linux-gtk
./build-deb.sh
```

The generated package is written to `linux-gtk/dist/marktree_1.0.0_all.deb`.

---

## Running the Web Workspace Locally

Requirements: **Node.js 22+** (uses built-in `node:sqlite` FTS5).

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

### Scripts

- `npm run dev` — Start the Express API + Vite dev server on port `3000`
- `npm run build` — Build the production frontend bundle into `dist/`
- `npm run lint` — Run TypeScript type-checking (`tsc --noEmit`)
- `npm start` — Start the server via `tsx server.ts`
