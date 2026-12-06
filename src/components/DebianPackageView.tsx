import React, { useState } from 'react';
import { Check, Copy, Download, FileArchive, Package, Terminal } from 'lucide-react';

export const DebianPackageView: React.FC = () => {
  const [copiedCmd, setCopiedCmd] = useState(false);

  const installCommand = 'sudo apt update && sudo apt install ./marktree_1.0.0_all.deb';

  const copyCommand = async () => {
    try {
      await navigator.clipboard.writeText(installCommand);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Ignore clipboard rejection
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50">
      <div className="max-w-5xl mx-auto px-6 py-8 space-y-8">
        {/* Hero Header */}
        <div className="bg-white border border-slate-200 rounded-lg p-6 md:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="text-xs font-medium text-slate-500">
              Debian 13 (Trixie) · MX Linux 25.3 · XFCE 4.20 · GTK 3.0
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Native GTK3 Debian Package &amp; Source Bundle
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              MarkTree is packaged as an installable <code className="font-mono text-slate-800">.deb</code> built with{' '}
              <code className="font-mono text-slate-800">dpkg-deb</code> for Debian 13, MX Linux 25.3, and XFCE 4.20 desktops.
              It uses Python 3, PyGObject GTK3, local SQLite FTS5 storage, and PangoCairo for per-page PDF exports.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row md:flex-col gap-2.5 shrink-0">
            <a
              href="/api/download/deb"
              className="px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Download marktree_1.0.0_all.deb
            </a>
            <a
              href="/api/download/source"
              className="px-4 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-slate-300 rounded-md flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <FileArchive className="w-4 h-4 text-slate-500" />
              Download GTK Source (.tar.gz)
            </a>
          </div>
        </div>

        {/* Installation Command */}
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-slate-600" />
              <h2 className="text-sm font-semibold text-slate-900">Install on Debian 13 or MX Linux 25.3</h2>
            </div>
            <button
              type="button"
              onClick={copyCommand}
              className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded flex items-center gap-1.5"
            >
              {copiedCmd ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCmd ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="p-3.5 bg-slate-900 text-slate-100 rounded-md text-xs font-mono overflow-x-auto">
            {installCommand}
          </pre>
          <p className="text-xs text-slate-500">
            After installation, launch <code className="font-mono text-slate-700">marktree</code> from the XFCE Applications menu under Internet / Accessories, or run <code className="font-mono text-slate-700">marktree</code> in terminal.
          </p>
        </div>

        {/* Package Manifest & Architecture Details */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-slate-600" />
              <h3 className="text-sm font-semibold text-slate-900">Debian Package Contents</h3>
            </div>
            <ul className="text-xs font-mono text-slate-600 space-y-1.5">
              <li>/usr/bin/marktree</li>
              <li>/usr/share/marktree/marktree_app/ui.py</li>
              <li>/usr/share/marktree/marktree_app/db.py</li>
              <li>/usr/share/marktree/marktree_app/browsers.py</li>
              <li>/usr/share/marktree/marktree_app/thumbnails.py</li>
              <li>/usr/share/marktree/marktree_app/importer.py</li>
              <li>/usr/share/marktree/marktree_app/exporter.py</li>
              <li>/usr/share/applications/marktree.desktop</li>
              <li>/usr/share/icons/hicolor/scalable/apps/marktree.svg</li>
            </ul>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">XFCE 4.20 &amp; Debian 13 Dependencies</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Every dependency resolves cleanly from standard Debian 13 (Trixie) and MX Linux 25.3 main repositories with zero external pip packages required:
            </p>
            <div className="text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded p-3 space-y-1">
              <div>python3 (&gt;= 3.11)</div>
              <div>python3-gi · python3-gi-cairo</div>
              <div>gir1.2-gtk-3.0 · gir1.2-gdkpixbuf-2.0</div>
              <div>gir1.2-pango-1.0 · xdg-utils</div>
            </div>
            <p className="text-xs text-slate-500">
              Bookmarks and thumbnails persist securely in <code className="font-mono text-slate-700">~/.local/share/marktree/</code> with <code className="font-mono text-slate-700">0600</code> permissions on the SQLite FTS5 database.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
