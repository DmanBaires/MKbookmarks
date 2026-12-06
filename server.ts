import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { MarkTreeDatabase, type BookmarkRow } from './server/db.ts';
import { buildCsvBuffer, buildOdsBuffer, buildPdfBuffer } from './server/exporters.ts';

function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h === '::1' || h.endsWith('.local')) return true;
  if (net.isIPv4(h)) {
    const parts = h.split('.').map(Number);
    if (parts[0] === 127 || parts[0] === 10 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  }
  return false;
}

function parseNetscapeBookmarksHtml(htmlText: string): Array<{
  folderParts: string[];
  title: string;
  url: string;
}> {
  const results: Array<{ folderParts: string[]; title: string; url: string }> = [];
  const stack: string[] = [];
  let pendingFolder: string | null = null;

  const tokenRegex = /<(\/?)(dl|h3|a)\b([^>]*)>([^<]*)/gi;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(htmlText)) !== null) {
    const isClose = match[1] === '/';
    const tag = match[2].toLowerCase();
    const attrs = match[3] || '';
    const text = (match[4] || '').trim();

    if (tag === 'dl') {
      if (!isClose && pendingFolder) {
        stack.push(pendingFolder);
        pendingFolder = null;
      } else if (isClose && stack.length > 0) {
        stack.pop();
      }
    } else if (tag === 'h3' && !isClose) {
      if (text) pendingFolder = text;
    } else if (tag === 'a' && !isClose) {
      const hrefMatch = attrs.match(/href\s*=\s*["']([^"']+)["']/i);
      const href = hrefMatch?.[1]?.trim() ?? '';
      if (/^https?:\/\//i.test(href)) {
        results.push({
          folderParts: [...stack],
          title: text || href,
          url: href,
        });
      }
    }
  }
  return results;
}

