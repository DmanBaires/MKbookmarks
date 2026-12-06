from html.parser import HTMLParser
from pathlib import Path
from typing import List, Optional, Tuple

from .db import BookmarkDatabase


class _NetscapeBookmarksParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.folder_stack: List[str] = []
        self.in_h3 = False
        self.in_a = False
        self.current_h3: List[str] = []
        self.current_a_text: List[str] = []
        self.current_href = ""
        self.pending_folder: Optional[str] = None
        self.items: List[Tuple[List[str], str, str]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        attr_map = dict(attrs)
        if t == "dl":
            if self.pending_folder is not None:
                self.folder_stack.append(self.pending_folder)
                self.pending_folder = None
        elif t == "h3":
            self.in_h3 = True
            self.current_h3 = []
        elif t == "a":
            self.in_a = True
            self.current_a_text = []
            self.current_href = attr_map.get("href") or ""

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "dl":
            if self.folder_stack:
                self.folder_stack.pop()
        elif t == "h3":
            self.in_h3 = False
            name = "".join(self.current_h3).strip()
            if name:
                self.pending_folder = name
        elif t == "a":
            self.in_a = False
            title = "".join(self.current_a_text).strip() or self.current_href
            if self.current_href.startswith(("http://", "https://")):
                self.items.append((list(self.folder_stack), title, self.current_href))

    def handle_data(self, data: str) -> None:
        if self.in_h3:
            self.current_h3.append(data)
        elif self.in_a:
            self.current_a_text.append(data)


def import_netscape_html(db: BookmarkDatabase, html_path: str) -> int:
    text = Path(html_path).read_text(encoding="utf-8", errors="ignore")
    parser = _NetscapeBookmarksParser()
    parser.feed(text)

    folder_cache: dict[tuple[Optional[int], str], int] = {}
    for f in db.get_folders():
        folder_cache[(f["parent_id"], f["name"])] = f["id"]

    root_id = folder_cache.get((None, "Imported Bookmarks"))
    if root_id is None:
        root_id = db.create_folder("Imported Bookmarks", None)
        folder_cache[(None, "Imported Bookmarks")] = root_id

    count = 0
    for path_parts, title, url in parser.items:
        parent_id: Optional[int] = root_id
        for part in path_parts:
            key = (parent_id, part)
            if key not in folder_cache:
                folder_cache[key] = db.create_folder(part, parent_id)
            parent_id = folder_cache[key]
        db.create_bookmark(
            parent_id or root_id,
            title,
            url,
            "Imported from browser bookmarks HTML.",
            ["imported/browser"],
        )
        count += 1
    return count
