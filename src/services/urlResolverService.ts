import {
  AppMediaMode,
  FriendlyErrorInfo,
  MediaContentType,
  MediaSourcePlatform,
  ParsedMediaInput,
  isMusicFirstPlatform,
  isYouTubeFamily,
} from '../models/downloadModels';

const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\],]+/i;
const GLOBAL_URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\],]+/gi;
const DOMAIN_ONLY_REGEX = /^(www\.)?[a-zA-Z0-9-]+\.[a-zA-Z]{2,}(\/[^\s,]*)?$/;

export function cleanSearchTerms(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*(?:explicit|clean|remastered|feat\.?|ft\.?)[^)]*\)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractInstantYouTubeThumbnail(url: URL): string | undefined {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  let id: string | null = null;

  if (host === 'youtu.be') {
    const candidate = url.pathname.split('/').filter(Boolean)[0];
    if (candidate && /^[a-zA-Z0-9_-]{11}$/.test(candidate)) id = candidate;
  } else if (host.includes('youtube.com') || host === 'music.youtube.com') {
    const v = url.searchParams.get('v');
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) {
      id = v;
    } else {
      const m = url.pathname.match(/\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})/);
      if (m?.[1]) id = m[1];
    }
  }

  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : undefined;
}

function detectPlatform(host: string): MediaSourcePlatform {
  if (host === 'music.youtube.com') return MediaSourcePlatform.youtubeMusic;
  if (
    host.includes('youtube.com') ||
    host === 'youtu.be' ||
    host.includes('youtube-nocookie.com')
  ) {
    return MediaSourcePlatform.youtube;
  }
  if (host.includes('spotify.com') || host === 'spoti.fi') {
    return MediaSourcePlatform.spotify;
  }
  if (host.includes('music.apple.com') || host.includes('itunes.apple.com')) {
    return MediaSourcePlatform.appleMusic;
  }
  if (host.includes('music.amazon.') || host.includes('amazon.')) {
    return MediaSourcePlatform.amazonMusic;
  }
  if (host.includes('soundcloud.com') || host === 'snd.sc') {
    return MediaSourcePlatform.soundcloud;
  }
  if (host.includes('instagram.com') || host === 'instagr.am') {
    return MediaSourcePlatform.instagram;
  }
  if (host.includes('tiktok.com')) return MediaSourcePlatform.tiktok;
  if (host === 'x.com' || host.includes('twitter.com') || host === 't.co') {
    return MediaSourcePlatform.twitter;
  }
  if (host.includes('reddit.com') || host === 'redd.it') {
    return MediaSourcePlatform.reddit;
  }
  if (host.includes('vimeo.com')) return MediaSourcePlatform.vimeo;
  if (host.includes('twitch.tv')) return MediaSourcePlatform.twitch;
  if (host.includes('facebook.com') || host === 'fb.watch') {
    return MediaSourcePlatform.facebook;
  }
  return MediaSourcePlatform.generic;
}

function detectContentType(
  uri: URL,
  platform: MediaSourcePlatform,
  preferredMode: AppMediaMode
): MediaContentType {
  const path = uri.pathname.toLowerCase();
  const params = uri.searchParams;

  if (isYouTubeFamily(platform)) {
    if (
      path.startsWith('/@') ||
      path.startsWith('/channel/') ||
      path.startsWith('/c/') ||
      path.startsWith('/user/')
    ) {
      return MediaContentType.channel;
    }
    if (path.includes('/playlist') || Boolean(params.get('list'))) {
      return MediaContentType.playlist;
    }
    if (
      platform === MediaSourcePlatform.youtubeMusic ||
      preferredMode === AppMediaMode.music
    ) {
      return MediaContentType.audio;
    }
    return MediaContentType.video;
  }

  if (platform === MediaSourcePlatform.spotify) {
    if (path.includes('/playlist/') || path.includes('/album/')) {
      return MediaContentType.playlist;
    }
    if (path.includes('/artist/')) return MediaContentType.channel;
    return MediaContentType.audio;
  }

  if (platform === MediaSourcePlatform.appleMusic) {
    if (params.has('i')) return MediaContentType.audio;
    if (path.includes('/playlist/') || path.includes('/album/')) {
      return MediaContentType.playlist;
    }
    if (path.includes('/artist/')) return MediaContentType.channel;
    return MediaContentType.audio;
  }

  if (platform === MediaSourcePlatform.amazonMusic) {
    if (params.has('trackAsin') || path.includes('/tracks/')) {
      return MediaContentType.audio;
    }
    if (path.includes('/playlists/') || path.includes('/albums/')) {
      return MediaContentType.playlist;
    }
    return MediaContentType.audio;
  }

  if (platform === MediaSourcePlatform.soundcloud) {
    if (path.includes('/sets/')) return MediaContentType.playlist;
    return MediaContentType.audio;
  }

  if (path.includes('/playlist') || params.has('list')) {
    return MediaContentType.playlist;
  }

  if (preferredMode === AppMediaMode.music) return MediaContentType.audio;
  if (preferredMode === AppMediaMode.auto && isMusicFirstPlatform(platform)) {
    return MediaContentType.audio;
  }
  return MediaContentType.video;
}

