import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Globe,
  LayoutGrid,
  List,
  Plus,
  Trash2,
} from 'lucide-react';
import { LINUX_BROWSERS, type Bookmark } from '../types';

interface PanelTwoProps {
  heading: string;
  bookmarks: Bookmark[];
  selectedId: number | null;
  loading: boolean;
  onSelectBookmark: (bookmark: Bookmark) => void;
  onAddBookmark: () => void;
  onDeleteBookmark: (bookmark: Bookmark) => void;
  onOpenBookmark: (bookmark: Bookmark, browserBinary: string) => void;
  onCopyUrl: (url: string) => void;
  onExportBookmark: (bookmark: Bookmark, fmt: 'pdf' | 'csv' | 'ods') => void;
  onExportCurrentList: (fmt: 'pdf' | 'csv' | 'ods') => void;
}

type ContextMenuState =
  | { kind: 'empty'; x: number; y: number }
  | { kind: 'bookmark'; bookmark: Bookmark; x: number; y: number }
  | null;

export const PanelTwo: React.FC<PanelTwoProps> = ({
  heading,
  bookmarks,
  selectedId,
  loading,
  onSelectBookmark,
  onAddBookmark,
  onDeleteBookmark,
  onOpenBookmark,
  onCopyUrl,
  onExportBookmark,
  onExportCurrentList,
}) => {
  const [viewMode, setViewMode] = useState<'rows' | 'strip'>('rows');
  const [openMenuId, setOpenMenuId] = useState<number | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState>(null);

  useEffect(() => {
    const closeAll = () => {
      setContextMenu(null);
      setOpenMenuId(null);
    };
    window.addEventListener('click', closeAll);
    return () => window.removeEventListener('click', closeAll);
  }, []);

  const getDomain = (url: string) => {
    try {
      const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;
      return new URL(normalized).hostname;
    } catch {
      return url;
    }
  };

  const handleEmptySpaceLeftClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      e.stopPropagation();
      setOpenMenuId(null);
      setContextMenu({ kind: 'empty', x: e.clientX, y: e.clientY });
    }
  };

  const handleEmptySpaceContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      e.preventDefault();
      e.stopPropagation();
      setOpenMenuId(null);
      setContextMenu({ kind: 'empty', x: e.clientX, y: e.clientY });
    }
  };

  const handleBookmarkRightClick = (bookmark: Bookmark, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onSelectBookmark(bookmark);
    setOpenMenuId(null);
    setContextMenu({ kind: 'bookmark', bookmark, x: e.clientX, y: e.clientY });
  };

  return (
    <section
      aria-label="Panel 2: Bookmarks List"
      className="w-full lg:w-[400px] xl:w-[440px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col min-h-0"
    >
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="text-xs font-semibold text-slate-600 block truncate">
            Panel 2 · {heading} ({bookmarks.length})
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex items-center p-0.5 bg-slate-200/70 rounded-md">
            <button
              type="button"
              onClick={() => setViewMode('rows')}
              title="Horizontal rows list"
              className={`p-1 rounded transition-colors ${
                viewMode === 'rows' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('strip')}
              title="Horizontal strip grid"
              className={`p-1 rounded transition-colors ${
                viewMode === 'strip' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={onAddBookmark}
            className="text-xs font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap shrink-0 flex items-center gap-1 px-1.5 py-1"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>
      </div>

      {/* Scroll area: clicking empty space opens Add Bookmark menu */}
      <div
        className="flex-1 overflow-y-auto flex flex-col"
        onClick={handleEmptySpaceLeftClick}
        onContextMenu={handleEmptySpaceContextMenu}
      >
        {loading ? (
          <div className="p-4 space-y-3">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-14 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : bookmarks.length === 0 ? (
          <div
            className="flex-1 p-8 text-center flex flex-col items-center justify-center cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              setContextMenu({ kind: 'empty', x: e.clientX, y: e.clientY });
            }}
          >
            <p className="text-sm font-medium text-slate-700 pointer-events-none">No bookmarks in this view</p>
            <p className="text-xs text-slate-500 mt-1 mb-4 pointer-events-none">
              Click anywhere here or use the button below to add a bookmark.
            </p>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAddBookmark();
              }}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap"
            >
              Add Bookmark
            </button>
          </div>
        ) : viewMode === 'strip' ? (
          <div
            className="flex-1 p-3 flex flex-wrap content-start gap-2.5"
            onClick={handleEmptySpaceLeftClick}
            onContextMenu={handleEmptySpaceContextMenu}
          >
            {bookmarks.map((b) => {
              const isSelected = b.id === selectedId;
              return (
                <div
                  key={b.id}
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectBookmark(b);
                    setOpenMenuId(null);
                    setContextMenu(null);
                  }}
                  onContextMenu={(e) => handleBookmarkRightClick(b, e)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectBookmark(b);
                    }
                  }}
                  className={`w-[188px] p-2.5 rounded-md border text-left cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-blue-500 bg-blue-50/70'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="text-sm font-medium text-slate-900 truncate">{b.title}</div>
                  <div className="text-xs font-mono text-slate-500 truncate mt-0.5">{getDomain(b.url)}</div>
                  <div className="mt-2 flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenBookmark(b, 'xdg-open');
                      }}
                      className="text-xs text-blue-600 hover:underline flex items-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCopyUrl(b.url);
                      }}
                      className="text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      Copy
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex-1 flex flex-col">
            <div className="divide-y divide-slate-100">
              {bookmarks.map((b) => {
                const isSelected = b.id === selectedId;
                const menuOpen = openMenuId === b.id;
                return (
                  <div
                    key={b.id}
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectBookmark(b);
                      setOpenMenuId(null);
                      setContextMenu(null);
                    }}
                    onContextMenu={(e) => handleBookmarkRightClick(b, e)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectBookmark(b);
                      }
                    }}
                    className={`relative px-4 py-3 cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-sm font-medium truncate ${
                            isSelected ? 'text-blue-900' : 'text-slate-900'
                          }`}
                        >
                          {b.title}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 truncate">
                          <span className="font-mono truncate">{getDomain(b.url)}</span>
                          {b.tags.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{b.tags.map((t) => `#${t}`).join(' / ')}</span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Quick Action Menu: Open Default / Choose Browser / Copy / Export Bookmark */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCopyUrl(b.url);
                          }}
                          title="Copy link address"
                          className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-white rounded"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>

                        <div className="relative">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectBookmark(b);
                              setContextMenu(null);
                              setOpenMenuId(menuOpen ? null : b.id);
                            }}
                            title="Open link or export bookmark"
                            className="flex items-center gap-0.5 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 rounded whitespace-nowrap"
                          >
                            <Globe className="w-3 h-3 text-blue-600" />
                            <span>Open</span>
                            <ChevronDown className="w-3 h-3 text-slate-400" />
                          </button>

                          {menuOpen && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="absolute right-0 mt-1 w-60 bg-white border border-slate-200 rounded-md shadow-lg z-30 py-1"
                            >
                              {LINUX_BROWSERS.map((br) => (
                                <button
                                  key={br.id}
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    onOpenBookmark(b, br.binary);
                                  }}
                                  className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center justify-between"
                                >
                                  <span className="truncate">{br.label}</span>
                                  <ExternalLink className="w-3 h-3 shrink-0 opacity-60" />
                                </button>
                              ))}
                              <div className="my-1 border-t border-slate-100" />
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onCopyUrl(b.url);
                                }}
                                className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                              >
                                <Copy className="w-3 h-3" />
                                Copy Link Address
                              </button>
                              <div className="my-1 border-t border-slate-100" />
                              <div className="px-3 py-1 text-[11px] font-semibold text-slate-400">
                                Export Bookmark
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onExportBookmark(b, 'pdf');
                                }}
                                className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
                              >
                                <FileText className="w-3 h-3 text-blue-600" />
                                Export Bookmark PDF (.pdf)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onExportBookmark(b, 'csv');
                                }}
                                className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
                              >
                                <FileSpreadsheet className="w-3 h-3 text-slate-500" />
                                Export Bookmark CSV (.csv)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onExportBookmark(b, 'ods');
                                }}
                                className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
                              >
                                <FileSpreadsheet className="w-3 h-3 text-emerald-600" />
                                Export Bookmark LibreOffice (.ods)
                              </button>
                              <div className="my-1 border-t border-slate-100" />
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onDeleteBookmark(b);
                                }}
                                className="w-full text-left px-3 py-1.5 text-xs text-red-600 hover:bg-red-50 flex items-center gap-2"
                              >
                                <Trash2 className="w-3 h-3" />
                                Delete Bookmark
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {/* Dedicated clickable empty space below rows */}
            <div
              onClick={handleEmptySpaceLeftClick}
              onContextMenu={handleEmptySpaceContextMenu}
              className="flex-1 min-h-[120px] px-4 py-6 text-center text-xs text-slate-400 hover:text-slate-600 cursor-pointer transition-colors"
            >
              Left-click empty space to add a bookmark
            </div>
          </div>
        )}
      </div>

      {/* Floating Menu for Empty Space Left-Click or Bookmark Right-Click */}
      {contextMenu && (
        <div
          style={{
            left: Math.min(contextMenu.x, window.innerWidth - 260),
            top: Math.min(contextMenu.y, window.innerHeight - 360),
          }}
          onClick={(e) => e.stopPropagation()}
          className="fixed w-64 bg-white border border-slate-200 rounded-md shadow-xl z-50 py-1 text-xs"
        >
          {contextMenu.kind === 'empty' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setContextMenu(null);
                  onAddBookmark();
                }}
                className="w-full text-left px-3 py-2 text-slate-800 font-medium hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
              >
                <Plus className="w-3.5 h-3.5 text-blue-600" />
                Add Bookmark Here...
              </button>
              {bookmarks.length > 0 && (
                <>
                  <div className="my-1 border-t border-slate-100" />
                  <div className="px-3 py-1 text-[11px] font-semibold text-slate-400">
                    Export Current List
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setContextMenu(null);
                      onExportCurrentList('pdf');
                    }}
                    className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
                  >
                    <FileText className="w-3.5 h-3.5 text-blue-600" />
                    Export Per-Page PDF (.pdf)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setContextMenu(null);
                      onExportCurrentList('csv');
                    }}
                    className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
                    Export CSV (.csv)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setContextMenu(null);
                      onExportCurrentList('ods');
                    }}
                    className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    Export LibreOffice Calc (.ods)
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setContextMenu(null);
                  onAddBookmark();
                }}
                className="w-full text-left px-3 py-2 text-slate-800 font-medium hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
              >
                <Plus className="w-3.5 h-3.5 text-blue-600" />
                Add Bookmark...
              </button>
              <div className="my-1 border-t border-slate-100" />
              <div className="px-3 py-1 text-[11px] font-semibold text-slate-400">Open With</div>
              {LINUX_BROWSERS.slice(0, 4).map((br) => (
                <button
                  key={br.id}
                  type="button"
                  onClick={() => {
                    const bm = contextMenu.bookmark;
                    setContextMenu(null);
                    onOpenBookmark(bm, br.binary);
                  }}
                  className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center justify-between"
                >
                  <span className="truncate">{br.label}</span>
                  <ExternalLink className="w-3 h-3 opacity-60 shrink-0" />
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  const bm = contextMenu.bookmark;
                  setContextMenu(null);
                  onCopyUrl(bm.url);
                }}
                className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-slate-50 flex items-center gap-2"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Link Address
              </button>
              <div className="my-1 border-t border-slate-100" />
              <div className="px-3 py-1 text-[11px] font-semibold text-slate-400">Export Bookmark</div>
              <button
                type="button"
                onClick={() => {
                  const bm = contextMenu.bookmark;
                  setContextMenu(null);
                  onExportBookmark(bm, 'pdf');
                }}
                className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
              >
                <FileText className="w-3.5 h-3.5 text-blue-600" />
                Export Bookmark PDF (.pdf)
              </button>
              <button
                type="button"
                onClick={() => {
                  const bm = contextMenu.bookmark;
                  setContextMenu(null);
                  onExportBookmark(bm, 'csv');
                }}
                className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
                Export Bookmark CSV (.csv)
              </button>
              <button
                type="button"
                onClick={() => {
                  const bm = contextMenu.bookmark;
                  setContextMenu(null);
                  onExportBookmark(bm, 'ods');
                }}
                className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                Export Bookmark LibreOffice (.ods)
              </button>
              <div className="my-1 border-t border-slate-100" />
              <button
                type="button"
                onClick={() => {
                  const bm = contextMenu.bookmark;
                  setContextMenu(null);
                  onDeleteBookmark(bm);
                }}
                className="w-full text-left px-3 py-1.5 text-red-600 hover:bg-red-50 flex items-center gap-2"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Bookmark
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
};
