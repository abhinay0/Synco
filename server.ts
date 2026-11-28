import express from 'express';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function isSafeExternalUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.startsWith('169.254.') ||
      host.endsWith('.internal')
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function checkBinary(cmd: string, args: string[]): Promise<{ available: boolean; version: string }> {
  try {
    const { stdout } = await execFileAsync(cmd, args, { timeout: 3000 });
    const firstLine = stdout.split('\n')[0]?.trim() || 'Installed';
    return { available: true, version: firstLine };
  } catch {
    return { available: false, version: 'Not installed' };
  }
}

function extractMeta(html: string, property: string): string | null {
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const p1 = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
    'i'
  );
  const m1 = html.match(p1);
  if (m1?.[1]) return decodeHtmlEntities(m1[1]);
  const p2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
    'i'
  );
  const m2 = html.match(p2);
  return m2?.[1] ? decodeHtmlEntities(m2[1]) : null;
}

function extractHtmlTitle(html: string): string | null {
  const match = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  return match?.[1] ? decodeHtmlEntities(match[1].trim()) : null;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 8000): Promise<Record<string, unknown> | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchHtmlWithTimeout(url: string, timeoutMs = 8000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    if (!res.ok) return null;
    const text = await res.text();
    return text.slice(0, 180_000);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function extractYouTubeVideoId(parsed: URL): string | null {
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'youtu.be') {
    const id = parsed.pathname.split('/').filter(Boolean)[0];
    return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  }
  if (host.includes('youtube.com') || host === 'music.youtube.com') {
    const v = parsed.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    const m = parsed.pathname.match(/\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})/);
    if (m?.[1]) return m[1];
  }
  return null;
}

