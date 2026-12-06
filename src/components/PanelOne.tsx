import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark as BookmarkIcon,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Folder as FolderIcon,
  FolderPlus,
  Hash,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { Folder, SelectionFilter, SmartFolder } from '../types';

interface PanelOneProps {
  folders: Folder[];
  smartFolders: SmartFolder[];
  tags: string[];
  allCount: number;
  filter: SelectionFilter;
  onSelectFilter: (next: SelectionFilter) => void;
  onCreateFolder: (parentId: number | null) => void;
  onRenameFolder: (folder: Folder) => void;
  onDeleteFolder: (folder: Folder) => void;
  onAddBookmarkToFolder: (folderId: number) => void;
  onExportFolder: (folder: Folder, fmt: 'pdf' | 'csv' | 'ods') => void;
  onCreateSmartFolder: () => void;
  onDeleteSmartFolder: (sf: SmartFolder) => void;
}

interface TagNode {
  segment: string;
  fullPath: string;
  children: TagNode[];
}

function buildTagTree(tagPaths: string[]): TagNode[] {
  const roots: TagNode[] = [];
  for (const full of tagPaths) {
    const parts = full.split('/').filter(Boolean);
    let currentList = roots;
    let accum = '';
    for (const part of parts) {
      accum = accum ? `${accum}/${part}` : part;
      let existing = currentList.find((n) => n.segment === part);
      if (!existing) {
        existing = { segment: part, fullPath: accum, children: [] };
        currentList.push(existing);
      }
      currentList = existing.children;
    }
  }
  return roots;
}

