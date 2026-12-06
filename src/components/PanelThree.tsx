import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  FileText,
  Folder as FolderIcon,
  Globe,
  Image as ImageIcon,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { LINUX_BROWSERS, type Bookmark, type Folder } from '../types';

interface PanelThreeProps {
  bookmark: Bookmark | null;
  folders: Folder[];
  allTags: string[];
  onSave: (
    id: number,
    patch: {
      folderId: number;
      title: string;
      url: string;
      description: string;
      thumbnailUrl: string;
      tags: string[];
    },
  ) => Promise<void>;
  onDelete: (bookmark: Bookmark) => void;
  onFetchThumbnail: (id: number, url: string) => Promise<void>;
  onOpenBookmark: (bookmark: Bookmark, browserBinary: string) => void;
  onCopyUrl: (url: string) => void;
  onExportSinglePdf: (id: number) => void;
}

export const PanelThree: React.FC<PanelThreeProps> = ({
  bookmark,
  folders,
  allTags,
  onSave,
  onDelete,
  onFetchThumbnail,
  onOpenBookmark,
  onCopyUrl,
  onExportSinglePdf,
}) => {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [folderId, setFolderId] = useState<number>(0);
  const [tagsInput, setTagsInput] = useState('');
  const [description, setDescription] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [fetchingThumb, setFetchingThumb] = useState(false);
  const [browserMenuOpen, setBrowserMenuOpen] = useState(false);
  const [imgError, setImgError] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!bookmark) return;
    setTitle(bookmark.title);
    setUrl(bookmark.url);
    setFolderId(bookmark.folder_id);
    setTagsInput(bookmark.tags.join(', '));
    setDescription(bookmark.description);
    setThumbnailUrl(bookmark.thumbnail_url);
    setImgError(false);
    setBrowserMenuOpen(false);
  }, [bookmark]);

  if (!bookmark) {
    return (
      <section
        aria-label="Panel 3: Bookmark Inspector"
        className="flex-1 bg-slate-50/50 flex items-center justify-center p-8 min-w-0"
      >
        <div className="max-w-sm text-center">
          <Globe className="w-8 h-8 text-slate-300 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-slate-800">Panel 3 · Bookmark Inspector</h2>
          <p className="text-sm text-slate-500 mt-1">
            Select a bookmark in Panel 2 to view and edit its title, clickable URL, thumbnail, hierarchical tags, and notes.
          </p>
        </div>
      </section>
    );
  }

  const normalizedHref = /^https?:\/\//i.test(url) ? url : `https://${url}`;

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSaving(true);
    try {
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      await onSave(bookmark.id, {
        folderId,
        title,
        url,
        description,
        thumbnailUrl,
        tags,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUri = String(reader.result || '');
      setThumbnailUrl(dataUri);
      setImgError(false);
      await onSave(bookmark.id, {
        folderId,
        title,
        url,
        description,
        thumbnailUrl: dataUri,
        tags: tagsInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleFetchThumb = async () => {
    setFetchingThumb(true);
    try {
      await onFetchThumbnail(bookmark.id, url);
    } finally {
      setFetchingThumb(false);
    }
  };

  const appendSuggestedTag = (tag: string) => {
    const current = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (!current.includes(tag)) {
      setTagsInput([...current, tag].join(', '));
    }
  };

  return (
    <section
      aria-label="Panel 3: Bookmark Inspector and Editor"
      className="flex-1 bg-white overflow-y-auto min-w-0"
    >
      <form onSubmit={handleSave} className="max-w-3xl mx-auto p-6 space-y-5">
        {/* Top Folder Category Header (also matches PDF page header) */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-md">
          <div className="flex items-center gap-2 text-xs text-slate-700 min-w-0">
            <FolderIcon className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="font-semibold text-slate-600 shrink-0">Folder Category:</span>
            <select
              value={folderId}
              onChange={(e) => setFolderId(Number(e.target.value))}
              className="bg-transparent font-medium text-slate-900 focus:outline-none truncate max-w-xs"
            >
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.path}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onExportSinglePdf(bookmark.id)}
              className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 rounded whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-slate-500" />
              Export Page PDF
            </button>
          </div>
        </div>

        {/* Bookmark Name */}
        <div>
          <label htmlFor="bm-title" className="block text-xs font-semibold text-slate-600 mb-1.5">
            Bookmark Name
          </label>
          <input
            id="bm-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-3 py-2 text-base font-semibold text-slate-900 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
            placeholder="Enter bookmark title..."
          />
        </div>

        {/* Bookmark URL + Browser Open Dropdown + Copy */}
        <div>
          <label htmlFor="bm-url" className="block text-xs font-semibold text-slate-600 mb-1.5">
            Website URL
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id="bm-url"
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="flex-1 min-w-[220px] px-3 py-2 text-sm font-mono text-slate-800 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
              placeholder="https://example.org"
            />

            <button
              type="button"
              onClick={() => onOpenBookmark(bookmark, 'xdg-open')}
              className="px-3 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Link
            </button>

            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setBrowserMenuOpen((v) => !v)}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 rounded-md flex items-center gap-1.5 whitespace-nowrap"
              >
                <Globe className="w-3.5 h-3.5 text-slate-500" />
                Choose Browser
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {browserMenuOpen && (
                <div className="absolute right-0 mt-1 w-64 bg-white border border-slate-200 rounded-md shadow-lg z-30 py-1">
                  {LINUX_BROWSERS.map((br) => (
                    <button
                      key={br.id}
                      type="button"
                      onClick={() => {
                        setBrowserMenuOpen(false);
                        onOpenBookmark({ ...bookmark, url }, br.binary);
                      }}
                      className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700 flex items-center justify-between"
                    >
                      <span>{br.label}</span>
                      <ExternalLink className="w-3 h-3 opacity-60" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => onCopyUrl(url)}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 rounded-md flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Copy className="w-3.5 h-3.5 text-slate-500" />
              Copy URL
            </button>
          </div>

          {/* Clickable URL display */}
          <div className="mt-1.5 text-xs">
            <a
              href={normalizedHref}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-blue-600 hover:underline break-all inline-flex items-center gap-1"
            >
              <span>{normalizedHref}</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          </div>
        </div>

        {/* Thumbnail Preview (Fetched or Uploaded) */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-xs font-semibold text-slate-600">Page Thumbnail</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleFetchThumb}
                disabled={fetchingThumb}
                className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 rounded flex items-center gap-1.5 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${fetchingThumb ? 'animate-spin' : ''}`} />
                {fetchingThumb ? 'Fetching...' : 'Fetch from Website'}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 rounded flex items-center gap-1.5 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Thumbnail
              </button>
              {thumbnailUrl && (
                <button
                  type="button"
                  onClick={async () => {
                    setThumbnailUrl('');
                    setImgError(false);
                    await onSave(bookmark.id, {
                      folderId,
                      title,
                      url,
                      description,
                      thumbnailUrl: '',
                      tags: tagsInput
                        .split(',')
                        .map((t) => t.trim())
                        .filter(Boolean),
                    });
                  }}
                  className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-red-600 bg-white border border-slate-200 hover:border-red-200 rounded whitespace-nowrap"
                >
                  Clear
                </button>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleUploadFile}
                className="hidden"
              />
            </div>
          </div>

          <div className="aspect-[4/3] max-h-[260px] w-full bg-slate-50 border border-slate-200 rounded-md overflow-hidden flex items-center justify-center">
            {thumbnailUrl && !imgError ? (
              <img
                src={thumbnailUrl}
                alt={`Preview thumbnail for ${title}`}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-contain"
              />
            ) : (
              <div className="text-center px-6">
                <ImageIcon className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-xs font-medium text-slate-600">No thumbnail attached</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Fetch OpenGraph preview automatically or upload a custom image.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Hierarchical Tags */}
        <div>
          <label htmlFor="bm-tags" className="block text-xs font-semibold text-slate-600 mb-1.5">
            Hierarchical Tags <span className="font-normal text-slate-400">(use slashes like linux/debian, dev/gtk)</span>
          </label>
          <input
            id="bm-tags"
            type="text"
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
            className="w-full px-3 py-2 text-sm font-mono text-slate-800 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
            placeholder="linux/debian, docs/official"
          />
          {allTags.length > 0 && (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
              <span className="text-slate-400">Quick add:</span>
              {allTags.slice(0, 8).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => appendSuggestedTag(t)}
                  className="hover:text-blue-600 hover:underline font-mono"
                >
                  #{t}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Editable Description / Notes */}
        <div>
          <label htmlFor="bm-desc" className="block text-xs font-semibold text-slate-600 mb-1.5">
            Description &amp; Notes
          </label>
          <textarea
            id="bm-desc"
            rows={6}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3 py-2.5 text-sm text-slate-800 leading-relaxed bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-500"
            placeholder="Add description, credentials hints, usage notes, or reference context..."
          />
        </div>

        {/* Footer Actions */}
        <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md flex items-center gap-1.5 whitespace-nowrap"
            >
              {savedNotice ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
              {saving ? 'Saving...' : savedNotice ? 'Saved' : 'Save Changes'}
            </button>
            <span className="text-xs text-slate-400 tabular-nums">
              Updated {bookmark.updated_at}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onDelete(bookmark)}
            className="px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 rounded-md flex items-center gap-1.5 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete Bookmark
          </button>
        </div>
      </form>
    </section>
  );
};
