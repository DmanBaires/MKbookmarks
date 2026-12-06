import json
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional


def get_data_dir() -> Path:
    xdg = os.environ.get("XDG_DATA_HOME")
    base = Path(xdg) if xdg else Path.home() / ".local" / "share"
    d = base / "marktree"
    d.mkdir(parents=True, exist_ok=True)
    return d


def get_thumbnails_dir() -> Path:
    d = get_data_dir() / "thumbnails"
    d.mkdir(parents=True, exist_ok=True)
    return d


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")


class BookmarkDatabase:
    """Local SQLite + FTS5 database with hierarchical folders, Trilium-style hierarchical tags, and smart folders."""

    def __init__(self, db_path: Optional[Path] = None):
        self.db_path = db_path or (get_data_dir() / "bookmarks.db")
        self.conn = sqlite3.connect(str(self.db_path))
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("PRAGMA foreign_keys = ON;")
        self._init_schema()
        try:
            os.chmod(self.db_path, 0o600)
        except OSError:
            pass
        self._seed_defaults_if_empty()

    def _init_schema(self) -> None:
        self.conn.executescript(
            """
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
                thumbnail_path TEXT NOT NULL DEFAULT '',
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
            """
        )
        self.conn.commit()

    def _seed_defaults_if_empty(self) -> None:
        row = self.conn.execute("SELECT COUNT(*) AS cnt FROM folders").fetchone()
        if row and row["cnt"] > 0:
            return
        now = utc_now()
        f_linux = self.create_folder("Linux & Desktop", None)
        f_debian = self.create_folder("Debian 13 & MX Linux", f_linux)
        f_xfce = self.create_folder("XFCE 4.20", f_linux)
        f_dev = self.create_folder("GTK & Development", None)
        f_knowledge = self.create_folder("Knowledge Systems", None)

        self.create_bookmark(
            f_debian,
            "Debian 13 Trixie Documentation",
            "https://www.debian.org/releases/trixie/",
            "Official Debian 13 (Trixie) release notes, package guides, and installation manuals.",
            ["linux/debian", "docs/official", "os"],
        )
        self.create_bookmark(
            f_debian,
            "MX Linux 25.3 User Manual",
            "https://mxlinux.org/manuals/",
            "MX Linux documentation, MX Tools guides, and Debian-base configuration tips.",
            ["linux/mx-linux", "linux/debian", "docs/official"],
        )
        self.create_bookmark(
            f_xfce,
            "XFCE 4.20 Desktop Documentation",
            "https://docs.xfce.org/",
            "Panel plugins, xfwm4 window manager shortcuts, Thunar custom actions, and GTK3 theming.",
            ["linux/xfce", "desktop/customization", "docs/official"],
        )
        self.create_bookmark(
            f_dev,
            "PyGObject GTK3 API Reference",
            "https://lazka.github.io/pgi-docs/Gtk-3.0/",
            "Complete Python GTK 3.0 widget documentation for TreeView, Paned, TextView, and Cairo.",
            ["dev/gtk", "dev/python", "docs/api"],
        )
        self.create_bookmark(
            f_knowledge,
            "Trilium Notes Hierarchical Tagging",
            "https://github.com/TriliumNext/Notes",
            "Reference architecture for hierarchical trees, promoted attributes, and full-text knowledge search.",
            ["knowledge/pkm", "architecture/tree"],
        )

        self.create_smart_folder("All Official Docs", ["docs/official"], [], "ALL")
        self.create_smart_folder("Linux & GTK Stack", ["linux", "dev/gtk"], [], "ANY")
        self.conn.commit()
        _ = now

    def _folder_path(self, folder_id: int) -> str:
        parts: List[str] = []
        curr: Optional[int] = folder_id
        seen = set()
        while curr is not None and curr not in seen:
            seen.add(curr)
            row = self.conn.execute(
                "SELECT id, parent_id, name FROM folders WHERE id = ?", (curr,)
            ).fetchone()
            if not row:
                break
            parts.append(row["name"])
            curr = row["parent_id"]
        return " / ".join(reversed(parts))

    def _sync_fts(self, bookmark_id: int) -> None:
        self.conn.execute("DELETE FROM bookmarks_fts WHERE bookmark_id = ?", (bookmark_id,))
        row = self.conn.execute(
            "SELECT id, folder_id, title, url, description FROM bookmarks WHERE id = ?",
            (bookmark_id,),
        ).fetchone()
        if not row:
            return
        tags = self.get_bookmark_tags(bookmark_id)
        folder_path = self._folder_path(row["folder_id"])
        self.conn.execute(
            """
            INSERT INTO bookmarks_fts (bookmark_id, title, url, description, tags, folder_path)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                bookmark_id,
                row["title"],
                row["url"],
                row["description"],
                " ".join(tags),
                folder_path,
            ),
        )

    def get_folders(self) -> List[Dict[str, Any]]:
        rows = self.conn.execute(
            "SELECT id, parent_id, name, sort_order, created_at FROM folders ORDER BY sort_order ASC, name COLLATE NOCASE ASC"
        ).fetchall()
        counts = {
            r["folder_id"]: r["cnt"]
            for r in self.conn.execute(
                "SELECT folder_id, COUNT(*) AS cnt FROM bookmarks GROUP BY folder_id"
            ).fetchall()
        }
        result = []
        for r in rows:
            d = dict(r)
            d["bookmark_count"] = counts.get(r["id"], 0)
            d["path"] = self._folder_path(r["id"])
            result.append(d)
        return result

    def create_folder(self, name: str, parent_id: Optional[int] = None) -> int:
        cur = self.conn.execute(
            "INSERT INTO folders (parent_id, name, sort_order, created_at) VALUES (?, ?, 0, ?)",
            (parent_id, name.strip() or "New Folder", utc_now()),
        )
        self.conn.commit()
        return int(cur.lastrowid)

    def rename_folder(self, folder_id: int, name: str) -> None:
        self.conn.execute(
            "UPDATE folders SET name = ? WHERE id = ?",
            (name.strip() or "Untitled Folder", folder_id),
        )
        for b in self.conn.execute("SELECT id FROM bookmarks WHERE folder_id = ?", (folder_id,)):
            self._sync_fts(b["id"])
        self.conn.commit()

    def delete_folder(self, folder_id: int) -> None:
        self.conn.execute("DELETE FROM folders WHERE id = ?", (folder_id,))
        self.conn.execute(
            "DELETE FROM bookmarks_fts WHERE bookmark_id NOT IN (SELECT id FROM bookmarks)"
        )
        self.conn.commit()

    def get_bookmark_tags(self, bookmark_id: int) -> List[str]:
        rows = self.conn.execute(
            """
            SELECT t.path FROM tags t
            JOIN bookmark_tags bt ON bt.tag_id = t.id
            WHERE bt.bookmark_id = ?
            ORDER BY t.path COLLATE NOCASE ASC
            """,
            (bookmark_id,),
        ).fetchall()
        return [r["path"] for r in rows]

    def set_bookmark_tags(self, bookmark_id: int, tag_paths: List[str]) -> None:
        clean = []
        seen = set()
        for raw in tag_paths:
            t = raw.strip().lstrip("#").strip("/")
            t = "/".join(part.strip() for part in t.split("/") if part.strip())
            if t and t.lower() not in seen:
                seen.add(t.lower())
                clean.append(t)

        self.conn.execute("DELETE FROM bookmark_tags WHERE bookmark_id = ?", (bookmark_id,))
        for path in clean:
            row = self.conn.execute("SELECT id FROM tags WHERE path = ?", (path,)).fetchone()
            if row:
                tag_id = row["id"]
            else:
                cur = self.conn.execute("INSERT INTO tags (path) VALUES (?)", (path,))
                tag_id = cur.lastrowid
            self.conn.execute(
                "INSERT OR IGNORE INTO bookmark_tags (bookmark_id, tag_id) VALUES (?, ?)",
                (bookmark_id, tag_id),
            )
        self.conn.execute(
            "DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM bookmark_tags)"
        )
        self._sync_fts(bookmark_id)
        self.conn.commit()

    def _hydrate_bookmarks(self, rows: List[sqlite3.Row]) -> List[Dict[str, Any]]:
        results = []
        for r in rows:
            d = dict(r)
            d["tags"] = self.get_bookmark_tags(r["id"])
            d["folder_path"] = self._folder_path(r["folder_id"])
            results.append(d)
        return results

    def get_bookmarks_by_folder(self, folder_id: int, include_subfolders: bool = False) -> List[Dict[str, Any]]:
        if not include_subfolders:
            rows = self.conn.execute(
                "SELECT * FROM bookmarks WHERE folder_id = ? ORDER BY title COLLATE NOCASE ASC",
                (folder_id,),
            ).fetchall()
            return self._hydrate_bookmarks(rows)

        ids = [folder_id]
        queue = [folder_id]
        while queue:
            curr = queue.pop(0)
            children = self.conn.execute(
                "SELECT id FROM folders WHERE parent_id = ?", (curr,)
            ).fetchall()
            for c in children:
                ids.append(c["id"])
                queue.append(c["id"])
        placeholders = ",".join("?" for _ in ids)
        rows = self.conn.execute(
            f"SELECT * FROM bookmarks WHERE folder_id IN ({placeholders}) ORDER BY title COLLATE NOCASE ASC",
            ids,
        ).fetchall()
        return self._hydrate_bookmarks(rows)

    def get_all_bookmarks(self) -> List[Dict[str, Any]]:
        rows = self.conn.execute(
            "SELECT * FROM bookmarks ORDER BY title COLLATE NOCASE ASC"
        ).fetchall()
        return self._hydrate_bookmarks(rows)

    def get_bookmark(self, bookmark_id: int) -> Optional[Dict[str, Any]]:
        row = self.conn.execute("SELECT * FROM bookmarks WHERE id = ?", (bookmark_id,)).fetchone()
        if not row:
            return None
        return self._hydrate_bookmarks([row])[0]

    def create_bookmark(
        self,
        folder_id: int,
        title: str,
        url: str,
        description: str = "",
        tags: Optional[List[str]] = None,
        thumbnail_path: str = "",
    ) -> int:
        now = utc_now()
        cur = self.conn.execute(
            """
            INSERT INTO bookmarks (folder_id, title, url, description, thumbnail_path, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                folder_id,
                title.strip() or url.strip(),
                url.strip(),
                description,
                thumbnail_path,
                now,
                now,
            ),
        )
        bid = int(cur.lastrowid)
        if tags:
            self.set_bookmark_tags(bid, tags)
        else:
            self._sync_fts(bid)
            self.conn.commit()
        return bid

    def update_bookmark(
        self,
        bookmark_id: int,
        title: Optional[str] = None,
        url: Optional[str] = None,
        description: Optional[str] = None,
        folder_id: Optional[int] = None,
        thumbnail_path: Optional[str] = None,
        tags: Optional[List[str]] = None,
    ) -> None:
        current = self.get_bookmark(bookmark_id)
        if not current:
            return
        self.conn.execute(
            """
            UPDATE bookmarks
            SET title = ?, url = ?, description = ?, folder_id = ?, thumbnail_path = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                (title if title is not None else current["title"]).strip() or current["url"],
                (url if url is not None else current["url"]).strip(),
                description if description is not None else current["description"],
                folder_id if folder_id is not None else current["folder_id"],
                thumbnail_path if thumbnail_path is not None else current["thumbnail_path"],
                utc_now(),
                bookmark_id,
            ),
        )
        if tags is not None:
            self.set_bookmark_tags(bookmark_id, tags)
        else:
            self._sync_fts(bookmark_id)
            self.conn.commit()

    def delete_bookmark(self, bookmark_id: int) -> None:
        self.conn.execute("DELETE FROM bookmarks WHERE id = ?", (bookmark_id,))
        self.conn.execute("DELETE FROM bookmarks_fts WHERE bookmark_id = ?", (bookmark_id,))
        self.conn.execute(
            "DELETE FROM tags WHERE id NOT IN (SELECT DISTINCT tag_id FROM bookmark_tags)"
        )
        self.conn.commit()

    def get_all_tags(self) -> List[str]:
        rows = self.conn.execute("SELECT path FROM tags ORDER BY path COLLATE NOCASE ASC").fetchall()
        return [r["path"] for r in rows]

    def _tag_matches(self, bookmark_tags: List[str], pattern: str) -> bool:
        p = pattern.strip().lstrip("#").lower()
        for bt in bookmark_tags:
            btl = bt.lower()
            if btl == p or btl.startswith(p + "/"):
                return True
        return False

    def get_bookmarks_by_tag_prefix(self, tag_prefix: str) -> List[Dict[str, Any]]:
        all_b = self.get_all_bookmarks()
        return [b for b in all_b if self._tag_matches(b["tags"], tag_prefix)]

    def search_full_text(self, query: str) -> List[Dict[str, Any]]:
        q = query.strip()
        if not q:
            return self.get_all_bookmarks()
        tokens = [t.replace('"', "") for t in q.split() if t.strip()]
        if not tokens:
            return self.get_all_bookmarks()
        fts_query = " AND ".join(f'"{t}"*' for t in tokens)
        try:
            rows = self.conn.execute(
                """
                SELECT b.* FROM bookmarks b
                JOIN bookmarks_fts f ON f.bookmark_id = b.id
                WHERE bookmarks_fts MATCH ?
                ORDER BY bm25(bookmarks_fts) ASC, b.title COLLATE NOCASE ASC
                """,
                (fts_query,),
            ).fetchall()
            return self._hydrate_bookmarks(rows)
        except sqlite3.OperationalError:
            like = f"%{q}%"
            rows = self.conn.execute(
                """
                SELECT * FROM bookmarks
                WHERE title LIKE ? OR url LIKE ? OR description LIKE ?
                ORDER BY title COLLATE NOCASE ASC
                """,
                (like, like, like),
            ).fetchall()
            return self._hydrate_bookmarks(rows)

    def get_smart_folders(self) -> List[Dict[str, Any]]:
        rows = self.conn.execute(
            "SELECT * FROM smart_folders ORDER BY name COLLATE NOCASE ASC"
        ).fetchall()
        res = []
        for r in rows:
            d = dict(r)
            d["include_tags"] = json.loads(d["include_tags"])
            d["exclude_tags"] = json.loads(d["exclude_tags"])
            res.append(d)
        return res

    def create_smart_folder(
        self,
        name: str,
        include_tags: List[str],
        exclude_tags: Optional[List[str]] = None,
        match_mode: str = "ALL",
    ) -> int:
        cur = self.conn.execute(
            """
            INSERT INTO smart_folders (name, include_tags, exclude_tags, match_mode, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                name.strip() or "Smart Folder",
                json.dumps([t.strip().lstrip("#") for t in include_tags if t.strip()]),
                json.dumps([t.strip().lstrip("#") for t in (exclude_tags or []) if t.strip()]),
                "ANY" if match_mode.upper() == "ANY" else "ALL",
                utc_now(),
            ),
        )
        self.conn.commit()
        return int(cur.lastrowid)

    def delete_smart_folder(self, smart_id: int) -> None:
        self.conn.execute("DELETE FROM smart_folders WHERE id = ?", (smart_id,))
        self.conn.commit()

    def evaluate_smart_folder(self, smart_id: int) -> List[Dict[str, Any]]:
        row = self.conn.execute("SELECT * FROM smart_folders WHERE id = ?", (smart_id,)).fetchone()
        if not row:
            return []
        inc = json.loads(row["include_tags"])
        exc = json.loads(row["exclude_tags"])
        mode = row["match_mode"]
        all_b = self.get_all_bookmarks()
        matched = []
        for b in all_b:
            btags = b["tags"]
            if any(self._tag_matches(btags, ex) for ex in exc):
                continue
            if not inc:
                matched.append(b)
            elif mode == "ANY":
                if any(self._tag_matches(btags, pat) for pat in inc):
                    matched.append(b)
            else:
                if all(self._tag_matches(btags, pat) for pat in inc):
                    matched.append(b)
        return matched