export const PanelOne: React.FC<PanelOneProps> = ({
  folders,
  smartFolders,
  tags,
  allCount,
  filter,
  onSelectFilter,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onAddBookmarkToFolder,
  onExportFolder,
  onCreateSmartFolder,
  onDeleteSmartFolder,
}) => {
  const [collapsedFolders, setCollapsedFolders] = useState<Record<number, boolean>>({});
  const [collapsedTags, setCollapsedTags] = useState<Record<string, boolean>>({});
  const [folderContextMenu, setFolderContextMenu] = useState<{
    folder: Folder;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    const closeMenu = () => setFolderContextMenu(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, []);

  const childrenByParent = useMemo(() => {
    const map = new Map<number | null, Folder[]>();
    for (const f of folders) {
      const list = map.get(f.parent_id) ?? [];
      list.push(f);
      map.set(f.parent_id, list);
    }
    return map;
  }, [folders]);

  const tagTree = useMemo(() => buildTagTree(tags), [tags]);

  const toggleFolderCollapse = (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setCollapsedFolders((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleTagCollapse = (path: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCollapsedTags((prev) => ({ ...prev, [path]: !prev[path] }));
  };

  const renderFolderTree = (parentId: number | null, depth: number) => {
    const list = childrenByParent.get(parentId) ?? [];
    return list.map((f) => {
      const hasChildren = (childrenByParent.get(f.id)?.length ?? 0) > 0;
      const isCollapsed = Boolean(collapsedFolders[f.id]);
      const isSelected = filter.mode === 'folder' && filter.folderId === f.id;

      return (
        <div key={f.id}>
          <div
            role="button"
            tabIndex={0}
            onClick={() => onSelectFilter({ mode: 'folder', folderId: f.id, label: f.path })}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setFolderContextMenu({ folder: f, x: e.clientX, y: e.clientY });
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectFilter({ mode: 'folder', folderId: f.id, label: f.path });
              }
            }}
            style={{ paddingLeft: `${12 + depth * 14}px` }}
            className={`group flex items-center justify-between gap-1.5 pr-2 py-1.5 text-sm cursor-pointer transition-colors ${
              isSelected
                ? 'bg-blue-50 text-blue-700 font-medium'
                : 'text-slate-700 hover:bg-slate-100/80'
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {hasChildren ? (
                <button
                  type="button"
                  onClick={(e) => toggleFolderCollapse(f.id, e)}
                  className="p-0.5 text-slate-400 hover:text-slate-700 shrink-0"
                  aria-label={isCollapsed ? 'Expand folder' : 'Collapse folder'}
                >
                  {isCollapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              ) : (
                <span className="w-4 shrink-0" />
              )}
              <FolderIcon className={`w-4 h-4 shrink-0 ${isSelected ? 'text-blue-600' : 'text-slate-400'}`} />
              <span className="truncate">{f.name}</span>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <div className="hidden group-hover:flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddBookmarkToFolder(f.id);
                  }}
                  title="Add bookmark to this folder"
                  className="p-1 text-slate-500 hover:text-blue-700 hover:bg-white rounded"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCreateFolder(f.id);
                  }}
                  title="Create subfolder"
                  className="p-1 text-slate-500 hover:text-blue-700 hover:bg-white rounded"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    setFolderContextMenu({ folder: f, x: rect.left, y: rect.bottom + 4 });
                  }}
                  title="Export folder or folder actions"
                  className="p-1 text-slate-500 hover:text-blue-700 hover:bg-white rounded"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRenameFolder(f);
                  }}
                  title="Rename folder"
                  className="p-1 text-slate-500 hover:text-slate-900 hover:bg-white rounded"
                >
                  <Pencil className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteFolder(f);
                  }}
                  title="Delete folder"
                  className="p-1 text-slate-500 hover:text-red-600 hover:bg-white rounded"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
              <span className="text-xs text-slate-400 tabular-nums pl-1">{f.bookmark_count}</span>
            </div>
          </div>
          {hasChildren && !isCollapsed && renderFolderTree(f.id, depth + 1)}
        </div>
      );
    });
  };

  const renderTagTree = (nodes: TagNode[], depth: number) => {
    return nodes.map((node) => {
      const hasChildren = node.children.length > 0;
      const isCollapsed = Boolean(collapsedTags[node.fullPath]);
      const isSelected = filter.mode === 'tag' && filter.tag === node.fullPath;

      return (
        <div key={node.fullPath}>
          <div
            role="button"
            tabIndex={0}
            onClick={() => onSelectFilter({ mode: 'tag', tag: node.fullPath, label: `#${node.fullPath}` })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectFilter({ mode: 'tag', tag: node.fullPath, label: `#${node.fullPath}` });
              }
            }}
            style={{ paddingLeft: `${12 + depth * 14}px` }}
            className={`flex items-center gap-1.5 pr-3 py-1.5 text-sm cursor-pointer transition-colors ${
              isSelected
                ? 'bg-blue-50 text-blue-700 font-medium'
                : 'text-slate-700 hover:bg-slate-100/80'
            }`}
          >
            {hasChildren ? (
              <button
                type="button"
                onClick={(e) => toggleTagCollapse(node.fullPath, e)}
                className="p-0.5 text-slate-400 hover:text-slate-700 shrink-0"
                aria-label={isCollapsed ? 'Expand tag' : 'Collapse tag'}
              >
                {isCollapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            ) : (
              <span className="w-4 shrink-0" />
            )}
            <Hash className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-blue-600' : 'text-slate-400'}`} />
            <span className="truncate">{node.segment}</span>
          </div>
          {hasChildren && !isCollapsed && renderTagTree(node.children, depth + 1)}
        </div>
      );
    });
  };

  return (
    <aside
      aria-label="Panel 1: Folders, Smart Folders, and Hierarchical Tags"
      className="w-full lg:w-[272px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col min-h-0"
    >
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-600">Panel 1 · Library Tree</span>
        <button
          type="button"
          onClick={() => onCreateFolder(null)}
          className="text-xs font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap shrink-0 flex items-center gap-1"
        >
          <Plus className="w-3.5 h-3.5" />
          New Folder
        </button>
      </div>

      <div className="flex-1 overflow-y-auto py-2 space-y-5">
        {/* All Bookmarks */}
        <div>
          <button
            type="button"
            onClick={() => onSelectFilter({ mode: 'all' })}
            className={`w-full flex items-center justify-between px-4 py-1.5 text-sm transition-colors ${
              filter.mode === 'all'
                ? 'bg-blue-50 text-blue-700 font-medium'
                : 'text-slate-700 hover:bg-slate-100/80'
            }`}
          >
            <span className="flex items-center gap-2">
              <BookmarkIcon className="w-4 h-4 shrink-0" />
              All Bookmarks
            </span>
            <span className="text-xs text-slate-400 tabular-nums">{allCount}</span>
          </button>
        </div>

        {/* Folders Tree */}
        <div>
          <div className="px-4 pb-1.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Folders &amp; Categories</span>
            <button
              type="button"
              onClick={() => onCreateFolder(null)}
              title="Add root folder"
              className="p-0.5 text-slate-400 hover:text-slate-700"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </div>
          {folders.length === 0 ? (
            <p className="px-4 py-2 text-xs text-slate-400">No folders yet.</p>
          ) : (
            renderFolderTree(null, 0)
          )}
        </div>

        {/* Smart Folders */}
        <div>
          <div className="px-4 pb-1.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Smart Folders</span>
            <button
              type="button"
              onClick={onCreateSmartFolder}
              title="Create smart folder"
              className="p-0.5 text-slate-400 hover:text-slate-700"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          {smartFolders.length === 0 ? (
            <p className="px-4 py-1 text-xs text-slate-400">No smart folders.</p>
          ) : (
            smartFolders.map((sf) => {
              const isSelected = filter.mode === 'smart' && filter.smartId === sf.id;
              return (
                <div
                  key={sf.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectFilter({ mode: 'smart', smartId: sf.id, label: sf.name })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectFilter({ mode: 'smart', smartId: sf.id, label: sf.name });
                    }
                  }}
                  className={`group flex items-center justify-between px-4 py-1.5 text-sm cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-blue-50 text-blue-700 font-medium'
                      : 'text-slate-700 hover:bg-slate-100/80'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Sparkles className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-blue-600' : 'text-slate-400'}`} />
                      <span className="truncate">{sf.name}</span>
                    </div>
                    <div className="pl-5 text-[11px] text-slate-400 truncate">
                      {sf.match_mode} · {sf.include_tags.map((t) => `#${t}`).join(', ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSmartFolder(sf);
                    }}
                    title="Delete smart folder"
                    className="hidden group-hover:block p-1 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Hierarchical Tags */}
        <div>
          <div className="px-4 pb-1.5">
            <span className="text-xs font-semibold text-slate-500">Hierarchical Tags</span>
          </div>
          {tagTree.length === 0 ? (
            <p className="px-4 py-1 text-xs text-slate-400">Add tags to bookmarks to build the tree.</p>
          ) : (
            renderTagTree(tagTree, 0)
          )}
        </div>
      </div>

      {/* Folder Right-Click / Export Folder Floating Menu */}
      {folderContextMenu && (
        <div
          style={{
            left: Math.min(folderContextMenu.x, window.innerWidth - 240),
            top: Math.min(folderContextMenu.y, window.innerHeight - 260),
          }}
          onClick={(e) => e.stopPropagation()}
          className="fixed w-56 bg-white border border-slate-200 rounded-md shadow-xl z-50 py-1 text-xs"
        >
          <div className="px-3 py-1.5 font-semibold text-slate-500 border-b border-slate-100 truncate">
            {folderContextMenu.folder.name}
          </div>
          <button
            type="button"
            onClick={() => {
              const f = folderContextMenu.folder;
              setFolderContextMenu(null);
              onAddBookmarkToFolder(f.id);
            }}
            className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Bookmark to Folder
          </button>
          <button
            type="button"
            onClick={() => {
              const f = folderContextMenu.folder;
              setFolderContextMenu(null);
              onCreateFolder(f.id);
            }}
            className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            Create Subfolder
          </button>
          <div className="my-1 border-t border-slate-100" />
          <div className="px-3 py-1 text-[11px] font-semibold text-slate-400">Export Folder</div>
          <button
            type="button"
            onClick={() => {
              const f = folderContextMenu.folder;
              setFolderContextMenu(null);
              onExportFolder(f, 'pdf');
            }}
            className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
          >
            <FileText className="w-3.5 h-3.5 text-blue-600" />
            Export Folder PDF (.pdf)
          </button>
          <button
            type="button"
            onClick={() => {
              const f = folderContextMenu.folder;
              setFolderContextMenu(null);
              onExportFolder(f, 'csv');
            }}
            className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
            Export Folder CSV (.csv)
          </button>
          <button
            type="button"
            onClick={() => {
              const f = folderContextMenu.folder;
              setFolderContextMenu(null);
              onExportFolder(f, 'ods');
            }}
            className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center gap-2"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            Export Folder LibreOffice (.ods)
          </button>
          <div className="my-1 border-t border-slate-100" />
          <button
            type="button"
            onClick={() => {
              const f = folderContextMenu.folder;
              setFolderContextMenu(null);
              onRenameFolder(f);
            }}
            className="w-full text-left px-3 py-1.5 text-slate-700 hover:bg-slate-50 flex items-center gap-2"
          >
            <Pencil className="w-3.5 h-3.5" />
            Rename Folder
          </button>
          <button
            type="button"
            onClick={() => {
              const f = folderContextMenu.folder;
              setFolderContextMenu(null);
              onDeleteFolder(f);
            }}
            className="w-full text-left px-3 py-1.5 text-red-600 hover:bg-red-50 flex items-center gap-2"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete Folder
          </button>
        </div>
      )}
    </aside>
  );
};
