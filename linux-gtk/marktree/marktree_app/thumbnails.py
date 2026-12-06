import hashlib
import html
import re
import shutil
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Optional

from .db import get_thumbnails_dir


OG_IMAGE_RE = re.compile(
    r'<meta[^>]+(?:property|name)=["\'](?:og:image|twitter:image)["\'][^>]+content=["\']([^"\']+)["\']',
    re.IGNORECASE,
)
OG_IMAGE_REV_RE = re.compile(
    r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\'](?:og:image|twitter:image)["\']',
    re.IGNORECASE,
)
ICON_RE = re.compile(
    r'<link[^>]+rel=["\'][^"\']*icon[^"\']*["\'][^>]+href=["\']([^"\']+)["\']',
    re.IGNORECASE,
)


def import_local_thumbnail(src_path: str, bookmark_id: int) -> str:
    src = Path(src_path)
    if not src.is_file():
        raise FileNotFoundError(f"Thumbnail file not found: {src_path}")
    ext = src.suffix.lower() if src.suffix else ".png"
    digest = hashlib.sha1(f"{bookmark_id}-{src.name}-{src.stat().st_mtime_ns}".encode()).hexdigest()[:10]
    dest = get_thumbnails_dir() / f"bm_{bookmark_id}_{digest}{ext}"
    if src.resolve() != dest.resolve():
        shutil.copy2(src, dest)
    return str(dest)


def fetch_url_thumbnail(url: str, bookmark_id: int) -> Optional[str]:
    target = url.strip()
    if not target:
        return None
    if "://" not in target:
        target = "https://" + target

    headers = {"User-Agent": "MarkTree-GTK/1.0 (Debian 13 XFCE)"}
    req = urllib.request.Request(target, headers=headers)
    candidate_urls = []

    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            content_type = resp.headers.get("Content-Type", "").lower()
            raw = resp.read(262144)
            if "text/html" in content_type or b"<html" in raw[:512].lower():
                text = raw.decode("utf-8", errors="ignore")
                for pattern in (OG_IMAGE_RE, OG_IMAGE_REV_RE, ICON_RE):
                    m = pattern.search(text)
                    if m:
                        candidate_urls.append(urllib.parse.urljoin(target, html.unescape(m.group(1))))
    except Exception:
        pass

    parsed = urllib.parse.urlparse(target)
    if parsed.scheme and parsed.netloc:
        candidate_urls.append(f"{parsed.scheme}://{parsed.netloc}/favicon.ico")

    for img_url in candidate_urls:
        try:
            img_req = urllib.request.Request(img_url, headers=headers)
            with urllib.request.urlopen(img_req, timeout=8) as img_resp:
                ctype = img_resp.headers.get("Content-Type", "").lower()
                if "text/html" in ctype:
                    continue
                data = img_resp.read(2 * 1024 * 1024)
                if len(data) < 64:
                    continue
                if data.lstrip()[:15].lower().startswith((b"<!doctype", b"<html")):
                    continue
                ext = ".png"
                if "jpeg" in ctype or "jpg" in ctype:
                    ext = ".jpg"
                elif "webp" in ctype:
                    ext = ".webp"
                elif "svg" in ctype:
                    ext = ".svg"
                elif "icon" in ctype or img_url.lower().endswith(".ico"):
                    ext = ".ico"
                digest = hashlib.sha1(img_url.encode()).hexdigest()[:10]
                dest = get_thumbnails_dir() / f"bm_{bookmark_id}_{digest}{ext}"
                dest.write_bytes(data)
                return str(dest)
        except Exception:
            continue
    return None
