import {
  MediaSourcePlatform,
  PLATFORM_DISPLAY_NAMES,
  ParsedMediaInput,
  VideoInfo,
} from '../models/downloadModels';

export interface SafeJsonResponse<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T | null;
  isHtmlFallback: boolean;
  error?: string;
}

/**
 * Fetches JSON safely without ever crashing with `Unexpected token '<', "<!doctype "...`
 * when a Capacitor WebView or static SPA server falls back to serving index.html
 * for `/api/*` routes.
 */
export async function safeFetchJson<T = Record<string, unknown>>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<SafeJsonResponse<T>> {
  try {
    const res = await fetch(input, init);
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const rawText = await res.text();
    const trimmed = rawText.trim();

    if (
      contentType.includes('text/html') ||
      trimmed.startsWith('<!') ||
      trimmed.startsWith('<html') ||
      trimmed.startsWith('<HTML')
    ) {
      return {
        ok: false,
        status: res.status,
        data: null,
        isHtmlFallback: true,
        error: 'No API server available at this endpoint (received HTML fallback).',
      };
    }

    if (!trimmed) {
      return {
        ok: res.ok,
        status: res.status,
        data: null,
        isHtmlFallback: false,
        error: res.ok ? undefined : `Empty response (HTTP ${res.status})`,
      };
    }

    try {
      const parsed = JSON.parse(trimmed) as T;
      return {
        ok: res.ok,
        status: res.status,
        data: parsed,
        isHtmlFallback: false,
        error: res.ok
          ? undefined
          : ((parsed as Record<string, unknown>)?.error as string | undefined) ||
            `Request failed (HTTP ${res.status})`,
      };
    } catch {
      return {
        ok: false,
        status: res.status,
        data: null,
        isHtmlFallback: false,
        error: `Invalid JSON response (HTTP ${res.status}).`,
      };
    }
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      isHtmlFallback: false,
      error: err instanceof Error ? err.message : 'Network request failed',
    };
  }
}

function formatDurationSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function extractReadablePathHint(url: string): string {
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname
      .split('/')
      .filter(Boolean)
      .filter(
        (seg) =>
          !/^(watch|track|tracks|album|albums|playlist|playlists|shorts|video|videos|artist|artists|embed|v|s)$/i.test(
            seg
          )
      );
    const candidate = segments[segments.length - 1];
    if (candidate && !/^[A-Z0-9]{8,14}$/i.test(candidate)) {
      return decodeURIComponent(candidate)
        .replace(/[-_]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }
    return '';
  } catch {
    return '';
  }
}

/**
 * Resolves track/video title, artist/channel, duration, and high-res cover thumbnail
 * directly from CORS-enabled public metadata endpoints (no Express server required).
 */
export async function resolveMetadataClientSide(
  rawUrl: string,
  parsed: ParsedMediaInput
): Promise<Partial<VideoInfo>> {
  const cleanUrl = parsed.cleanUrl || rawUrl.trim();
  const base: Partial<VideoInfo> = {
    title: parsed.searchHint || extractReadablePathHint(cleanUrl) || undefined,
    uploader: PLATFORM_DISPLAY_NAMES[parsed.platform],
    thumbnail: parsed.instantThumbnail || '',
    url: cleanUrl,
    platform: parsed.platform,
    availableQualities: ['Best', '2160p', '1440p', '1080p', '720p', '480p', '360p'],
  };

  if (!cleanUrl.startsWith('http')) {
    return base;
  }

  // 1. Apple Music — official CORS-enabled iTunes Lookup API
  if (parsed.platform === MediaSourcePlatform.appleMusic) {
    try {
      const u = new URL(cleanUrl);
      const trackId =
        u.searchParams.get('i') ||
        u.pathname.match(/\/(?:album|song)\/[^/]+\/(\d+)/)?.[1] ||
        u.pathname.match(/\/(\d+)(?:$|\?)/)?.[1];
      if (trackId) {
        const res = await safeFetchJson<{
          results?: Array<{
            trackName?: string;
            collectionName?: string;
            artistName?: string;
            artworkUrl100?: string;
            trackTimeMillis?: number;
          }>;
        }>(`https://itunes.apple.com/lookup?id=${encodeURIComponent(trackId)}`);
        const item = res.data?.results?.[0];
        if (item) {
          return {
            ...base,
            title: item.trackName || item.collectionName || base.title,
            uploader: item.artistName || 'Apple Music',
            thumbnail: item.artworkUrl100
              ? item.artworkUrl100.replace('100x100bb', '600x600bb')
              : base.thumbnail,
            duration: item.trackTimeMillis
              ? formatDurationSeconds(item.trackTimeMillis / 1000)
              : '',
          };
        }
      }
    } catch {
      // fall through
    }
  }

  // 2. Spotify — official CORS-friendly oEmbed endpoint
  if (parsed.platform === MediaSourcePlatform.spotify) {
    const spotRes = await safeFetchJson<{
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    }>(`https://open.spotify.com/oembed?url=${encodeURIComponent(cleanUrl)}`);
    if (spotRes.ok && spotRes.data?.title) {
      return {
        ...base,
        title: spotRes.data.title,
        uploader: spotRes.data.author_name || 'Spotify',
        thumbnail: spotRes.data.thumbnail_url || base.thumbnail,
      };
    }
  }

  // 3. Universal CORS-enabled oEmbed via noembed.com (YouTube, Shorts, Music, SoundCloud, Vimeo, TikTok)
  if (
    parsed.platform === MediaSourcePlatform.youtube ||
    parsed.platform === MediaSourcePlatform.youtubeMusic ||
    parsed.platform === MediaSourcePlatform.soundcloud ||
    parsed.platform === MediaSourcePlatform.vimeo ||
    parsed.platform === MediaSourcePlatform.tiktok ||
    parsed.platform === MediaSourcePlatform.spotify
  ) {
    const noembedRes = await safeFetchJson<{
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
      error?: string;
    }>(`https://noembed.com/embed?url=${encodeURIComponent(cleanUrl)}`);
    if (noembedRes.ok && noembedRes.data && !noembedRes.data.error && noembedRes.data.title) {
      return {
        ...base,
        title: noembedRes.data.title,
        uploader: noembedRes.data.author_name || base.uploader,
        thumbnail: noembedRes.data.thumbnail_url || base.thumbnail,
      };
    }
  }

  return base;
}