async function resolveMetadataServerSide(rawUrl: string, searchHint?: string) {
  const parsed = isSafeExternalUrl(rawUrl);
  if (!parsed) {
    return {
      title: searchHint || rawUrl,
      uploader: 'YouTube Search',
      thumbnail: '',
      duration: '',
      url: rawUrl,
      availableQualities: ['Best', '2160p', '1440p', '1080p', '720p', '480p', '360p'],
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const ytVideoId = extractYouTubeVideoId(parsed);
  const ytFallbackThumb = ytVideoId ? `https://i.ytimg.com/vi/${ytVideoId}/hqdefault.jpg` : '';

  // 1. YouTube oEmbed
  if (host.includes('youtube.com') || host === 'youtu.be' || host === 'music.youtube.com') {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(parsed.toString())}&format=json`;
    const data = await fetchJsonWithTimeout(oembedUrl);
    if (data && typeof data.title === 'string') {
      return {
        title: data.title,
        uploader: typeof data.author_name === 'string' ? data.author_name : 'YouTube',
        thumbnail:
          (typeof data.thumbnail_url === 'string' && data.thumbnail_url) || ytFallbackThumb,
        duration: '',
        url: parsed.toString(),
        availableQualities: ['Best', '2160p', '1440p', '1080p', '720p', '480p', '360p'],
      };
    }
    if (ytFallbackThumb) {
      return {
        title: searchHint || `YouTube Video (${ytVideoId})`,
        uploader: host === 'music.youtube.com' ? 'YouTube Music' : 'YouTube',
        thumbnail: ytFallbackThumb,
        duration: '',
        url: parsed.toString(),
        availableQualities: ['Best', '2160p', '1440p', '1080p', '720p', '480p', '360p'],
      };
    }
  }

  // 2. Spotify oEmbed
  if (host.includes('spotify.com') || host === 'spoti.fi') {
    const oembedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(parsed.toString())}`;
    const data = await fetchJsonWithTimeout(oembedUrl);
    if (data && typeof data.title === 'string') {
      return {
        title: data.title,
        uploader: 'Spotify → YouTube',
        thumbnail: typeof data.thumbnail_url === 'string' ? data.thumbnail_url : '',
        duration: '',
        url: parsed.toString(),
        availableQualities: ['Best', '1080p', '720p'],
      };
    }
  }

  // 3. Apple Music iTunes Lookup API
  if (host.includes('music.apple.com') || host.includes('itunes.apple.com')) {
    const trackId = parsed.searchParams.get('i') || parsed.pathname.match(/\/(\d+)(?:$|\?)/)?.[1];
    if (trackId) {
      const data = await fetchJsonWithTimeout(`https://itunes.apple.com/lookup?id=${encodeURIComponent(trackId)}`);
      const results = Array.isArray(data?.results) ? data.results : [];
      const first = results[0] as Record<string, unknown> | undefined;
      if (first) {
        const trackName = String(first.trackName || first.collectionName || '');
        const artistName = String(first.artistName || 'Apple Music');
        const artwork = String(first.artworkUrl100 || '').replace('100x100', '600x600');
        const millis = Number(first.trackTimeMillis || 0);
        const mins = Math.floor(millis / 60000);
        const secs = Math.floor((millis % 60000) / 1000);
        const duration = millis > 0 ? `${mins}:${String(secs).padStart(2, '0')}` : '';
        if (trackName) {
          return {
            title: trackName,
            uploader: `${artistName} · Apple Music`,
            thumbnail: artwork,
            duration,
            url: parsed.toString(),
            availableQualities: ['Best', '1080p', '720p'],
          };
        }
      }
    }
  }

  // 4. SoundCloud oEmbed
  if (host.includes('soundcloud.com') || host === 'snd.sc') {
    const oembedUrl = `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(parsed.toString())}`;
    const data = await fetchJsonWithTimeout(oembedUrl);
    if (data && typeof data.title === 'string') {
      return {
        title: data.title,
        uploader: typeof data.author_name === 'string' ? data.author_name : 'SoundCloud',
        thumbnail: typeof data.thumbnail_url === 'string' ? data.thumbnail_url : '',
        duration: '',
        url: parsed.toString(),
        availableQualities: ['Best'],
      };
    }
  }

  // 5. Generic OpenGraph fallback
  const html = await fetchHtmlWithTimeout(parsed.toString());
  if (html) {
    const ogTitle = extractMeta(html, 'og:title') || extractHtmlTitle(html);
    const ogImage = extractMeta(html, 'og:image') || '';
    const ogSite = extractMeta(html, 'og:site_name') || host;
    if (ogTitle) {
      return {
        title: ogTitle.replace(/\s*[-|]\s*(Amazon Music|Spotify|Apple Music|YouTube).*$/i, '').trim() || ogTitle,
        uploader: ogSite,
        thumbnail: ogImage,
        duration: '',
        url: parsed.toString(),
        availableQualities: ['Best', '1080p', '720p', '480p'],
      };
    }
  }

  return {
    title: searchHint || parsed.pathname.split('/').filter(Boolean).pop() || host,
    uploader: host,
    thumbnail: ytFallbackThumb,
    duration: '',
    url: parsed.toString(),
    availableQualities: ['Best', '1080p', '720p', '480p'],
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'synco-web', version: '2.0.0' });
  });

  app.get('/api/diagnostics', async (req, res) => {
    const externalBackend = typeof req.query.backendUrl === 'string' ? req.query.backendUrl.trim() : '';
    const [ytDlp, ffmpeg] = await Promise.all([
      checkBinary('yt-dlp', ['--version']),
      checkBinary('ffmpeg', ['-version']),
    ]);

    let backendReachable = true;
    let backendLabel = 'Built-in Synco Web API';

    if (externalBackend && externalBackend !== 'builtin') {
      const safeBackend = isSafeExternalUrl(externalBackend);
      if (safeBackend) {
        const health = await fetchJsonWithTimeout(`${safeBackend.toString().replace(/\/+$/, '')}/health`, 4000);
        backendReachable = health !== null;
        backendLabel = externalBackend;
      } else {
        backendReachable = false;
        backendLabel = externalBackend;
      }
    }

    res.json({
      ytDlpAvailable: ytDlp.available,
      ytDlpVersion: ytDlp.available ? ytDlp.version : 'Web Metadata Resolver (yt-dlp via external backend)',
      ffmpegAvailable: ffmpeg.available,
      ffmpegVersion: ffmpeg.version,
      jsRuntimeName: 'Node.js',
      jsRuntimePath: process.version,
      backendReachable,
      backendLabel,
      platformLabel: 'Web (Node.js)',
    });
  });

  app.post('/api/video-info', async (req, res) => {
    const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const searchHint = typeof req.body?.searchHint === 'string' ? req.body.searchHint.trim() : undefined;
    const backendUrl = typeof req.body?.backendUrl === 'string' ? req.body.backendUrl.trim() : '';

    if (!url) {
      return res.status(400).json({ error: 'Missing media URL.' });
    }

    // Proxy to external Synco backend if user configured one
    if (backendUrl && backendUrl !== 'builtin') {
      const safeBackend = isSafeExternalUrl(backendUrl);
      if (safeBackend) {
        try {
          const resp = await fetch(`${safeBackend.toString().replace(/\/+$/, '')}/api/video-info`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url }),
          });
          if (resp.ok) {
            const data = await resp.json();
            return res.json(data);
          }
        } catch {
          // Fall through to built-in resolver
        }
      }
    }

    try {
      const info = await resolveMetadataServerSide(url, searchHint);
      return res.json(info);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to resolve media metadata';
      return res.status(500).json({ error: msg });
    }
  });

  app.post('/api/playlist-info', async (req, res) => {
    const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const isChannel = Boolean(req.body?.isChannel);
    const backendUrl = typeof req.body?.backendUrl === 'string' ? req.body.backendUrl.trim() : '';

    if (!url) {
      return res.status(400).json({ error: 'Missing playlist or channel URL.' });
    }

    if (backendUrl && backendUrl !== 'builtin') {
      const safeBackend = isSafeExternalUrl(backendUrl);
      if (safeBackend) {
        try {
          const resp = await fetch(`${safeBackend.toString().replace(/\/+$/, '')}/api/playlist-info`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url }),
          });
          if (resp.ok) {
            const data = await resp.json();
            return res.json(data);
          }
        } catch {
          // Fall through to built-in resolver
        }
      }
    }

    try {
      const meta = await resolveMetadataServerSide(url);
      return res.json({
        title: meta.title,
        uploader: meta.uploader,
        thumbnail: meta.thumbnail,
        url: meta.url,
        isChannel,
        entries: [
          {
            id: '1',
            title: meta.title,
            url: meta.url,
            thumbnail: meta.thumbnail,
            duration: meta.duration || '—',
          },
        ],
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch collection metadata';
      return res.status(500).json({ error: msg });
    }
  });

  app.post('/api/download-url', async (req, res) => {
    const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const quality = typeof req.body?.quality === 'string' ? req.body.quality : '1080';
    const audioOnly = Boolean(req.body?.audioOnly);
    const audioFormat = typeof req.body?.audioFormat === 'string' ? req.body.audioFormat : 'mp3';
    const backendUrl = typeof req.body?.backendUrl === 'string' ? req.body.backendUrl.trim() : '';

    if (!url) {
      return res.status(400).json({ error: 'Missing media URL.' });
    }

    // If the user configured a live Synco yt-dlp backend server, forward directly
    if (backendUrl && backendUrl !== 'builtin') {
      const safeBackend = isSafeExternalUrl(backendUrl);
      if (!safeBackend) {
        return res.status(400).json({ error: 'Invalid Synco Backend URL.' });
      }
      try {
        const resp = await fetch(`${safeBackend.toString().replace(/\/+$/, '')}/api/download-url`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url, quality, audioOnly, audioFormat }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          return res.status(resp.status).json(data);
        }
        return res.json(data);
      } catch (err) {
        return res.status(502).json({
          error: `Error connecting to backend (${backendUrl}): ${err instanceof Error ? err.message : 'Connection failed'}`,
        });
      }
    }

    // Built-in preview mode (yt-dlp binary is not installed in this cloud container)
    return res.json({
      mode: 'preview',
      resolvedUrl: url,
      quality,
      audioOnly,
      audioFormat,
      note: 'Metadata resolved in Synco Web Preview. Connect a yt-dlp Synco Backend API in Settings to stream direct media files.',
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Synco server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
