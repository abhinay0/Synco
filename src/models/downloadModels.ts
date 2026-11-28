export enum AppMediaMode {
  auto = 'auto',
  video = 'video',
  music = 'music',
}

export enum MediaSourcePlatform {
  youtube = 'youtube',
  youtubeMusic = 'youtubeMusic',
  spotify = 'spotify',
  appleMusic = 'appleMusic',
  amazonMusic = 'amazonMusic',
  soundcloud = 'soundcloud',
  instagram = 'instagram',
  tiktok = 'tiktok',
  twitter = 'twitter',
  reddit = 'reddit',
  vimeo = 'vimeo',
  twitch = 'twitch',
  facebook = 'facebook',
  generic = 'generic',
}

export enum MediaContentType {
  video = 'video',
  audio = 'audio',
  playlist = 'playlist',
  channel = 'channel',
  search = 'search',
}

export enum DownloadTaskStatus {
  queued = 'queued',
  resolving = 'resolving',
  downloading = 'downloading',
  paused = 'paused',
  completed = 'completed',
  failed = 'failed',
  cancelled = 'cancelled',
}

export type BatchStatus = 'running' | 'completed' | 'partial' | 'failed' | 'cancelled';

export type ThemeModeSetting = 'dark' | 'light' | 'system';

export const SYNCO_ACCENT_PRESETS: { name: string; hex: string }[] = [
  { name: 'NexZen Blue', hex: '#2563EB' },
  { name: 'Emerald', hex: '#00BB7F' },
  { name: 'Indigo', hex: '#6366F1' },
  { name: 'Violet', hex: '#8B5CF6' },
  { name: 'Cyan', hex: '#0891B2' },
  { name: 'Amber', hex: '#D97706' },
  { name: 'Rose', hex: '#E11D48' },
];

export const PLATFORM_DISPLAY_NAMES: Record<MediaSourcePlatform, string> = {
  [MediaSourcePlatform.youtube]: 'YouTube',
  [MediaSourcePlatform.youtubeMusic]: 'YouTube Music',
  [MediaSourcePlatform.spotify]: 'Spotify',
  [MediaSourcePlatform.appleMusic]: 'Apple Music',
  [MediaSourcePlatform.amazonMusic]: 'Amazon Music',
  [MediaSourcePlatform.soundcloud]: 'SoundCloud',
  [MediaSourcePlatform.instagram]: 'Instagram',
  [MediaSourcePlatform.tiktok]: 'TikTok',
  [MediaSourcePlatform.twitter]: 'X / Twitter',
  [MediaSourcePlatform.reddit]: 'Reddit',
  [MediaSourcePlatform.vimeo]: 'Vimeo',
  [MediaSourcePlatform.twitch]: 'Twitch',
  [MediaSourcePlatform.facebook]: 'Facebook',
  [MediaSourcePlatform.generic]: 'Web Media',
};

export function isDrmMusicService(platform: MediaSourcePlatform): boolean {
  return (
    platform === MediaSourcePlatform.spotify ||
    platform === MediaSourcePlatform.appleMusic ||
    platform === MediaSourcePlatform.amazonMusic
  );
}

export function isMusicFirstPlatform(platform: MediaSourcePlatform): boolean {
  return (
    isDrmMusicService(platform) ||
    platform === MediaSourcePlatform.youtubeMusic ||
    platform === MediaSourcePlatform.soundcloud
  );
}

export function isYouTubeFamily(platform: MediaSourcePlatform): boolean {
  return (
    platform === MediaSourcePlatform.youtube ||
    platform === MediaSourcePlatform.youtubeMusic
  );
}

export interface ParsedMediaInput {
  rawInput: string;
  cleanUrl: string;
  platform: MediaSourcePlatform;
  contentType: MediaContentType;
  searchHint?: string;
  displayDomain: string;
  instantThumbnail?: string;
  isValid: boolean;
}

