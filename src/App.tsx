import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  FolderPlus,
  Plus,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import { DebianPackageView } from './components/DebianPackageView';
import { BookmarkModal, FolderModal, SmartFolderModal } from './components/Modals';
import { PanelOne } from './components/PanelOne';
import { PanelThree } from './components/PanelThree';
import { PanelTwo } from './components/PanelTwo';
import type { Bookmark, Folder, SelectionFilter, SmartFolder } from './types';

export default function App() {
  const [activeTab, setActiveTab] = useState<'workspace' | 'package'>('workspace');
  const [folders, setFolders] = useState<Folder[]>([]);
  const [smartFolders, setSmartFolders] = useState<SmartFolder[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [allCount, setAllCount] = useState(0);

  const [filter, setFilter] = useState<SelectionFilter>({ mode: 'all' });
  const [searchQuery, setSearchQuery] = useState('');
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [selectedBookmark, setSelectedBookmark] = useState<Bookmark | null>(null);

  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Modal states
  const [folderModal, setFolderModal] = useState<
    | { kind: 'create'; parentId: number | null }
    | { kind: 'rename'; folder: Folder }
    | null
  >(null);
  const [bookmarkModalFolderId, setBookmarkModalFolderId] = useState<number | null>(null);
  const [smartModalOpen, setSmartModalOpen] = useState(false);

  const importInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 2600);
  }, []);

  const fetchWorkspace = useCallback(async () => {
    const resp = await fetch('/api/workspace');
    const data = await resp.json();
    setFolders(data.folders ?? []);
    setSmartFolders(data.smartFolders ?? []);
    setTags(data.tags ?? []);
    setAllCount(data.allCount ?? 0);
  }, []);

  const buildQueryParams = useCallback(
    (activeFilter: SelectionFilter, q: string) => {
      const params = new URLSearchParams();
      if (q.trim()) {
        params.set('q', q.trim());
        return params.toString();
      }
      params.set('mode', activeFilter.mode);
      if (activeFilter.mode === 'folder') params.set('folderId', String(activeFilter.folderId));
      if (activeFilter.mode === 'tag') params.set('tag', activeFilter.tag);
      if (activeFilter.mode === 'smart') params.set('smartId', String(activeFilter.smartId));
      return params.toString();
    },
    [],
  );

  const fetchBookmarks = useCallback(
    async (activeFilter: SelectionFilter, q: string) => {
      setLoadingList(true);
      try {
        const qs = buildQueryParams(activeFilter, q);
        const resp = await fetch(`/api/bookmarks?${qs}`);
        const data = await resp.json();
        const list: Bookmark[] = data.bookmarks ?? [];
        setBookmarks(list);
        setSelectedBookmark((prev) => {
          if (!list.length) return null;
          if (prev) {
            const match = list.find((b) => b.id === prev.id);
            if (match) return match;
          }
          return list[0];
        });
      } finally {
        setLoadingList(false);
      }
    },
    [buildQueryParams],
  );

  useEffect(() => {
    fetchWorkspace();
  }, [fetchWorkspace]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchBookmarks(filter, searchQuery);
    }, 120);
    return () => clearTimeout(timer);
  }, [filter, searchQuery, fetchBookmarks]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setActiveTab('workspace');
        setTimeout(() => searchInputRef.current?.focus(), 0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const refreshAll = async () => {
    await Promise.all([fetchWorkspace(), fetchBookmarks(filter, searchQuery)]);
  };

  const handleOpenBookmark = (bookmark: Bookmark, browserBinary: string) => {
    const target = /^https?:\/\//i.test(bookmark.url) ? bookmark.url : `https://${bookmark.url}`;
    const anchor = document.createElement('a');
    anchor.href = target;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.click();
    if (browserBinary !== 'xdg-open') {
      showToast(`Opened link (desktop .deb launches with ${browserBinary})`);
    }
  };

  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      showToast('Link address copied to clipboard');
    } catch {
      showToast('Clipboard permission unavailable');
    }
  };

  const handleSaveBookmark = async (
    id: number,
    patch: {
      folderId: number;
      title: string;
      url: string;
      description: string;
      thumbnailUrl: string;
      tags: string[];
    },
  ) => {
    const resp = await fetch(`/api/bookmarks/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = await resp.json();
    if (data.bookmark) {
      setSelectedBookmark(data.bookmark);
    }
    await refreshAll();
  };

  const handleDeleteBookmark = async (bookmark: Bookmark) => {
    await fetch(`/api/bookmarks/${bookmark.id}`, { method: 'DELETE' });
    setSelectedBookmark(null);
    await refreshAll();
    showToast(`Deleted "${bookmark.title}"`);
  };

  const handleFetchThumbnail = async (id: number, url: string) => {
    const resp = await fetch(`/api/bookmarks/${id}/fetch-thumbnail`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      showToast(data.error || 'Could not fetch thumbnail');
      return;
    }
    if (data.bookmark) {
      setSelectedBookmark(data.bookmark);
      await fetchBookmarks(filter, searchQuery);
      showToast('Thumbnail fetched from target webpage');
    }
  };

  const handleImportHtml = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const html = await file.text();
    const resp = await fetch('/api/import/html', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ html }),
    });
    const data = await resp.json();
    e.target.value = '';
    if (!resp.ok) {
      showToast(data.error || 'Import failed');
      return;
    }
    await refreshAll();
    showToast(`Imported ${data.importedCount} browser bookmarks`);
  };

  const triggerExport = (
    fmt: 'csv' | 'ods' | 'pdf',
    opts?: { singleBookmarkId?: number; folderId?: number; includeSubfolders?: boolean },
  ) => {
    setExportMenuOpen(false);
    let qs = buildQueryParams(filter, searchQuery);
    if (opts?.singleBookmarkId) {
      qs = `bookmarkId=${opts.singleBookmarkId}`;
    } else if (opts?.folderId) {
      qs = `mode=folder&folderId=${opts.folderId}&includeSubfolders=${opts.includeSubfolders ? '1' : '0'}`;
    }
    const link = document.createElement('a');
    link.href = `/api/export/${fmt}?${qs}`;
    link.download = `marktree_bookmarks.${fmt}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    showToast(`Exporting ${fmt.toUpperCase()} document...`);
  };

  const panel2Heading = searchQuery.trim()
    ? `Search "${searchQuery.trim()}"`
    : filter.mode === 'all'
      ? 'All Bookmarks'
      : filter.label;

  const defaultFolderForNew =
    filter.mode === 'folder' ? filter.folderId : (folders[0]?.id ?? 1);

  return (
    <div className="h-screen flex flex-col bg-slate-50 text-slate-900 overflow-hidden">
      {/* 3-Zone Top Bar */}
      <header className="bg-white border-b border-slate-200 px-6 py-3 flex items-center justify-between gap-8 shrink-0">
        <a
          href="#workspace"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('workspace');
          }}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display"
        >
          MarkTree
        </a>

        <nav className="flex items-center gap-6 text-sm font-medium text-slate-600">
          <button
            type="button"
            onClick={() => setActiveTab('workspace')}
            className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
              activeTab === 'workspace'
                ? 'text-slate-900 border-b-2 border-blue-600'
                : 'hover:text-slate-900'
            }`}
          >
            Workspace
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('package')}
            className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
              activeTab === 'package'
                ? 'text-slate-900 border-b-2 border-blue-600'
                : 'hover:text-slate-900'
            }`}
          >
            Debian .deb Package
          </button>
        </nav>

        <div className="shrink-0">
          <a
            href="/api/download/deb"
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Download .deb
          </a>
        </div>
      </header>

      {activeTab === 'package' ? (
        <DebianPackageView />
      ) : (
        <>
          {/* Workspace Toolbar */}
          <div className="bg-white border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setFolderModal({ kind: 'create', parentId: filter.mode === 'folder' ? filter.folderId : null })}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5 text-slate-500" />
              New Folder
            </button>

            <button
              type="button"
              onClick={() => setBookmarkModalFolderId(defaultFolderForNew)}
              className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Bookmark
            </button>

            <button
              type="button"
              onClick={() => setSmartModalOpen(true)}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-slate-500" />
              Smart Folder
            </button>

            {/* Full-Text Search Input */}
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Full-text search across titles, URLs, tags, folders, and notes (Ctrl+K)..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-slate-500" />
              Import Browser HTML
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".html,.htm"
              onChange={handleImportHtml}
              className="hidden"
            />

            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setExportMenuOpen((v) => !v)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 rounded-md flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                Export
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {exportMenuOpen && (
                <div className="absolute right-0 mt-1 w-64 bg-white border border-slate-200 rounded-md shadow-lg z-40 py-1">
                  <button
                    type="button"
                    onClick={() => triggerExport('csv')}
                    className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
                    Export CSV (.csv)
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerExport('ods')}
                    className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    Export LibreOffice Calc (.ods)
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerExport('pdf')}
                    className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
                  >
                    <FileText className="w-3.5 h-3.5 text-blue-600" />
                    Export Per-Page PDF (.pdf)
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 3-Panel Main Layout: Panel 1 | Panel 2 | Panel 3 */}
          <main className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
            <PanelOne
              folders={folders}
              smartFolders={smartFolders}
              tags={tags}
              allCount={allCount}
              filter={filter}
              onSelectFilter={(next) => {
                setSearchQuery('');
                setFilter(next);
              }}
              onCreateFolder={(parentId) => setFolderModal({ kind: 'create', parentId })}
              onRenameFolder={(folder) => setFolderModal({ kind: 'rename', folder })}
              onDeleteFolder={async (folder) => {
                await fetch(`/api/folders/${folder.id}`, { method: 'DELETE' });
                if (filter.mode === 'folder' && filter.folderId === folder.id) {
                  setFilter({ mode: 'all' });
                }
                await refreshAll();
                showToast(`Deleted folder "${folder.name}"`);
              }}
              onAddBookmarkToFolder={(folderId) => setBookmarkModalFolderId(folderId)}
              onExportFolder={(folder, fmt) =>
                triggerExport(fmt, { folderId: folder.id, includeSubfolders: true })
              }
              onCreateSmartFolder={() => setSmartModalOpen(true)}
              onDeleteSmartFolder={async (sf) => {
                await fetch(`/api/smart-folders/${sf.id}`, { method: 'DELETE' });
                if (filter.mode === 'smart' && filter.smartId === sf.id) {
                  setFilter({ mode: 'all' });
                }
                await refreshAll();
                showToast(`Deleted smart folder "${sf.name}"`);
              }}
            />

            <PanelTwo
              heading={panel2Heading}
              bookmarks={bookmarks}
              selectedId={selectedBookmark?.id ?? null}
              loading={loadingList}
              onSelectBookmark={setSelectedBookmark}
              onAddBookmark={() => setBookmarkModalFolderId(defaultFolderForNew)}
              onDeleteBookmark={handleDeleteBookmark}
              onOpenBookmark={handleOpenBookmark}
              onCopyUrl={handleCopyUrl}
              onExportBookmark={(bm, fmt) => triggerExport(fmt, { singleBookmarkId: bm.id })}
              onExportCurrentList={(fmt) => triggerExport(fmt)}
            />

            <PanelThree
              bookmark={selectedBookmark}
              folders={folders}
              allTags={tags}
              onSave={handleSaveBookmark}
              onDelete={handleDeleteBookmark}
              onFetchThumbnail={handleFetchThumbnail}
              onOpenBookmark={handleOpenBookmark}
              onCopyUrl={handleCopyUrl}
              onExportSinglePdf={(id) => triggerExport('pdf', { singleBookmarkId: id })}
            />
          </main>
        </>
      )}

      {/* Modals */}
      {folderModal && (
        <FolderModal
          title={folderModal.kind === 'create' ? 'Create Folder' : 'Rename Folder'}
          initialName={folderModal.kind === 'rename' ? folderModal.folder.name : ''}
          onClose={() => setFolderModal(null)}
          onSubmit={async (name) => {
            if (folderModal.kind === 'create') {
              await fetch('/api/folders', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, parentId: folderModal.parentId }),
              });
              showToast(`Created folder "${name}"`);
            } else {
              await fetch(`/api/folders/${folderModal.folder.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name }),
              });
              showToast(`Renamed folder to "${name}"`);
            }
            await refreshAll();
          }}
        />
      )}

      {bookmarkModalFolderId !== null && (
        <BookmarkModal
          folders={folders}
          defaultFolderId={bookmarkModalFolderId}
          onClose={() => setBookmarkModalFolderId(null)}
          onSubmit={async (data) => {
            const resp = await fetch('/api/bookmarks', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                folderId: data.folderId,
                title: data.title,
                url: data.url,
                tags: data.tags,
                description: data.description,
                thumbnailUrl: data.thumbnailUrl,
              }),
            });
            const resData = await resp.json();
            if (resData.bookmark) {
              setSelectedBookmark(resData.bookmark);
              const folder = folders.find((f) => f.id === data.folderId);
              if (folder) {
                setFilter({ mode: 'folder', folderId: folder.id, label: folder.path });
              }
              if (!data.thumbnailUrl && data.autoFetchThumbnail) {
                fetch(`/api/bookmarks/${resData.bookmark.id}/fetch-thumbnail`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ url: data.url }),
                })
                  .then((r) => (r.ok ? r.json() : null))
                  .then((thumbRes) => {
                    if (thumbRes?.bookmark) {
                      setSelectedBookmark(thumbRes.bookmark);
                      refreshAll();
                    }
                  })
                  .catch(() => {});
              }
            }
            await refreshAll();
            showToast(`Added "${data.title}"`);
          }}
        />
      )}

      {smartModalOpen && (
        <SmartFolderModal
          onClose={() => setSmartModalOpen(false)}
          onSubmit={async (data) => {
            const resp = await fetch('/api/smart-folders', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(data),
            });
            const resData = await resp.json();
            await refreshAll();
            if (resData.id) {
              setFilter({ mode: 'smart', smartId: resData.id, label: data.name });
            }
            showToast(`Created smart folder "${data.name}"`);
          }}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-4 right-4 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-md shadow-lg z-50"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