async function startServer() {
  const app = express();
  const db = new MarkTreeDatabase();
  const port = 3000;

  app.use(express.json({ limit: '8mb' }));

  app.get('/api/workspace', (req, res) => {
    const folders = db.getFolders();
    const smartFolders = db.getSmartFolders();
    const tags = db.getAllTags();
    const allBookmarks = db.getAllBookmarks();
    res.json({ folders, smartFolders, tags, allCount: allBookmarks.length });
  });

  app.get('/api/bookmarks', (req, res) => {
    const mode = String(req.query.mode || 'all');
    const q = String(req.query.q || '').trim();
    let items: BookmarkRow[];
    if (q) {
      items = db.searchFullText(q);
    } else if (mode === 'folder' && req.query.folderId) {
      items = db.getBookmarksByFolder(Number(req.query.folderId));
    } else if (mode === 'tag' && req.query.tag) {
      items = db.getBookmarksByTagPrefix(String(req.query.tag));
    } else if (mode === 'smart' && req.query.smartId) {
      items = db.evaluateSmartFolder(Number(req.query.smartId));
    } else {
      items = db.getAllBookmarks();
    }
    res.json({ bookmarks: items });
  });

  app.post('/api/folders', (req, res) => {
    const name = String(req.body?.name || '').trim();
    const parentId = req.body?.parentId ? Number(req.body.parentId) : null;
    if (!name) {
      res.status(400).json({ error: 'Folder name is required' });
      return;
    }
    const id = db.createFolder(name, parentId);
    res.json({ id, folders: db.getFolders() });
  });

  app.patch('/api/folders/:id', (req, res) => {
    const id = Number(req.params.id);
    const name = String(req.body?.name || '').trim();
    if (!name) {
      res.status(400).json({ error: 'Folder name is required' });
      return;
    }
    db.renameFolder(id, name);
    res.json({ folders: db.getFolders() });
  });

  app.delete('/api/folders/:id', (req, res) => {
    db.deleteFolder(Number(req.params.id));
    res.json({ folders: db.getFolders() });
  });

  app.post('/api/smart-folders', (req, res) => {
    const name = String(req.body?.name || '').trim();
    const includeTags = Array.isArray(req.body?.includeTags) ? req.body.includeTags.map(String) : [];
    const excludeTags = Array.isArray(req.body?.excludeTags) ? req.body.excludeTags.map(String) : [];
    const matchMode = req.body?.matchMode === 'ANY' ? 'ANY' : 'ALL';
    if (!name) {
      res.status(400).json({ error: 'Smart folder name is required' });
      return;
    }
    const id = db.createSmartFolder({ name, includeTags, excludeTags, matchMode });
    res.json({ id, smartFolders: db.getSmartFolders() });
  });

  app.delete('/api/smart-folders/:id', (req, res) => {
    db.deleteSmartFolder(Number(req.params.id));
    res.json({ smartFolders: db.getSmartFolders() });
  });

  app.post('/api/bookmarks', (req, res) => {
    const folderId = Number(req.body?.folderId);
    const title = String(req.body?.title || '').trim();
    const url = String(req.body?.url || '').trim();
    const description = String(req.body?.description || '');
    const thumbnailUrl = String(req.body?.thumbnailUrl || '');
    const tags = Array.isArray(req.body?.tags) ? req.body.tags.map(String) : [];
    if (!folderId || !url) {
      res.status(400).json({ error: 'Folder and URL are required' });
      return;
    }
    const id = db.createBookmark({ folderId, title: title || url, url, description, tags, thumbnailUrl });
    res.json({ bookmark: db.getBookmark(id) });
  });

  app.patch('/api/bookmarks/:id', (req, res) => {
    const id = Number(req.params.id);
    const updated = db.updateBookmark(id, {
      folderId: req.body?.folderId !== undefined ? Number(req.body.folderId) : undefined,
      title: req.body?.title !== undefined ? String(req.body.title) : undefined,
      url: req.body?.url !== undefined ? String(req.body.url) : undefined,
      description: req.body?.description !== undefined ? String(req.body.description) : undefined,
      thumbnailUrl: req.body?.thumbnailUrl !== undefined ? String(req.body.thumbnailUrl) : undefined,
      tags: Array.isArray(req.body?.tags) ? req.body.tags.map(String) : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'Bookmark not found' });
      return;
    }
    res.json({ bookmark: updated });
  });

  app.delete('/api/bookmarks/:id', (req, res) => {
    db.deleteBookmark(Number(req.params.id));
    res.json({ ok: true });
  });

  app.post('/api/bookmarks/:id/fetch-thumbnail', async (req, res) => {
    const id = Number(req.params.id);
    const bookmark = db.getBookmark(id);
    if (!bookmark) {
      res.status(404).json({ error: 'Bookmark not found' });
      return;
    }
    const rawUrl = String(req.body?.url || bookmark.url).trim();
    const normalized = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    let parsed: URL;
    try {
      parsed = new URL(normalized);
    } catch {
      res.status(400).json({ error: 'Invalid URL' });
      return;
    }
    if (!['http:', 'https:'].includes(parsed.protocol) || isBlockedHost(parsed.hostname)) {
      res.status(400).json({ error: 'Blocked or unsupported URL host' });
      return;
    }

    const candidates: string[] = [];
    try {
      const pageResp = await fetch(parsed.toString(), {
        headers: { 'User-Agent': 'MarkTree/1.0' },
        signal: AbortSignal.timeout(6000),
      });
      const ctype = pageResp.headers.get('content-type') || '';
      if (ctype.includes('text/html')) {
        const html = (await pageResp.text()).slice(0, 200000);
        const ogMatch =
          html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)["'][^>]+content=["']([^"']+)["']/i) ||
          html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)["']/i) ||
          html.match(/<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]+href=["']([^"']+)["']/i);
        if (ogMatch?.[1]) {
          candidates.push(new URL(ogMatch[1], parsed).toString());
        }
      }
    } catch {
      // Fallback to /favicon.ico below
    }
    candidates.push(`${parsed.protocol}//${parsed.host}/favicon.ico`);

    for (const candidate of candidates) {
      try {
        const cUrl = new URL(candidate);
        if (isBlockedHost(cUrl.hostname)) continue;
        const imgResp = await fetch(cUrl.toString(), {
          headers: { 'User-Agent': 'MarkTree/1.0' },
          signal: AbortSignal.timeout(6000),
        });
        if (!imgResp.ok) continue;
        const mime = (imgResp.headers.get('content-type') || 'image/png').split(';')[0].trim();
        if (!mime.startsWith('image/')) continue;
        const buf = Buffer.from(await imgResp.arrayBuffer());
        if (buf.length < 32 || buf.length > 2 * 1024 * 1024) continue;
        const dataUri = `data:${mime};base64,${buf.toString('base64')}`;
        const updated = db.updateBookmark(id, { thumbnailUrl: dataUri });
        res.json({ bookmark: updated, sourceUrl: candidate });
        return;
      } catch {
        // Try next candidate
      }
    }

    res.status(422).json({ error: 'Could not fetch thumbnail image from target site; try uploading a custom image.' });
  });

  app.post('/api/import/html', (req, res) => {
    const html = String(req.body?.html || '');
    if (!html.trim()) {
      res.status(400).json({ error: 'Empty HTML content' });
      return;
    }
    const items = parseNetscapeBookmarksHtml(html);
    if (items.length === 0) {
      res.status(400).json({ error: 'No HTTP/HTTPS bookmarks found in HTML file' });
      return;
    }

    const cache = new Map<string, number>();
    for (const f of db.getFolders()) {
      cache.set(`${f.parent_id ?? 'root'}::${f.name}`, f.id);
    }

    let rootId = cache.get('root::Imported Bookmarks');
    if (!rootId) {
      rootId = db.createFolder('Imported Bookmarks', null);
      cache.set('root::Imported Bookmarks', rootId);
    }

    let count = 0;
    for (const item of items) {
      let parentId = rootId;
      for (const part of item.folderParts) {
        const key = `${parentId}::${part}`;
        let fid = cache.get(key);
        if (!fid) {
          fid = db.createFolder(part, parentId);
          cache.set(key, fid);
        }
        parentId = fid;
      }
      db.createBookmark({
        folderId: parentId,
        title: item.title,
        url: item.url,
        description: 'Imported from browser bookmarks HTML.',
        tags: ['imported/browser'],
      });
      count += 1;
    }
    res.json({ importedCount: count });
  });

  app.get('/api/export/:format', async (req, res) => {
    const fmt = String(req.params.format || 'csv').toLowerCase();
    const mode = String(req.query.mode || 'all');
    const q = String(req.query.q || '').trim();
    const singleId = req.query.bookmarkId ? Number(req.query.bookmarkId) : null;

    let items: BookmarkRow[];
    if (singleId) {
      const one = db.getBookmark(singleId);
      items = one ? [one] : [];
    } else if (q) {
      items = db.searchFullText(q);
    } else if (mode === 'folder' && req.query.folderId) {
      const fid = Number(req.query.folderId);
      items =
        req.query.includeSubfolders === '1'
          ? db.getBookmarksByFolderTree(fid)
          : db.getBookmarksByFolder(fid);
    } else if (mode === 'tag' && req.query.tag) {
      items = db.getBookmarksByTagPrefix(String(req.query.tag));
    } else if (mode === 'smart' && req.query.smartId) {
      items = db.evaluateSmartFolder(Number(req.query.smartId));
    } else {
      items = db.getAllBookmarks();
    }

    if (fmt === 'csv') {
      const buf = buildCsvBuffer(items);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="marktree_bookmarks.csv"');
      res.send(buf);
      return;
    }
    if (fmt === 'ods') {
      const buf = await buildOdsBuffer(items);
      res.setHeader('Content-Type', 'application/vnd.oasis.opendocument.spreadsheet');
      res.setHeader('Content-Disposition', 'attachment; filename="marktree_bookmarks.ods"');
      res.send(buf);
      return;
    }
    if (fmt === 'pdf') {
      const buf = await buildPdfBuffer(items);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="marktree_bookmarks.pdf"');
      res.send(buf);
      return;
    }
    res.status(400).json({ error: 'Unsupported export format' });
  });

  // Download built Debian 13 / MX Linux 25.3 .deb package or full GTK source tarball
  app.get('/api/download/deb', (_req, res) => {
    const debPath = path.resolve(process.cwd(), 'linux-gtk/dist/marktree_1.0.0_all.deb');
    if (!fs.existsSync(debPath)) {
      res.status(404).json({ error: '.deb package not built yet' });
      return;
    }
    res.download(debPath, 'marktree_1.0.0_all.deb');
  });

  app.get('/api/download/source', (_req, res) => {
    const tarPath = path.resolve(process.cwd(), 'linux-gtk/dist/marktree-1.0.0-source.tar.gz');
    if (!fs.existsSync(tarPath)) {
      res.status(404).json({ error: 'Source tarball not found' });
      return;
    }
    res.download(tarPath, 'marktree-1.0.0-source.tar.gz');
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`MarkTree server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