function extractShareTextHint(fullText: string, extractedUrl: string): string | undefined {
  const remainder = fullText.replace(extractedUrl, '').trim();
  if (!remainder) return undefined;

  const cleaned = remainder
    .replace(/^check out\s+/i, '')
    .replace(/^listen to\s+/i, '')
    .replace(/\s+on\s+(amazon music|spotify|apple music|youtube music|youtube|soundcloud)\.?$/i, '')
    .replace(/\s+by\s+/i, ' ')
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .trim();

  const normalized = cleanSearchTerms(cleaned);
  return normalized.length >= 2 ? normalized : undefined;
}

export function resolveEffectiveAudioOnly(
  parsed: ParsedMediaInput,
  selectedMode: AppMediaMode
): boolean {
  if (selectedMode === AppMediaMode.music) return true;
  if (selectedMode === AppMediaMode.video) return false;
  return (
    parsed.contentType === MediaContentType.audio ||
    isMusicFirstPlatform(parsed.platform)
  );
}

export function parseMediaInput(
  rawText: string,
  preferredMode: AppMediaMode = AppMediaMode.auto
): ParsedMediaInput {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      rawInput: '',
      cleanUrl: '',
      platform: MediaSourcePlatform.generic,
      contentType: MediaContentType.video,
      displayDomain: '',
      isValid: false,
    };
  }

  const match = trimmed.match(URL_REGEX);
  if (!match) {
    if (DOMAIN_ONLY_REGEX.test(trimmed)) {
      return parseMediaInput(`https://${trimmed}`, preferredMode);
    }
    if (trimmed.length >= 2) {
      return {
        rawInput: trimmed,
        cleanUrl: trimmed,
        platform:
          preferredMode === AppMediaMode.music
            ? MediaSourcePlatform.youtubeMusic
            : MediaSourcePlatform.youtube,
        contentType: MediaContentType.search,
        searchHint: cleanSearchTerms(trimmed),
        displayDomain: 'Search Query',
        isValid: true,
      };
    }
    return {
      rawInput: trimmed,
      cleanUrl: '',
      platform: MediaSourcePlatform.generic,
      contentType: MediaContentType.video,
      displayDomain: '',
      isValid: false,
    };
  }

  const cleanUrl = match[0].replace(/[.,;:!?)>\]]+$/, '');
  let uri: URL;
  try {
    uri = new URL(cleanUrl);
  } catch {
    return {
      rawInput: trimmed,
      cleanUrl: '',
      platform: MediaSourcePlatform.generic,
      contentType: MediaContentType.video,
      displayDomain: '',
      isValid: false,
    };
  }

  const host = uri.hostname.toLowerCase().replace(/^www\./, '');
  const platform = detectPlatform(host);
  const contentType = detectContentType(uri, platform, preferredMode);
  const searchHint = extractShareTextHint(trimmed, cleanUrl);
  const instantThumbnail = extractInstantYouTubeThumbnail(uri);

  return {
    rawInput: trimmed,
    cleanUrl,
    platform,
    contentType,
    searchHint,
    displayDomain: host,
    instantThumbnail,
    isValid: true,
  };
}

/**
 * Parses one or multiple URLs (or lines of links/share text) from a single input field.
 * Supports newline-separated, comma-separated, space-separated URLs, or mixed share blurbs.
 */
