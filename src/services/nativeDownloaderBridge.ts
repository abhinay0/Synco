import { EngineDiagnostics } from '../models/downloadModels';

export interface NativeProgressEvent {
  taskId: string;
  progress: number; // 0..100
  eta: number; // seconds, -1 if unknown
  speed?: string;
  line?: string;
}

export interface NativeDownloadParams {
  taskId: string;
  url: string;
  title?: string;
  isAudioOnly: boolean;
  quality: string;
  audioFormat: string;
  audioBitrate: string;
  embedMetadata: boolean;
  downloadSubtitles: boolean;
  subfolder?: string;
}

export interface NativeDownloadResult {
  success: boolean;
  outputPath?: string;
  fileName?: string;
  error?: string;
}

export interface NativeMediaInfoResult {
  title?: string;
  uploader?: string;
  thumbnail?: string;
  duration?: string;
  url?: string;
  isPlaylist?: boolean;
  entries?: Array<{
    id: string;
    index: number;
    title: string;
    uploader: string;
    duration: string;
    thumbnail: string;
    url: string;
  }>;
}

interface PluginListenerHandle {
  remove: () => Promise<void> | void;
}

interface SyncoDownloaderPluginInterface {
  getDiagnostics: () => Promise<{
    ytDlpAvailable: boolean;
    ytDlpVersion: string;
    ffmpegAvailable: boolean;
    downloadDir: string;
    platformLabel?: string;
  }>;
  getInfo: (options: { url: string; isPlaylist?: boolean }) => Promise<NativeMediaInfoResult>;
  download: (options: NativeDownloadParams) => Promise<NativeDownloadResult>;
  cancelDownload: (options: { taskId: string }) => Promise<{ cancelled: boolean }>;
  updateYtDlp: () => Promise<{ status: string; version: string }>;
  addListener: (
    eventName: 'downloadProgress',
    listenerFunc: (event: NativeProgressEvent) => void
  ) => Promise<PluginListenerHandle> | PluginListenerHandle;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    SyncoDownloader?: SyncoDownloaderPluginInterface;
  };
}

function getCapacitor(): CapacitorGlobal | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
}

export function isNativeCapacitorApp(): boolean {
  const cap = getCapacitor();
  if (!cap) return false;
  if (typeof cap.isNativePlatform === 'function') {
    return cap.isNativePlatform();
  }
  const platform = typeof cap.getPlatform === 'function' ? cap.getPlatform() : 'web';
  return platform === 'android' || platform === 'ios';
}

export function getNativeDownloaderPlugin(): SyncoDownloaderPluginInterface | null {
  const cap = getCapacitor();
  return cap?.Plugins?.SyncoDownloader ?? null;
}

export function hasNativeSyncoDownloader(): boolean {
  return Boolean(getNativeDownloaderPlugin());
}

export async function nativeGetDiagnostics(): Promise<EngineDiagnostics | null> {
  const plugin = getNativeDownloaderPlugin();
  if (!plugin) return null;

  try {
    const info = await plugin.getDiagnostics();
    return {
      ytDlpAvailable: Boolean(info.ytDlpAvailable),
      ytDlpVersion: info.ytDlpVersion || 'Embedded yt-dlp',
      ffmpegAvailable: Boolean(info.ffmpegAvailable),
      jsRuntimeName: 'Android Native',
      jsRuntimePath: info.downloadDir || 'Downloads/Synco',
      backendReachable: Boolean(info.ytDlpAvailable),
      backendLabel: 'On-Device Engine',
      platformLabel: info.platformLabel || 'Android (On-Device)',
    };
  } catch {
    return null;
  }
}

export async function nativeGetInfo(
  url: string,
  isPlaylist = false
): Promise<NativeMediaInfoResult | null> {
  const plugin = getNativeDownloaderPlugin();
  if (!plugin) return null;
  try {
    return await plugin.getInfo({ url, isPlaylist });
  } catch {
    return null;
  }
}

export async function nativeDownload(
  params: NativeDownloadParams,
  onProgress?: (ev: NativeProgressEvent) => void
): Promise<NativeDownloadResult> {
  const plugin = getNativeDownloaderPlugin();
  if (!plugin) {
    return { success: false, error: 'Native Android downloader plugin is not available.' };
  }

  let handle: PluginListenerHandle | null = null;
  if (onProgress && typeof plugin.addListener === 'function') {
    try {
      handle = await plugin.addListener('downloadProgress', (ev) => {
        if (ev.taskId === params.taskId) {
          onProgress(ev);
        }
      });
    } catch {
      handle = null;
    }
  }

  try {
    return await plugin.download(params);
  } finally {
    if (handle) {
      try {
        await handle.remove();
      } catch {
        // ignore listener cleanup errors
      }
    }
  }
}

export async function nativeCancelDownload(taskId: string): Promise<void> {
  const plugin = getNativeDownloaderPlugin();
  if (!plugin) return;
  try {
    await plugin.cancelDownload({ taskId });
  } catch {
    // ignore
  }
}

export async function nativeUpdateEngine(): Promise<{ status: string; version: string } | null> {
  const plugin = getNativeDownloaderPlugin();
  if (!plugin) return null;
  try {
    return await plugin.updateYtDlp();
  } catch {
    return null;
  }
}
