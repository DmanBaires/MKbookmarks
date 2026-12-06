#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC_DIR="$ROOT_DIR/marktree"
STAGE_DIR="$ROOT_DIR/build/marktree_1.0.0_all"
OUT_DIR="$ROOT_DIR/dist"

rm -rf "$STAGE_DIR"
mkdir -p "$STAGE_DIR/DEBIAN" \
         "$STAGE_DIR/usr/bin" \
         "$STAGE_DIR/usr/share/marktree/marktree_app" \
         "$STAGE_DIR/usr/share/applications" \
         "$STAGE_DIR/usr/share/icons/hicolor/scalable/apps" \
         "$STAGE_DIR/usr/share/doc/marktree" \
         "$OUT_DIR"

install -m 0755 "$SRC_DIR/bin/marktree" "$STAGE_DIR/usr/bin/marktree"
install -m 0644 "$SRC_DIR/marktree_app/"*.py "$STAGE_DIR/usr/share/marktree/marktree_app/"
install -m 0644 "$SRC_DIR/data/marktree.desktop" "$STAGE_DIR/usr/share/applications/marktree.desktop"
install -m 0644 "$SRC_DIR/data/marktree.svg" "$STAGE_DIR/usr/share/icons/hicolor/scalable/apps/marktree.svg"
install -m 0644 "$SRC_DIR/debian/copyright" "$STAGE_DIR/usr/share/doc/marktree/copyright"
install -m 0644 "$SRC_DIR/README.md" "$STAGE_DIR/usr/share/doc/marktree/README.md"

cat > "$STAGE_DIR/DEBIAN/control" <<'EOF'
Package: marktree
Version: 1.0.0-3
Section: utils
Priority: optional
Architecture: all
Depends: python3 (>= 3.11), python3-gi, python3-gi-cairo, gir1.2-gtk-3.0, gir1.2-gdkpixbuf-2.0, gir1.2-pango-1.0, xdg-utils
Recommends: firefox-esr | chromium | www-browser, libreoffice-calc
Maintainer: MarkTree Maintainers <maintainers@marktree.local>
Description: Hierarchical GTK3 bookmark manager for XFCE 4.20 and Debian 13
 Centralized cross-browser bookmark manager with SQLite FTS5 full-text search,
 nested folders, hierarchical tags, smart folders, browser chooser, thumbnail
 fetch/upload, and CSV, LibreOffice Calc (.ods), and per-page PDF exports.
EOF

cat > "$STAGE_DIR/DEBIAN/postinst" <<'EOF'
#!/bin/sh
set -e
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database -q /usr/share/applications || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -q -t -f /usr/share/icons/hicolor || true
fi
exit 0
EOF
chmod 0755 "$STAGE_DIR/DEBIAN/postinst"

dpkg-deb --root-owner-group --build "$STAGE_DIR" "$OUT_DIR/marktree_1.0.0_all.deb"
echo "Built $OUT_DIR/marktree_1.0.0_all.deb"