export function parseMultipleInputs(
  rawText: string,
  preferredMode: AppMediaMode = AppMediaMode.auto
): ParsedMediaInput[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const allUrlMatches = trimmed.match(GLOBAL_URL_REGEX);

  // If 2+ explicit http(s) URLs exist anywhere in the input, extract every unique link cleanly
  if (allUrlMatches && allUrlMatches.length >= 2) {
    const seen = new Set<string>();
    const results: ParsedMediaInput[] = [];

    // First try line-by-line so share text on a line stays paired with its URL
    const lines = trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    for (const line of lines) {
      const lineUrls = line.match(GLOBAL_URL_REGEX);
      if (lineUrls && lineUrls.length === 1) {
        const parsed = parseMediaInput(line, preferredMode);
        if (parsed.isValid && parsed.cleanUrl && !seen.has(parsed.cleanUrl)) {
          seen.add(parsed.cleanUrl);
          results.push(parsed);
        }
      } else if (lineUrls && lineUrls.length > 1) {
        for (const u of lineUrls) {
          const parsed = parseMediaInput(u, preferredMode);
          if (parsed.isValid && parsed.cleanUrl && !seen.has(parsed.cleanUrl)) {
            seen.add(parsed.cleanUrl);
            results.push(parsed);
          }
        }
      }
    }

    if (results.length > 0) return results;
  }

  // Check for multiple domain-only lines (e.g., "youtu.be/abc\nopen.spotify.com/track/...")
  const lines = trimmed
    .split(/[\r\n,]+/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length >= 2 && lines.every((l) => URL_REGEX.test(l) || DOMAIN_ONLY_REGEX.test(l))) {
    const seen = new Set<string>();
    const results: ParsedMediaInput[] = [];
    for (const line of lines) {
      const parsed = parseMediaInput(line, preferredMode);
      if (parsed.isValid && parsed.cleanUrl && !seen.has(parsed.cleanUrl)) {
        seen.add(parsed.cleanUrl);
        results.push(parsed);
      }
    }
    if (results.length > 0) return results;
  }

  // Single URL or search query
  const single = parseMediaInput(trimmed, preferredMode);
  return single.isValid ? [single] : [];
}

export function extractClipboardMediaLink(
  clipboardText: string | null | undefined,
  preferredMode: AppMediaMode = AppMediaMode.auto
): ParsedMediaInput[] {
  if (!clipboardText || !clipboardText.trim()) return [];
  if (!URL_REGEX.test(clipboardText)) return [];
  return parseMultipleInputs(clipboardText, preferredMode).filter((p) => Boolean(p.cleanUrl));
}

export function formatFriendlyError(rawError: string): FriendlyErrorInfo {
  const cleanRaw = rawError.replace(/^Error:\s*/i, '').trim();
  const lower = cleanRaw.toLowerCase();

  if (
    lower.includes('wiki/ejs') ||
    lower.includes('n challenge solving failed') ||
    lower.includes('signature solving failed') ||
    lower.includes('javascript runtime')
  ) {
    return {
      summary: 'YouTube JS challenge failed — Deno or Node.js runtime required.',
      details: cleanRaw,
      fixHint:
        'Install Deno (recommended) or Node.js, update yt-dlp in Settings, or enable browser cookies.',
      isEngineFixable: true,
    };
  }

  if (
    lower.includes('sabr') ||
    lower.includes('only images are available') ||
    lower.includes('requested format is not available')
  ) {
    return {
      summary: 'YouTube restricted streams for this format (SABR / format mismatch).',
      details: cleanRaw,
      fixHint:
        'Tap Retry to use fallback clients, try "Best" quality, or update your backend engine.',
      isEngineFixable: true,
    };
  }

  if (
    lower.includes('sign in to confirm') ||
    lower.includes('not a bot') ||
    lower.includes('age-restricted')
  ) {
    return {
      summary: 'YouTube requires account verification for this video.',
      details: cleanRaw,
      fixHint: 'Configure browser cookies on your Synco backend in Settings.',
      isEngineFixable: true,
    };
  }

  if (
    lower.includes('unexpected token') ||
    lower.includes('<!doctype') ||
    lower.includes('html fallback') ||
    lower.includes('on-device engine') ||
    lower.includes('no api server')
  ) {
    return {
      summary: 'Download engine not connected in this build.',
      details: cleanRaw,
      fixHint:
        'Install the latest Synco APK with the built-in Android engine, or set a Synco Backend URL in Settings.',
      isEngineFixable: true,
    };
  }

  if (
    lower.includes('backend') ||
    lower.includes('connection refused') ||
    lower.includes('failed to fetch')
  ) {
    return {
      summary: 'Network or backend server connection failed.',
      details: cleanRaw,
      fixHint: 'Verify your internet connection or Synco Backend URL in Settings.',
      isEngineFixable: true,
    };
  }

  if (lower.includes('cancelled')) {
    return {
      summary: 'Download cancelled.',
      details: cleanRaw,
      fixHint: 'Tap Retry to resume this download.',
      isEngineFixable: false,
    };
  }

  const concise = cleanRaw.length > 120 ? `${cleanRaw.slice(0, 117)}...` : cleanRaw;
  return {
    summary: concise || 'Download failed unexpectedly.',
    details: cleanRaw || 'Unknown error.',
    fixHint: 'Tap Retry or inspect technical logs for details.',
    isEngineFixable: false,
  };
}
