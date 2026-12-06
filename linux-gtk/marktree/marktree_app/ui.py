import threading
from pathlib import Path
from typing import Any, Dict, List, Optional

import gi

gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
gi.require_version("GdkPixbuf", "2.0")
from gi.repository import Gdk, GdkPixbuf, GLib, Gtk, Pango  # noqa: E402

from .browsers import InstalledBrowser, discover_installed_browsers, open_url  # noqa: E402
from .db import BookmarkDatabase  # noqa: E402
from .exporter import export_csv, export_ods, export_pdf  # noqa: E402
from .importer import import_netscape_html  # noqa: E402
from .thumbnails import fetch_url_thumbnail, import_local_thumbnail  # noqa: E402


class MarkTreeWindow(Gtk.ApplicationWindow):
    """XFCE 4.20 / GTK3 3-Pane Bookmark Manager Window."""

    def __init__(self, app: Gtk.Application):
        super().__init__(application=app, title="MarkTree — Bookmark Manager")
        self.set_default_size(1280, 780)
        self.set_position(Gtk.WindowPosition.CENTER)

        self.db = BookmarkDatabase()
        self.browsers: List[InstalledBrowser] = discover_installed_browsers()
        self.clipboard = Gtk.Clipboard.get(Gdk.SELECTION_CLIPBOARD)

        self.active_mode = "all"  # "folder", "tag", "smart", "search", "all"
        self.active_folder_id: Optional[int] = None
        self.active_tag_prefix: Optional[str] = None
        self.active_smart_id: Optional[int] = None
        self.selected_bookmark: Optional[Dict[str, Any]] = None
        self.current_bookmarks: List[Dict[str, Any]] = []
        self._suppress_editor_signals = False
        self.panel2_strip_mode = False

        self._apply_css()
        self._build_ui()
        self._reload_panel1()
        self._reload_panel2()

    def _apply_css(self) -> None:
        screen = Gdk.Screen.get_default()
        if screen is None:
            return
        provider = Gtk.CssProvider()
        try:
            provider.load_from_data(
                b"""
                .pane-header {
                    padding: 8px 12px;
                    border-bottom: 1px solid #cbd5e1;
                    font-weight: 600;
                }
                .bookmark-card-strip {
                    padding: 10px 14px;
                    border: 1px solid #cbd5e1;
                    border-radius: 6px;
                }
                .folder-banner {
                    padding: 8px 12px;
                    border: 1px solid #cbd5e1;
                    border-radius: 4px;
                }
                """
            )
            Gtk.StyleContext.add_provider_for_screen(
                screen, provider, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION
            )
        except GLib.Error:
            pass

    def _build_ui(self) -> None:
        root = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=0)
        self.add(root)

        # XFCE-friendly Top Toolbar
        toolbar = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        toolbar.set_border_width(8)
        root.pack_start(toolbar, False, False, 0)

        btn_new_folder = Gtk.Button.new_with_label("+ Folder")
        btn_new_folder.connect("clicked", self._on_new_folder)
        toolbar.pack_start(btn_new_folder, False, False, 0)

        btn_new_bm = Gtk.Button.new_with_label("+ Bookmark")
        btn_new_bm.get_style_context().add_class("suggested-action")
        btn_new_bm.connect("clicked", self._on_new_bookmark)
        toolbar.pack_start(btn_new_bm, False, False, 0)

        btn_smart = Gtk.Button.new_with_label("+ Smart Folder")
        btn_smart.connect("clicked", self._on_new_smart_folder)
        toolbar.pack_start(btn_smart, False, False, 0)

        self.search_entry = Gtk.SearchEntry()
        self.search_entry.set_placeholder_text("Full-text search (title, URL, tags, description)...")
        self.search_entry.set_hexpand(True)
        self.search_entry.connect("search-changed", self._on_search_changed)
        toolbar.pack_start(self.search_entry, True, True, 8)

        btn_import = Gtk.Button.new_with_label("Import HTML")
        btn_import.connect("clicked", self._on_import_html)
        toolbar.pack_start(btn_import, False, False, 0)

        export_btn = Gtk.MenuButton(label="Export")
        export_menu = Gtk.Menu()
        for label, cb in [
            ("Export CSV (.csv)", lambda *_: self._on_export("csv")),
            ("Export LibreOffice Calc (.ods)", lambda *_: self._on_export("ods")),
            ("Export Per-Page PDF (.pdf)", lambda *_: self._on_export("pdf")),
        ]:
            item = Gtk.MenuItem(label=label)
            item.connect("activate", cb)
            export_menu.append(item)
        export_menu.show_all()
        export_btn.set_popup(export_menu)
        toolbar.pack_start(export_btn, False, False, 0)

        root.pack_start(Gtk.Separator(orientation=Gtk.Orientation.HORIZONTAL), False, False, 0)

        # 3-Pane Horizontal Split (Panel 1 | Panel 2 | Panel 3)
        self.outer_paned = Gtk.Paned(orientation=Gtk.Orientation.HORIZONTAL)
        self.outer_paned.set_position(270)
        root.pack_start(self.outer_paned, True, True, 0)

        # PANEL 1: Folders, Hierarchical Tags & Smart Folders
        panel1 = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=0)
        panel1.set_size_request(240, -1)
        p1_hdr = Gtk.Label(label="Folders, Tags & Smart Folders", xalign=0)
        p1_hdr.get_style_context().add_class("pane-header")
        panel1.pack_start(p1_hdr, False, False, 0)

        # Columns: kind, obj_id, str_key, display_name, icon_name
        self.tree_store = Gtk.TreeStore(str, int, str, str, str)
        self.tree_view = Gtk.TreeView(model=self.tree_store)
        self.tree_view.set_headers_visible(False)
        self.tree_view.set_activate_on_single_click(True)

        col = Gtk.TreeViewColumn("Tree")
        pix = Gtk.CellRendererPixbuf()
        txt = Gtk.CellRendererText()
        txt.set_property("ellipsize", Pango.EllipsizeMode.END)
        col.pack_start(pix, False)
        col.pack_start(txt, True)
        col.add_attribute(pix, "icon-name", 4)
        col.add_attribute(txt, "text", 3)
        self.tree_view.append_column(col)

        sel1 = self.tree_view.get_selection()
        sel1.connect("changed", self._on_panel1_selection_changed)
        self.tree_view.connect("button-press-event", self._on_panel1_button_press)

        sw1 = Gtk.ScrolledWindow()
        sw1.set_policy(Gtk.PolicyType.AUTOMATIC, Gtk.PolicyType.AUTOMATIC)
        sw1.add(self.tree_view)
        panel1.pack_start(sw1, True, True, 0)
        self.outer_paned.pack1(panel1, False, False)

        # Inner Paned for Panel 2 and Panel 3
        self.inner_paned = Gtk.Paned(orientation=Gtk.Orientation.HORIZONTAL)
        self.inner_paned.set_position(410)
        self.outer_paned.pack2(self.inner_paned, True, False)

        # PANEL 2: Bookmarks List (Horizontal Rows / Horizontal Strip Toggle)
        panel2 = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=0)
        panel2.set_size_request(340, -1)
        p2_bar = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=6)
        p2_bar.get_style_context().add_class("pane-header")
        self.p2_title = Gtk.Label(label="All Bookmarks", xalign=0)
        self.p2_title.set_ellipsize(Pango.EllipsizeMode.END)
        p2_bar.pack_start(self.p2_title, True, True, 0)

        self.btn_toggle_layout = Gtk.ToggleButton(label="Strip View")
        self.btn_toggle_layout.set_tooltip_text("Toggle between vertical list rows and horizontal flow strip")
        self.btn_toggle_layout.connect("toggled", self._on_toggle_panel2_layout)
        p2_bar.pack_end(self.btn_toggle_layout, False, False, 0)
        panel2.pack_start(p2_bar, False, False, 0)

        self.p2_stack = Gtk.Stack()

        # Panel 2 List View (Horizontal rows)
        self.bm_store = Gtk.ListStore(int, str, str, str)
        self.bm_list = Gtk.TreeView(model=self.bm_store)
        self.bm_list.set_headers_visible(True)
        for idx, (title, col_id, w) in enumerate(
            [("Bookmark Name", 1, 180), ("URL", 2, 160), ("Tags", 3, 130)]
        ):
            r = Gtk.CellRendererText()
            r.set_property("ellipsize", Pango.EllipsizeMode.END)
            c = Gtk.TreeViewColumn(title, r, text=col_id)
            c.set_resizable(True)
            c.set_min_width(w)
            self.bm_list.append_column(c)

        self.bm_list.get_selection().connect("changed", self._on_panel2_selection_changed)
        self.bm_list.connect("button-press-event", self._on_panel2_button_press)

        sw2_list = Gtk.ScrolledWindow()
        sw2_list.add(self.bm_list)
        self.p2_stack.add_named(sw2_list, "list")

        # Panel 2 Horizontal Flow Strip View
        self.flow_box = Gtk.FlowBox()
        self.flow_box.set_valign(Gtk.Align.START)
        self.flow_box.set_selection_mode(Gtk.SelectionMode.SINGLE)
        self.flow_box.set_min_children_per_line(1)
        self.flow_box.set_max_children_per_line(4)
        self.flow_box.set_column_spacing(8)
        self.flow_box.set_row_spacing(8)
        self.flow_box.set_border_width(10)
        self.flow_box.add_events(Gdk.EventMask.BUTTON_PRESS_MASK)
        self.flow_box.connect("child-activated", self._on_flow_child_activated)
        self.flow_box.connect("button-press-event", self._on_flow_button_press)

        sw2_flow = Gtk.ScrolledWindow()
        sw2_flow.add(self.flow_box)
        self.p2_stack.add_named(sw2_flow, "strip")

        panel2.pack_start(self.p2_stack, True, True, 0)
        self.inner_paned.pack1(panel2, True, False)

        # PANEL 3: Inspector & Editor
        panel3_sw = Gtk.ScrolledWindow()
        panel3_sw.set_size_request(380, -1)
        panel3_sw.set_policy(Gtk.PolicyType.NEVER, Gtk.PolicyType.AUTOMATIC)
        self.p3_box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12)
        self.p3_box.set_border_width(16)
        panel3_sw.add(self.p3_box)

        self.p3_folder_label = Gtk.Label(label="Select a bookmark", xalign=0)
        self.p3_folder_label.get_style_context().add_class("folder-banner")
        self.p3_box.pack_start(self.p3_folder_label, False, False, 0)

        # Title
        self.p3_box.pack_start(Gtk.Label(label="Bookmark Name", xalign=0), False, False, 0)
        self.entry_title = Gtk.Entry()
        self.p3_box.pack_start(self.entry_title, False, False, 0)

        # URL + Browser Open Controls + Copy
        self.p3_box.pack_start(Gtk.Label(label="Bookmark URL", xalign=0), False, False, 0)
        url_row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=6)
        self.entry_url = Gtk.Entry()
        url_row.pack_start(self.entry_url, True, True, 0)

        self.btn_open_default = Gtk.Button.new_with_label("Open Link")
        self.btn_open_default.connect("clicked", lambda *_: self._open_selected_url(None))
        url_row.pack_start(self.btn_open_default, False, False, 0)

        self.btn_open_with = Gtk.MenuButton(label="Browser ▾")
        self._rebuild_browser_menu_for_button()
        url_row.pack_start(self.btn_open_with, False, False, 0)

        self.btn_copy_url = Gtk.Button.new_with_label("Copy URL")
        self.btn_copy_url.connect("clicked", lambda *_: self._copy_selected_url())
        url_row.pack_start(self.btn_copy_url, False, False, 0)
        self.p3_box.pack_start(url_row, False, False, 0)

        # Clickable LinkButton preview
        self.link_btn = Gtk.LinkButton(uri="https://example.com", label="Open in default system browser")
        self.link_btn.set_halign(Gtk.Align.START)
        self.p3_box.pack_start(self.link_btn, False, False, 0)

        # Thumbnail frame + Fetch / Upload buttons
        self.p3_box.pack_start(Gtk.Label(label="Thumbnail Preview", xalign=0), False, False, 0)
        thumb_frame = Gtk.Frame()
        thumb_frame.set_size_request(320, 190)
        self.thumb_image = Gtk.Image()
        self.thumb_image.set_from_icon_name("image-x-generic", Gtk.IconSize.DIALOG)
        thumb_frame.add(self.thumb_image)
        self.p3_box.pack_start(thumb_frame, False, False, 0)

        thumb_actions = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        self.btn_fetch_thumb = Gtk.Button.new_with_label("Fetch from Website")
        self.btn_fetch_thumb.connect("clicked", self._on_fetch_thumbnail)
        thumb_actions.pack_start(self.btn_fetch_thumb, False, False, 0)

        self.btn_upload_thumb = Gtk.Button.new_with_label("Upload Image...")
        self.btn_upload_thumb.connect("clicked", self._on_upload_thumbnail)
        thumb_actions.pack_start(self.btn_upload_thumb, False, False, 0)

        self.btn_clear_thumb = Gtk.Button.new_with_label("Clear")
        self.btn_clear_thumb.connect("clicked", self._on_clear_thumbnail)
        thumb_actions.pack_start(self.btn_clear_thumb, False, False, 0)
        self.p3_box.pack_start(thumb_actions, False, False, 0)

        # Hierarchical Tags
        self.p3_box.pack_start(
            Gtk.Label(label="Hierarchical Tags (comma-separated, e.g. linux/debian, dev/gtk)", xalign=0),
            False,
            False,
            0,
        )
        self.entry_tags = Gtk.Entry()
        self.p3_box.pack_start(self.entry_tags, False, False, 0)

        # Description / Notes
        self.p3_box.pack_start(Gtk.Label(label="Description & Notes", xalign=0), False, False, 0)
        desc_sw = Gtk.ScrolledWindow()
        desc_sw.set_min_content_height(150)
        desc_sw.set_shadow_type(Gtk.ShadowType.IN)
        self.text_desc = Gtk.TextView()
        self.text_desc.set_wrap_mode(Gtk.WrapMode.WORD_CHAR)
        self.text_desc.set_left_margin(8)
        self.text_desc.set_right_margin(8)
        self.text_desc.set_top_margin(8)
        self.text_desc.set_bottom_margin(8)
        desc_sw.add(self.text_desc)
        self.p3_box.pack_start(desc_sw, True, True, 0)

        # Save / Delete Bar
        action_row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        self.btn_save_bm = Gtk.Button.new_with_label("Save Changes")
        self.btn_save_bm.get_style_context().add_class("suggested-action")
        self.btn_save_bm.connect("clicked", self._on_save_bookmark)
        action_row.pack_start(self.btn_save_bm, False, False, 0)

        self.btn_delete_bm = Gtk.Button.new_with_label("Delete Bookmark")
        self.btn_delete_bm.get_style_context().add_class("destructive-action")
        self.btn_delete_bm.connect("clicked", self._on_delete_bookmark)
        action_row.pack_end(self.btn_delete_bm, False, False, 0)
        self.p3_box.pack_start(action_row, False, False, 0)

        self.inner_paned.pack2(panel3_sw, True, False)

        # Bottom Status Notice Bar
        root.pack_start(Gtk.Separator(orientation=Gtk.Orientation.HORIZONTAL), False, False, 0)
        self.status_label = Gtk.Label(label="Ready · Local SQLite FTS5 Database", xalign=0)
        self.status_label.set_margin_start(12)
        self.status_label.set_margin_end(12)
        self.status_label.set_margin_top(4)
        self.status_label.set_margin_bottom(4)
        root.pack_start(self.status_label, False, False, 0)

        self._set_editor_sensitive(False)

        # Keyboard shortcut Ctrl+K / Ctrl+F focuses search
        accel = Gtk.AccelGroup()
        self.add_accel_group(accel)
        key_k, mod_k = Gtk.accelerator_parse("<Control>k")
        accel.connect(key_k, mod_k, Gtk.AccelFlags.VISIBLE, lambda *_: self.search_entry.grab_focus())

    def _set_status(self, message: str) -> None:
        if hasattr(self, "status_label"):
            self.status_label.set_text(message)

    def _show_error_dialog(self, title: str, message: str) -> None:
        dlg = Gtk.MessageDialog(
            transient_for=self,
            flags=Gtk.DialogFlags.MODAL,
            message_type=Gtk.MessageType.ERROR,
            buttons=Gtk.ButtonsType.OK,
            text=title,
        )
        dlg.format_secondary_text(message)
        dlg.run()
        dlg.destroy()

    def _rebuild_browser_menu_for_button(self) -> None:
        menu = Gtk.Menu()
        default_item = Gtk.MenuItem(label="System Default Browser (xdg-open)")
        default_item.connect("activate", lambda *_: self._open_selected_url(None))
        menu.append(default_item)
        menu.append(Gtk.SeparatorMenuItem())
        for b in self.browsers:
            item = Gtk.MenuItem(label=b.name)
            item.connect("activate", lambda _w, cmd=b.command: self._open_selected_url(cmd))
            menu.append(item)
        menu.show_all()
        self.btn_open_with.set_popup(menu)

    def _reload_panel1(self) -> None:
        self.tree_store.clear()
        self.tree_store.append(None, ["all", 0, "", "All Bookmarks", "bookmark-new"])

        folders_root = self.tree_store.append(None, ["header", 0, "", "Folders", "folder"])
        folders = self.db.get_folders()
        by_parent: Dict[Optional[int], List[Dict[str, Any]]] = {}
        for f in folders:
            by_parent.setdefault(f["parent_id"], []).append(f)

        def add_folder_nodes(parent_iter: Gtk.TreeIter, parent_id: Optional[int]) -> None:
            for f in by_parent.get(parent_id, []):
                label = f"{f['name']} ({f['bookmark_count']})"
                it = self.tree_store.append(parent_iter, ["folder", f["id"], "", label, "folder"])
                add_folder_nodes(it, f["id"])

        add_folder_nodes(folders_root, None)

        smart_root = self.tree_store.append(None, ["header", 0, "", "Smart Folders", "folder-saved-search"])
        for sf in self.db.get_smart_folders():
            self.tree_store.append(smart_root, ["smart", sf["id"], "", sf["name"], "folder-saved-search"])

        tags_root = self.tree_store.append(None, ["header", 0, "", "Hierarchical Tags", "tag"])
        tag_nodes: Dict[str, Gtk.TreeIter] = {}
        for full_path in self.db.get_all_tags():
            parts = full_path.split("/")
            curr_prefix = ""
            parent_it = tags_root
            for part in parts:
                curr_prefix = f"{curr_prefix}/{part}" if curr_prefix else part
                if curr_prefix not in tag_nodes:
                    tag_nodes[curr_prefix] = self.tree_store.append(
                        parent_it, ["tag", 0, curr_prefix, f"#{part}", "tag"]
                    )
                parent_it = tag_nodes[curr_prefix]

        self.tree_view.expand_all()

    def _reload_panel2(self) -> None:
        q = self.search_entry.get_text().strip()
        if q:
            self.current_bookmarks = self.db.search_full_text(q)
            self.p2_title.set_text(f'Search: "{q}" ({len(self.current_bookmarks)})')
        elif self.active_mode == "folder" and self.active_folder_id is not None:
            self.current_bookmarks = self.db.get_bookmarks_by_folder(self.active_folder_id, include_subfolders=False)
            self.p2_title.set_text(f"Folder ({len(self.current_bookmarks)})")
        elif self.active_mode == "tag" and self.active_tag_prefix:
            self.current_bookmarks = self.db.get_bookmarks_by_tag_prefix(self.active_tag_prefix)
            self.p2_title.set_text(f"Tag #{self.active_tag_prefix} ({len(self.current_bookmarks)})")
        elif self.active_mode == "smart" and self.active_smart_id is not None:
            self.current_bookmarks = self.db.evaluate_smart_folder(self.active_smart_id)
            self.p2_title.set_text(f"Smart Folder ({len(self.current_bookmarks)})")
        else:
            self.current_bookmarks = self.db.get_all_bookmarks()
            self.p2_title.set_text(f"All Bookmarks ({len(self.current_bookmarks)})")

        self.bm_store.clear()
        self._flow_bookmark_ids: Dict[Gtk.FlowBoxChild, int] = {}
        for child in self.flow_box.get_children():
            self.flow_box.remove(child)

        for b in self.current_bookmarks:
            tag_str = ", ".join(f"#{t}" for t in b["tags"])
            self.bm_store.append([b["id"], b["title"], b["url"], tag_str])

            card = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=4)
            card.get_style_context().add_class("bookmark-card-strip")
            card.set_size_request(210, -1)
            lbl_t = Gtk.Label(label=b["title"], xalign=0)
            lbl_t.set_ellipsize(Pango.EllipsizeMode.END)
            lbl_u = Gtk.Label(label=b["url"], xalign=0)
            lbl_u.set_ellipsize(Pango.EllipsizeMode.END)
            card.pack_start(lbl_t, False, False, 0)
            card.pack_start(lbl_u, False, False, 0)
            fb_child = Gtk.FlowBoxChild()
            fb_child.add(card)
            self._flow_bookmark_ids[fb_child] = b["id"]
            self.flow_box.add(fb_child)

        self.flow_box.show_all()
        if self.current_bookmarks and self.selected_bookmark is None:
            self.bm_list.get_selection().select_path(Gtk.TreePath.new_first())

    def _on_toggle_panel2_layout(self, btn: Gtk.ToggleButton) -> None:
        self.panel2_strip_mode = btn.get_active()
        self.p2_stack.set_visible_child_name("strip" if self.panel2_strip_mode else "list")

    def _on_search_changed(self, _entry: Gtk.SearchEntry) -> None:
        self._reload_panel2()

    def _on_panel1_selection_changed(self, selection: Gtk.TreeSelection) -> None:
        model, it = selection.get_selected()
        if not it:
            return
        kind = model[it][0]
        obj_id = model[it][1]
        str_key = model[it][2]
        if kind == "header":
            return
        self.active_mode = kind
        self.active_folder_id = obj_id if kind == "folder" else None
        self.active_smart_id = obj_id if kind == "smart" else None
        self.active_tag_prefix = str_key if kind == "tag" else None
        self._reload_panel2()

    def _build_export_submenu(self, items_loader, stem_name: str) -> Gtk.Menu:
        sub = Gtk.Menu()
        for label, fmt in [
            ("Export as Per-Page PDF (.pdf)", "pdf"),
            ("Export as CSV (.csv)", "csv"),
            ("Export as LibreOffice Calc (.ods)", "ods"),
        ]:
            mi = Gtk.MenuItem(label=label)
            mi.connect(
                "activate",
                lambda _w, f=fmt, loader=items_loader, s=stem_name: self._export_items(loader(), f, s),
            )
            sub.append(mi)
        return sub

    def _on_panel1_button_press(self, widget: Gtk.TreeView, event: Gdk.EventButton) -> bool:
        if event.button != 3:
            return False
        if event.window != widget.get_bin_window():
            return False
        hit = widget.get_path_at_pos(int(event.x), int(event.y))
        if not hit:
            return False
        path, _, _, _ = hit
        widget.get_selection().select_path(path)
        it = self.tree_store.get_iter(path)
        kind, obj_id, str_key, display_name, _ = self.tree_store[it]

        menu = Gtk.Menu()
        if kind == "folder":
            m_add_bm = Gtk.MenuItem(label="Add Bookmark to Folder")
            m_add_bm.connect("activate", lambda *_: self._on_new_bookmark(None, folder_id=obj_id))
            menu.append(m_add_bm)

            m_sub = Gtk.MenuItem(label="Create Subfolder")
            m_sub.connect("activate", lambda *_: self._prompt_new_folder(parent_id=obj_id))
            menu.append(m_sub)

            m_exp = Gtk.MenuItem(label="Export Folder")
            safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in display_name).strip("_") or "folder"
            m_exp.set_submenu(
                self._build_export_submenu(
                    lambda fid=obj_id: self.db.get_bookmarks_by_folder(fid, include_subfolders=True),
                    f"marktree_{safe_name}",
                )
            )
            menu.append(m_exp)

            menu.append(Gtk.SeparatorMenuItem())
            m_ren = Gtk.MenuItem(label="Rename Folder")
            m_ren.connect("activate", lambda *_: self._prompt_rename_folder(obj_id))
            menu.append(m_ren)

            m_del = Gtk.MenuItem(label="Delete Folder")
            m_del.connect("activate", lambda *_: self._delete_folder(obj_id))
            menu.append(m_del)
        elif kind == "smart":
            m_exp = Gtk.MenuItem(label="Export Smart Folder")
            m_exp.set_submenu(
                self._build_export_submenu(
                    lambda sid=obj_id: self.db.evaluate_smart_folder(sid),
                    "marktree_smart_folder",
                )
            )
            menu.append(m_exp)

            m_del = Gtk.MenuItem(label="Delete Smart Folder")
            m_del.connect("activate", lambda *_: self._delete_smart_folder(obj_id))
            menu.append(m_del)
        elif kind == "tag":
            m_exp = Gtk.MenuItem(label="Export Tagged Bookmarks")
            m_exp.set_submenu(
                self._build_export_submenu(
                    lambda tp=str_key: self.db.get_bookmarks_by_tag_prefix(tp),
                    "marktree_tag_export",
                )
            )
            menu.append(m_exp)
        else:
            m_root = Gtk.MenuItem(label="Create Root Folder")
            m_root.connect("activate", lambda *_: self._prompt_new_folder(parent_id=None))
            menu.append(m_root)

        menu.show_all()
        menu.popup_at_pointer(event)
        return True

    def _on_panel2_selection_changed(self, selection: Gtk.TreeSelection) -> None:
        model, it = selection.get_selected()
        if not it:
            return
        bid = model[it][0]
        self._load_bookmark_into_panel3(bid)

    def _on_flow_child_activated(self, _flow: Gtk.FlowBox, child: Gtk.FlowBoxChild) -> None:
        bid = getattr(self, "_flow_bookmark_ids", {}).get(child)
        if bid is not None:
            self._load_bookmark_into_panel3(bid)

    def _popup_panel2_empty_menu(self, event: Gdk.EventButton) -> None:
        menu = Gtk.Menu()
        m_add = Gtk.MenuItem(label="Add Bookmark Here...")
        m_add.connect("activate", lambda *_: self._on_new_bookmark(None, folder_id=self.active_folder_id))
        menu.append(m_add)

        if self.active_mode == "folder" and self.active_folder_id is not None:
            m_exp = Gtk.MenuItem(label="Export Current Folder")
            m_exp.set_submenu(
                self._build_export_submenu(
                    lambda: self.current_bookmarks or self.db.get_all_bookmarks(),
                    "marktree_folder",
                )
            )
            menu.append(m_exp)

        menu.show_all()
        menu.popup_at_pointer(event)

    def _popup_panel2_bookmark_menu(self, bm: Dict[str, Any], event: Gdk.EventButton) -> None:
        bid = bm["id"]
        menu = Gtk.Menu()

        m_add = Gtk.MenuItem(label="Add Bookmark...")
        m_add.connect("activate", lambda *_: self._on_new_bookmark(None, folder_id=bm["folder_id"]))
        menu.append(m_add)
        menu.append(Gtk.SeparatorMenuItem())

        m_default = Gtk.MenuItem(label="Open in Default Browser")
        m_default.connect("activate", lambda *_: open_url(bm["url"], None))
        menu.append(m_default)

        m_with = Gtk.MenuItem(label="Open With Browser")
        sub = Gtk.Menu()
        if not self.browsers:
            empty = Gtk.MenuItem(label="No extra browsers detected")
            empty.set_sensitive(False)
            sub.append(empty)
        else:
            for b in self.browsers:
                bi = Gtk.MenuItem(label=b.name)
                bi.connect("activate", lambda _w, cmd=b.command, u=bm["url"]: open_url(u, cmd))
                sub.append(bi)
        m_with.set_submenu(sub)
        menu.append(m_with)

        m_copy = Gtk.MenuItem(label="Copy Link Address")
        m_copy.connect("activate", lambda *_: self._copy_url_value(bm["url"]))
        menu.append(m_copy)

        m_export = Gtk.MenuItem(label="Export Bookmark")
        safe_bm = "".join(c if c.isalnum() or c in "-_" else "_" for c in bm["title"]).strip("_") or f"bookmark_{bid}"
        m_export.set_submenu(
            self._build_export_submenu(lambda item=bm: [item], safe_bm)
        )
        menu.append(m_export)

        menu.append(Gtk.SeparatorMenuItem())
        m_del = Gtk.MenuItem(label="Delete Bookmark")
        m_del.connect("activate", lambda *_: self._delete_bookmark_by_id(bid))
        menu.append(m_del)

        menu.show_all()
        menu.popup_at_pointer(event)

    def _on_panel2_button_press(self, widget: Gtk.TreeView, event: Gdk.EventButton) -> bool:
        if event.window != widget.get_bin_window():
            return False
        hit = widget.get_path_at_pos(int(event.x), int(event.y))
        if hit is None:
            if event.button in (1, 3):
                self._popup_panel2_empty_menu(event)
                return True
            return False

        if event.button != 3:
            return False

        path, _, _, _ = hit
        widget.get_selection().select_path(path)
        it = self.bm_store.get_iter(path)
        bid = self.bm_store[it][0]
        bm = self.db.get_bookmark(bid)
        if not bm:
            return False
        self._popup_panel2_bookmark_menu(bm, event)
        return True

    def _on_flow_button_press(self, widget: Gtk.FlowBox, event: Gdk.EventButton) -> bool:
        child = widget.get_child_at_pos(int(event.x), int(event.y))
        if child is None:
            if event.button in (1, 3):
                self._popup_panel2_empty_menu(event)
                return True
            return False
        if event.button == 3:
            widget.select_child(child)
            bid = getattr(self, "_flow_bookmark_ids", {}).get(child)
            if bid is not None:
                self._load_bookmark_into_panel3(bid)
                bm = self.db.get_bookmark(bid)
                if bm:
                    self._popup_panel2_bookmark_menu(bm, event)
                    return True
        return False

    def _load_bookmark_into_panel3(self, bookmark_id: int) -> None:
        bm = self.db.get_bookmark(bookmark_id)
        self.selected_bookmark = bm
        if not bm:
            self._set_editor_sensitive(False)
            return

        self._set_editor_sensitive(True)
        self._suppress_editor_signals = True
        self.p3_folder_label.set_text(f"Folder Category: {bm['folder_path']}")
        self.entry_title.set_text(bm["title"])
        self.entry_url.set_text(bm["url"])
        uri = bm["url"] if "://" in bm["url"] else f"https://{bm['url']}"
        self.link_btn.set_uri(uri)
        self.link_btn.set_label(uri)
        self.entry_tags.set_text(", ".join(bm["tags"]))
        self.text_desc.get_buffer().set_text(bm["description"])
        self._refresh_thumbnail_widget(bm.get("thumbnail_path", ""))
        self._suppress_editor_signals = False

    def _refresh_thumbnail_widget(self, path: str) -> None:
        if path and Path(path).is_file():
            try:
                pix = GdkPixbuf.Pixbuf.new_from_file_at_scale(path, 320, 190, True)
                self.thumb_image.set_from_pixbuf(pix)
                return
            except Exception:
                pass
        self.thumb_image.set_from_icon_name("image-x-generic", Gtk.IconSize.DIALOG)

    def _set_editor_sensitive(self, enabled: bool) -> None:
        for w in (
            self.entry_title,
            self.entry_url,
            self.btn_open_default,
            self.btn_open_with,
            self.btn_copy_url,
            self.link_btn,
            self.btn_fetch_thumb,
            self.btn_upload_thumb,
            self.btn_clear_thumb,
            self.entry_tags,
            self.text_desc,
            self.btn_save_bm,
            self.btn_delete_bm,
        ):
            w.set_sensitive(enabled)

    def _open_selected_url(self, browser_cmd: Optional[str]) -> None:
        url = self.entry_url.get_text().strip()
        if url:
            try:
                open_url(url, browser_cmd)
            except Exception as exc:
                self._show_error_dialog("Could not open browser", str(exc))

    def _copy_url_value(self, url: str) -> None:
        if url.strip():
            self.clipboard.set_text(url.strip(), -1)
            self._set_status("Link address copied to clipboard.")

    def _copy_selected_url(self) -> None:
        self._copy_url_value(self.entry_url.get_text())

    def _on_save_bookmark(self, _btn: Gtk.Button) -> None:
        if not self.selected_bookmark:
            return
        buf = self.text_desc.get_buffer()
        desc = buf.get_text(buf.get_start_iter(), buf.get_end_iter(), True)
        tags = [t.strip() for t in self.entry_tags.get_text().split(",") if t.strip()]
        bid = self.selected_bookmark["id"]
        self.db.update_bookmark(
            bid,
            title=self.entry_title.get_text(),
            url=self.entry_url.get_text(),
            description=desc,
            tags=tags,
        )
        self._reload_panel1()
        self._reload_panel2()
        self._load_bookmark_into_panel3(bid)
        self._set_status("Saved bookmark changes.")

    def _on_delete_bookmark(self, _btn: Gtk.Button) -> None:
        if not self.selected_bookmark:
            return
        self._delete_bookmark_by_id(self.selected_bookmark["id"])

    def _delete_bookmark_by_id(self, bid: int) -> None:
        self.db.delete_bookmark(bid)
        self.selected_bookmark = None
        self._set_editor_sensitive(False)
        self._reload_panel1()
        self._reload_panel2()
        self._set_status("Bookmark deleted.")

    def _on_fetch_thumbnail(self, _btn: Gtk.Button) -> None:
        if not self.selected_bookmark:
            return
        bid = self.selected_bookmark["id"]
        url = self.entry_url.get_text().strip()
        if not url:
            self._set_status("Enter a URL before fetching a thumbnail.")
            return
        self._set_status(f"Fetching thumbnail from {url}...")

        def worker() -> None:
            saved = fetch_url_thumbnail(url, bid)
            GLib.idle_add(self._finish_thumb_fetch, bid, saved)

        threading.Thread(target=worker, daemon=True).start()

    def _finish_thumb_fetch(self, bid: int, saved_path: Optional[str]) -> bool:
        if saved_path:
            self.db.update_bookmark(bid, thumbnail_path=saved_path)
            if self.selected_bookmark and self.selected_bookmark["id"] == bid:
                self._load_bookmark_into_panel3(bid)
            self._set_status("Thumbnail fetched and saved.")
        else:
            self._set_status("No website thumbnail found. Use 'Upload Image...' to attach one manually.")
        return False

    def _on_upload_thumbnail(self, _btn: Gtk.Button) -> None:
        if not self.selected_bookmark:
            return
        dlg = Gtk.FileChooserDialog(
            title="Select Thumbnail Image",
            parent=self,
            action=Gtk.FileChooserAction.OPEN,
        )
        dlg.add_buttons(Gtk.STOCK_CANCEL, Gtk.ResponseType.CANCEL, Gtk.STOCK_OPEN, Gtk.ResponseType.OK)
        flt = Gtk.FileFilter()
        flt.set_name("Images (PNG, JPG, WebP, SVG)")
        flt.add_mime_type("image/*")
        dlg.add_filter(flt)
        if dlg.run() == Gtk.ResponseType.OK:
            src = dlg.get_filename()
            if src:
                try:
                    dest = import_local_thumbnail(src, self.selected_bookmark["id"])
                    self.db.update_bookmark(self.selected_bookmark["id"], thumbnail_path=dest)
                    self._load_bookmark_into_panel3(self.selected_bookmark["id"])
                    self._set_status("Custom thumbnail uploaded.")
                except Exception as exc:
                    self._show_error_dialog("Thumbnail Upload Failed", str(exc))
        dlg.destroy()

    def _on_clear_thumbnail(self, _btn: Gtk.Button) -> None:
        if not self.selected_bookmark:
            return
        bid = self.selected_bookmark["id"]
        self.db.update_bookmark(bid, thumbnail_path="")
        self._load_bookmark_into_panel3(bid)
        self._set_status("Thumbnail cleared.")

    def _on_new_folder(self, _btn: Gtk.Button) -> None:
        self._prompt_new_folder(self.active_folder_id)

    def _prompt_new_folder(self, parent_id: Optional[int]) -> None:
        dlg = Gtk.Dialog(title="Create Folder", parent=self, flags=Gtk.DialogFlags.MODAL)
        dlg.add_buttons(Gtk.STOCK_CANCEL, Gtk.ResponseType.CANCEL, Gtk.STOCK_OK, Gtk.ResponseType.OK)
        box = dlg.get_content_area()
        box.set_border_width(12)
        entry = Gtk.Entry()
        entry.set_placeholder_text("Folder name...")
        box.pack_start(entry, False, False, 6)
        dlg.show_all()
        if dlg.run() == Gtk.ResponseType.OK and entry.get_text().strip():
            self.db.create_folder(entry.get_text().strip(), parent_id)
            self._reload_panel1()
        dlg.destroy()

    def _prompt_rename_folder(self, folder_id: int) -> None:
        dlg = Gtk.Dialog(title="Rename Folder", parent=self, flags=Gtk.DialogFlags.MODAL)
        dlg.add_buttons(Gtk.STOCK_CANCEL, Gtk.ResponseType.CANCEL, Gtk.STOCK_OK, Gtk.ResponseType.OK)
        box = dlg.get_content_area()
        box.set_border_width(12)
        entry = Gtk.Entry()
        entry.set_placeholder_text("New folder name...")
        box.pack_start(entry, False, False, 6)
        dlg.show_all()
        if dlg.run() == Gtk.ResponseType.OK and entry.get_text().strip():
            self.db.rename_folder(folder_id, entry.get_text().strip())
            self._reload_panel1()
            self._reload_panel2()
        dlg.destroy()

    def _delete_folder(self, folder_id: int) -> None:
        self.db.delete_folder(folder_id)
        if self.active_folder_id == folder_id:
            self.active_mode = "all"
            self.active_folder_id = None
        self._reload_panel1()
        self._reload_panel2()

    def _delete_smart_folder(self, smart_id: int) -> None:
        self.db.delete_smart_folder(smart_id)
        if self.active_smart_id == smart_id:
            self.active_mode = "all"
            self.active_smart_id = None
        self._reload_panel1()
        self._reload_panel2()

    def _on_new_bookmark(self, _btn: Optional[Gtk.Button], folder_id: Optional[int] = None) -> None:
        folders = self.db.get_folders()
        if not folders:
            target_folder = self.db.create_folder("Bookmarks", None)
        else:
            target_folder = folder_id or self.active_folder_id or folders[0]["id"]

        dlg = Gtk.Dialog(title="Add Bookmark", parent=self, flags=Gtk.DialogFlags.MODAL)
        dlg.set_default_size(460, -1)
        dlg.add_buttons(Gtk.STOCK_CANCEL, Gtk.ResponseType.CANCEL, Gtk.STOCK_OK, Gtk.ResponseType.OK)
        box = dlg.get_content_area()
        box.set_border_width(12)
        box.set_spacing(8)

        e_title = Gtk.Entry()
        e_title.set_placeholder_text("Bookmark Name")
        e_url = Gtk.Entry()
        e_url.set_placeholder_text("https://...")
        e_tags = Gtk.Entry()
        e_tags.set_placeholder_text("Tags (e.g. linux/debian, docs)")

        desc_sw = Gtk.ScrolledWindow()
        desc_sw.set_min_content_height(80)
        desc_sw.set_shadow_type(Gtk.ShadowType.IN)
        e_desc = Gtk.TextView()
        e_desc.set_wrap_mode(Gtk.WrapMode.WORD_CHAR)
        desc_sw.add(e_desc)

        chosen_thumb: Dict[str, Optional[str]] = {"path": None}
        thumb_row = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        thumb_lbl = Gtk.Label(label="No image selected", xalign=0)
        thumb_lbl.set_ellipsize(Pango.EllipsizeMode.MIDDLE)
        btn_pick_thumb = Gtk.Button.new_with_label("Add Thumbnail...")

        def on_pick_thumb(_w: Gtk.Button) -> None:
            fdlg = Gtk.FileChooserDialog(
                title="Choose Thumbnail Image",
                parent=dlg,
                action=Gtk.FileChooserAction.OPEN,
            )
            fdlg.add_buttons(Gtk.STOCK_CANCEL, Gtk.ResponseType.CANCEL, Gtk.STOCK_OPEN, Gtk.ResponseType.OK)
            flt = Gtk.FileFilter()
            flt.set_name("Images (PNG, JPG, WebP, SVG)")
            flt.add_mime_type("image/*")
            fdlg.add_filter(flt)
            if fdlg.run() == Gtk.ResponseType.OK and fdlg.get_filename():
                chosen_thumb["path"] = fdlg.get_filename()
                thumb_lbl.set_text(Path(chosen_thumb["path"]).name)
            fdlg.destroy()

        btn_pick_thumb.connect("clicked", on_pick_thumb)
        thumb_row.pack_start(btn_pick_thumb, False, False, 0)
        thumb_row.pack_start(thumb_lbl, True, True, 0)

        chk_autofetch = Gtk.CheckButton.new_with_label("Auto-fetch thumbnail from URL if none uploaded")
        chk_autofetch.set_active(True)

        box.pack_start(Gtk.Label(label="Name", xalign=0), False, False, 0)
        box.pack_start(e_title, False, False, 0)
        box.pack_start(Gtk.Label(label="URL", xalign=0), False, False, 0)
        box.pack_start(e_url, False, False, 0)
        box.pack_start(Gtk.Label(label="Tags", xalign=0), False, False, 0)
        box.pack_start(e_tags, False, False, 0)
        box.pack_start(Gtk.Label(label="Thumbnail", xalign=0), False, False, 0)
        box.pack_start(thumb_row, False, False, 0)
        box.pack_start(chk_autofetch, False, False, 0)
        box.pack_start(Gtk.Label(label="Description & Notes", xalign=0), False, False, 0)
        box.pack_start(desc_sw, True, True, 0)
        dlg.show_all()

        if dlg.run() == Gtk.ResponseType.OK and e_url.get_text().strip():
            tags = [t.strip() for t in e_tags.get_text().split(",") if t.strip()]
            dbuf = e_desc.get_buffer()
            desc_text = dbuf.get_text(dbuf.get_start_iter(), dbuf.get_end_iter(), True)
            raw_url = e_url.get_text().strip()
            bid = self.db.create_bookmark(
                target_folder,
                e_title.get_text().strip() or raw_url,
                raw_url,
                desc_text,
                tags,
            )
            if chosen_thumb["path"]:
                try:
                    saved = import_local_thumbnail(chosen_thumb["path"], bid)
                    self.db.update_bookmark(bid, thumbnail_path=saved)
                except Exception as exc:
                    self._show_error_dialog("Thumbnail Import Failed", str(exc))
            elif chk_autofetch.get_active():
                def bg_fetch() -> None:
                    saved = fetch_url_thumbnail(raw_url, bid)
                    GLib.idle_add(self._finish_thumb_fetch, bid, saved)
                threading.Thread(target=bg_fetch, daemon=True).start()

            self.active_mode = "folder"
            self.active_folder_id = target_folder
            self._reload_panel1()
            self._reload_panel2()
            self._load_bookmark_into_panel3(bid)
            self._set_status("Bookmark added.")
        dlg.destroy()

    def _on_new_smart_folder(self, _btn: Gtk.Button) -> None:
        dlg = Gtk.Dialog(title="Create Smart Folder", parent=self, flags=Gtk.DialogFlags.MODAL)
        dlg.add_buttons(Gtk.STOCK_CANCEL, Gtk.ResponseType.CANCEL, Gtk.STOCK_OK, Gtk.ResponseType.OK)
        box = dlg.get_content_area()
        box.set_border_width(12)
        box.set_spacing(8)

        e_name = Gtk.Entry()
        e_name.set_placeholder_text("Smart Folder Name")
        e_inc = Gtk.Entry()
        e_inc.set_placeholder_text("Include tags (comma-separated, e.g. linux, dev/gtk)")
        e_exc = Gtk.Entry()
        e_exc.set_placeholder_text("Exclude tags (optional)")
        combo = Gtk.ComboBoxText()
        combo.append("ALL", "Match ALL include tags (AND)")
        combo.append("ANY", "Match ANY include tag (OR)")
        combo.set_active(0)

        box.pack_start(Gtk.Label(label="Name", xalign=0), False, False, 0)
        box.pack_start(e_name, False, False, 0)
        box.pack_start(Gtk.Label(label="Include Tags", xalign=0), False, False, 0)
        box.pack_start(e_inc, False, False, 0)
        box.pack_start(Gtk.Label(label="Exclude Tags", xalign=0), False, False, 0)
        box.pack_start(e_exc, False, False, 0)
        box.pack_start(combo, False, False, 4)
        dlg.show_all()

        if dlg.run() == Gtk.ResponseType.OK and e_name.get_text().strip():
            inc = [t.strip() for t in e_inc.get_text().split(",") if t.strip()]
            exc = [t.strip() for t in e_exc.get_text().split(",") if t.strip()]
            self.db.create_smart_folder(e_name.get_text().strip(), inc, exc, combo.get_active_id() or "ALL")
            self._reload_panel1()
        dlg.destroy()

    def _on_import_html(self, _btn: Gtk.Button) -> None:
        dlg = Gtk.FileChooserDialog(
            title="Import Browser Bookmarks HTML",
            parent=self,
            action=Gtk.FileChooserAction.OPEN,
        )
        dlg.add_buttons(Gtk.STOCK_CANCEL, Gtk.ResponseType.CANCEL, Gtk.STOCK_OPEN, Gtk.ResponseType.OK)
        if dlg.run() == Gtk.ResponseType.OK and dlg.get_filename():
            try:
                count = import_netscape_html(self.db, dlg.get_filename())
                self._reload_panel1()
                self._reload_panel2()
                self._set_status(f"Imported {count} browser bookmarks.")
            except Exception as exc:
                self._show_error_dialog("HTML Import Failed", str(exc))
        dlg.destroy()

    def _on_export(self, fmt: str) -> None:
        items = self.current_bookmarks or self.db.get_all_bookmarks()
        self._export_items(items, fmt, "marktree_bookmarks")

    def _export_items(self, items: List[Dict[str, Any]], fmt: str, stem_name: str) -> None:
        if not items:
            self._show_error_dialog("Nothing to Export", "The selected folder or view has no bookmarks to export.")
            return
        dlg = Gtk.FileChooserDialog(
            title=f"Export Bookmarks ({fmt.upper()})",
            parent=self,
            action=Gtk.FileChooserAction.SAVE,
        )
        dlg.set_do_overwrite_confirmation(True)
        dlg.set_current_name(f"{stem_name}.{fmt}")
        dlg.add_buttons(Gtk.STOCK_CANCEL, Gtk.ResponseType.CANCEL, Gtk.STOCK_SAVE, Gtk.ResponseType.OK)
        if dlg.run() == Gtk.ResponseType.OK and dlg.get_filename():
            out_path = dlg.get_filename()
            if not out_path.lower().endswith(f".{fmt}"):
                out_path = f"{out_path}.{fmt}"
            try:
                if fmt == "csv":
                    export_csv(items, out_path)
                elif fmt == "ods":
                    export_ods(items, out_path)
                elif fmt == "pdf":
                    export_pdf(items, out_path)
                self._set_status(f"Exported {len(items)} bookmark(s) to {Path(out_path).name}")
            except Exception as exc:
                self._show_error_dialog("Export Failed", str(exc))
        dlg.destroy()


class MarkTreeApp(Gtk.Application):
    def __init__(self) -> None:
        super().__init__(application_id="org.marktree.Bookmarks")

    def do_activate(self) -> None:
        win = self.props.active_window
        if not win:
            win = MarkTreeWindow(self)
        win.show_all()
        win.p2_stack.set_visible_child_name("strip" if win.panel2_strip_mode else "list")
        win.present()


def run() -> int:
    app = MarkTreeApp()
    return app.run(None)