export function isCollectionType(contentType: MediaContentType): boolean {
  return (
    contentType === MediaContentType.playlist ||
    contentType === MediaContentType.channel
  );
}

export interface VideoInfo {
  title: string;
  uploader: string;
  thumbnail: string;
  duration: string;
  url: string;
  platform: MediaSourcePlatform;
  availableQualities: string[];
}

export interface PlaylistEntry {
  id: string;
  title: string;
  url: string;
  thumbnail: string;
  duration: string;
}

export interface PlaylistInfo {
  title: string;
  uploader: string;
  thumbnail: string;
  url: string;
  isChannel: boolean;
  entries: PlaylistEntry[];
}

export interface DownloadConfig {
  isAudioOnly: boolean;
  qualityId: string;
  audioFormat: string;
  audioBitrate: string;
  embedMetadata: boolean;
  downloadSubtitles: boolean;
  selectedIndices?: number[];
}

export interface DownloadTask {
  id: string;
  batchId?: string;
  rawInput: string;
  resolvedUrl: string;
  title: string;
  subtitle: string;
  thumbnail: string;
  duration?: string;
  platform: MediaSourcePlatform;
  contentType: MediaContentType;
  mode: AppMediaMode;
  qualityLabel: string;
  qualityId: string;
  audioFormat: string;
  audioBitrate: string;
  isAudioOnly: boolean;
  embedMetadata: boolean;
  downloadSubtitles: boolean;
  selectedIndices?: number[];
  status: DownloadTaskStatus;
  progress: number;
  speed: string;
  eta: string;
  statusMessage: string;
  currentItemIndex: number;
  totalItems: number;
  currentItemTitle: string;
  outputPath: string;
  errorSummary?: string;
  errorDetails?: string;
  errorFixHint?: string;
  isEngineFixable: boolean;
  createdAt: string;
  completedAt?: string;
}

export interface DownloadBatch {
  id: string;
  label: string;
  taskIds: string[];
  totalCount: number;
  completedCount: number;
  failedCount: number;
  progress: number;
  status: BatchStatus;
  platforms: MediaSourcePlatform[];
  createdAt: string;
  completedAt?: string;
}

export function isTaskActive(status: DownloadTaskStatus): boolean {
  return (
    status === DownloadTaskStatus.queued ||
    status === DownloadTaskStatus.resolving ||
    status === DownloadTaskStatus.downloading
  );
}

export interface FriendlyErrorInfo {
  summary: string;
  details: string;
  fixHint: string;
  isEngineFixable: boolean;
}

export interface EngineDiagnostics {
  ytDlpAvailable: boolean;
  ytDlpVersion: string;
  ffmpegAvailable: boolean;
  ffmpegVersion?: string;
  jsRuntimeName: string;
  jsRuntimePath: string;
  backendReachable: boolean;
  backendLabel: string;
  platformLabel: string;
}

export interface PersistedSettings {
  themeMode: ThemeModeSetting;
  accentColor: string;
  mediaMode: AppMediaMode;
  defaultVideoQuality: string;
  defaultAudioFormat: string;
  defaultAudioBitrate: string;
  maxConcurrentDownloads: number;
  instantDownload: boolean;
  foregroundNotifications: boolean;
  autoDetectClipboard: boolean;
  autoCreateSubfolders: boolean;
  embedMetadata: boolean;
  incognitoMode: boolean;
  backendUrl: string;
}

export const DEFAULT_SETTINGS: PersistedSettings = {
  themeMode: 'dark',
  accentColor: SYNCO_ACCENT_PRESETS[0].hex,
  mediaMode: AppMediaMode.auto,
  defaultVideoQuality: 'Best',
  defaultAudioFormat: 'mp3',
  defaultAudioBitrate: '320',
  maxConcurrentDownloads: 2,
  instantDownload: true,
  foregroundNotifications: true,
  autoDetectClipboard: true,
  autoCreateSubfolders: true,
  embedMetadata: true,
  incognitoMode: false,
  backendUrl: 'builtin',
};
