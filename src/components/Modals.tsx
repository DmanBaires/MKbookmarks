import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { Folder } from '../types';

interface FolderModalProps {
  title: string;
  initialName?: string;
  onClose: () => void;
  onSubmit: (name: string) => Promise<void>;
}

export const FolderModal: React.FC<FolderModalProps> = ({
  title,
  initialName = '',
  onClose,
  onSubmit,
}) => {
  const [name, setName] = useState(initialName);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onSubmit(name.trim());
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-50">
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-md p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-semibold text-slate-900">{title}</h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Folder Name</label>
            <input
              autoFocus
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Linux Utilities"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !name.trim()}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md disabled:opacity-50"
            >
              {busy ? 'Saving...' : 'Save Folder'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface BookmarkModalProps {
  folders: Folder[];
  defaultFolderId: number;
  onClose: () => void;
  onSubmit: (data: {
    folderId: number;
    title: string;
    url: string;
    tags: string[];
    description: string;
    thumbnailUrl: string;
    autoFetchThumbnail: boolean;
  }) => Promise<void>;
}

export const BookmarkModal: React.FC<BookmarkModalProps> = ({
  folders,
  defaultFolderId,
  onClose,
  onSubmit,
}) => {
  const [folderId, setFolderId] = useState(defaultFolderId);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [tags, setTags] = useState('');
  const [description, setDescription] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [thumbnailName, setThumbnailName] = useState('');
  const [autoFetchThumbnail, setAutoFetchThumbnail] = useState(true);
  const [busy, setBusy] = useState(false);

  const handleThumbPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setThumbnailName(file.name);
    const reader = new FileReader();
    reader.onload = () => setThumbnailUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setBusy(true);
    try {
      await onSubmit({
        folderId,
        title: title.trim() || url.trim(),
        url: url.trim(),
        tags: tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        description,
        thumbnailUrl,
        autoFetchThumbnail,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-50">
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-lg p-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-semibold text-slate-900">Add New Bookmark</h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Folder Category</label>
            <select
              value={folderId}
              onChange={(e) => setFolderId(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:border-blue-500"
            >
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.path}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Bookmark Name</label>
            <input
              autoFocus
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Debian Wiki — XFCE"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">URL</label>
            <input
              required
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://wiki.debian.org/Xfce"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Hierarchical Tags (comma-separated)
            </label>
            <input
              type="text"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="linux/debian, linux/xfce, docs/wiki"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Thumbnail Image</label>
            <div className="flex items-center gap-2.5">
              <label className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 rounded-md cursor-pointer whitespace-nowrap">
                Upload Thumbnail...
                <input type="file" accept="image/*" onChange={handleThumbPick} className="hidden" />
              </label>
              <span className="text-xs text-slate-500 truncate flex-1">
                {thumbnailName || 'No image selected'}
              </span>
              {thumbnailUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setThumbnailUrl('');
                    setThumbnailName('');
                  }}
                  className="text-xs text-red-600 hover:underline"
                >
                  Clear
                </button>
              )}
            </div>
            <label className="mt-2 flex items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={autoFetchThumbnail}
                onChange={(e) => setAutoFetchThumbnail(e.target.checked)}
                className="rounded border-slate-300"
              />
              Auto-fetch website thumbnail if no image uploaded
            </label>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description or notes..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !url.trim()}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md disabled:opacity-50"
            >
              {busy ? 'Creating...' : 'Create Bookmark'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface SmartFolderModalProps {
  onClose: () => void;
  onSubmit: (data: {
    name: string;
    includeTags: string[];
    excludeTags: string[];
    matchMode: 'ALL' | 'ANY';
  }) => Promise<void>;
}

export const SmartFolderModal: React.FC<SmartFolderModalProps> = ({ onClose, onSubmit }) => {
  const [name, setName] = useState('');
  const [includeTags, setIncludeTags] = useState('');
  const [excludeTags, setExcludeTags] = useState('');
  const [matchMode, setMatchMode] = useState<'ALL' | 'ANY'>('ALL');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onSubmit({
        name: name.trim(),
        includeTags: includeTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        excludeTags: excludeTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        matchMode,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/40 flex items-center justify-center p-4 z-50">
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-md p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-semibold text-slate-900">Create Smart Folder</h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Smart Folder Name</label>
            <input
              autoFocus
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Debian Docs"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Include Tag Prefixes (comma-separated)
            </label>
            <input
              type="text"
              value={includeTags}
              onChange={(e) => setIncludeTags(e.target.value)}
              placeholder="linux/debian, docs"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Exclude Tag Prefixes (optional)
            </label>
            <input
              type="text"
              value={excludeTags}
              onChange={(e) => setExcludeTags(e.target.value)}
              placeholder="archived"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Combination Logic</label>
            <select
              value={matchMode}
              onChange={(e) => setMatchMode(e.target.value === 'ANY' ? 'ANY' : 'ALL')}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md bg-white focus:outline-none focus:border-blue-500"
            >
              <option value="ALL">Match ALL include tags (AND)</option>
              <option value="ANY">Match ANY include tag (OR)</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !name.trim()}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md disabled:opacity-50"
            >
              {busy ? 'Creating...' : 'Create Smart Folder'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
