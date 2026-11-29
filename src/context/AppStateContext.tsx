import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { HiveDatabaseStats, syncoHiveDb } from '../db/syncoHiveDb';
import {
  AppMediaMode,
  DEFAULT_SETTINGS,
  DownloadBatch,
  DownloadConfig,
  DownloadTask,
  DownloadTaskStatus,
  EngineDiagnostics,
  MediaContentType,
  PLATFORM_DISPLAY_NAMES,
  ParsedMediaInput,
  PersistedSettings,
  PlaylistInfo,
  ThemeModeSetting,
  VideoInfo,
  isTaskActive,
} from '../models/downloadModels';
import {
  BackgroundDownloadManager,
  ForegroundServiceState,
} from '../services/backgroundDownloadManager';
import { resolveMetadataClientSide, safeFetchJson } from '../services/safeFetch';
import {
  hasNativeSyncoDownloader,
  isNativeCapacitorApp,
  nativeGetDiagnostics,
  nativeGetInfo,
  nativeUpdateEngine,
} from '../services/nativeDownloaderBridge';

function hexToRgbTuple(hex: string): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 37;
  const g = parseInt(clean.slice(2, 4), 16) || 99;
  const b = parseInt(clean.slice(4, 6), 16) || 235;
  return `${r}, ${g}, ${b}`;
}

interface AppStateContextValue extends PersistedSettings {
  resolvedIsDark: boolean;
  queue: DownloadTask[];
  batches: DownloadBatch[];
  history: DownloadTask[];
  foreground: ForegroundServiceState;
  hiveStats: HiveDatabaseStats | null;
  activeCount: number;
  completedCount: number;
  failedCount: number;
  diagnostics: EngineDiagnostics | null;
  isCheckingDiagnostics: boolean;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  setThemeMode: (mode: ThemeModeSetting) => void;
  setAccentColor: (hex: string) => void;
  setMediaMode: (mode: AppMediaMode) => void;
  setDefaultVideoQuality: (q: string) => void;
  setDefaultAudioFormat: (fmt: string) => void;
  setDefaultAudioBitrate: (br: string) => void;
  setMaxConcurrentDownloads: (count: number) => void;
  toggleInstantDownload: (v: boolean) => void;
  toggleForegroundNotifications: (v: boolean) => void;
  toggleAutoDetectClipboard: (v: boolean) => void;
  toggleAutoCreateSubfolders: (v: boolean) => void;
  toggleEmbedMetadata: (v: boolean) => void;
  toggleIncognito: (v: boolean) => void;
  setBackendUrl: (url: string) => void;
  fetchVideoInfo: (rawUrl: string, parsed: ParsedMediaInput) => Promise<VideoInfo>;
  fetchPlaylistInfo: (rawUrl: string, parsed: ParsedMediaInput) => Promise<PlaylistInfo>;
  enqueueFromInput: (
    rawText: string,
    modeOverride?: AppMediaMode
  ) => Promise<{ tasks: DownloadTask[]; batch: DownloadBatch | null }>;
  enqueueConfiguredDownload: (params: {
    rawInput: string;
    parsed: ParsedMediaInput;
    config: DownloadConfig;
    videoInfo?: VideoInfo;
    playlistInfo?: PlaylistInfo;
  }) => Promise<void>;
  pauseTask: (id: string) => void;
  resumeTask: (id: string) => void;
  cancelTask: (id: string) => void;
  retryTask: (id: string) => void;
  removeTask: (id: string) => void;
  removeBatch: (id: string) => void;
  clearCompleted: () => void;
  clearHistory: () => void;
  removeHistoryItem: (id: string) => void;
  requestNotificationPermission: () => Promise<NotificationPermission | 'unsupported'>;
  exportHiveSnapshot: () => Promise<void>;
  refreshDiagnostics: () => Promise<void>;
  hasNativeEngine: boolean;
  updateNativeEngine: () => Promise<void>;
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

export const AppStateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<PersistedSettings>(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [queue, setQueue] = useState<DownloadTask[]>([]);
  const [batches, setBatches] = useState<DownloadBatch[]>([]);
  const [history, setHistory] = useState<DownloadTask[]>([]);
  const [foreground, setForeground] = useState<ForegroundServiceState>({
    isRunning: false,
    activeCount: 0,
    queuedCount: 0,
    aggregateProgress: 0,
    primaryTask: null,
    activeBatch: null,
    notificationPermission:
      typeof window !== 'undefined' && typeof Notification !== 'undefined'
        ? Notification.permission
        : 'unsupported',
  });
  const [hiveStats, setHiveStats] = useState<HiveDatabaseStats | null>(null);
  const [diagnostics, setDiagnostics] = useState<EngineDiagnostics | null>(null);
  const [isCheckingDiagnostics, setIsCheckingDiagnostics] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
  );

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const toastTimerRef = useRef<number | null>(null);

  const managerRef = useRef<BackgroundDownloadManager | null>(null);
  if (!managerRef.current) {
    managerRef.current = new BackgroundDownloadManager(() => settingsRef.current);
  }

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 3200);
  }, []);

  const refreshHiveStats = useCallback(async () => {
    const stats = await syncoHiveDb.getStats();
    setHiveStats(stats);
  }, []);

  // Boot SyncoHiveDB + BackgroundDownloadManager
  useEffect(() => {
    let active = true;
    const manager = managerRef.current!;

    const unsubManager = manager.subscribe((snap) => {
      if (!active) return;
      setQueue(snap.tasks);
      setBatches(snap.batches);
      setHistory(snap.history);
      setForeground(snap.foreground);
    });

    const unsubHive = syncoHiveDb.subscribe(() => {
      if (active) void refreshHiveStats();
    });

    void (async () => {
      const savedSettings = await syncoHiveDb.getSettings();
      if (!active) return;
      setSettings(savedSettings);
      settingsRef.current = savedSettings;
      setSettingsLoaded(true);
      await manager.init();
      await refreshHiveStats();
    })();

    return () => {
      active = false;
      unsubManager();
      unsubHive();
    };
  }, [refreshHiveStats]);

  // Listen to OS theme preference
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const resolvedIsDark =
    settings.themeMode === 'dark' || (settings.themeMode === 'system' && systemDark);

  useEffect(() => {
    const root = document.documentElement;
    if (resolvedIsDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.style.setProperty('--synco-accent', settings.accentColor);
    root.style.setProperty('--synco-accent-rgb', hexToRgbTuple(settings.accentColor));
  }, [resolvedIsDark, settings.accentColor]);

  // Persist settings to Hive box whenever updated
  useEffect(() => {
    if (!settingsLoaded) return;
    void syncoHiveDb.saveSettings(settings);
  }, [settings, settingsLoaded]);

  const updateSettings = useCallback((patch: Partial<PersistedSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const refreshDiagnostics = useCallback(async () => {
    setIsCheckingDiagnostics(true);
    try {
      const customBackend =
        settingsRef.current.backendUrl && settingsRef.current.backendUrl !== 'builtin'
          ? settingsRef.current.backendUrl.replace(/\/+$/, '')
          : '';

      // 1. Prefer Native Android on-device diagnostics when running inside Synco APK
      if (hasNativeSyncoDownloader() && !customBackend) {
        const nativeDiag = await nativeGetDiagnostics();
        if (nativeDiag) {
          setDiagnostics(nativeDiag);
          return;
        }
      }

      // 2. Try built-in Express `/api/diagnostics` safely
      const backendParam = encodeURIComponent(settingsRef.current.backendUrl || 'builtin');
      const res = await safeFetchJson<EngineDiagnostics>(`/api/diagnostics?backendUrl=${backendParam}`);
      if (res.ok && res.data) {
        setDiagnostics(res.data);
        return;
      }

      // 3. If SPA fallback (Capacitor WebView) with a custom backend URL, ping custom backend directly
      if (res.isHtmlFallback && customBackend) {
        const directRes = await safeFetchJson<Record<string, unknown>>(`${customBackend}/health`);
        setDiagnostics({
          ytDlpAvailable: directRes.ok,
          ytDlpVersion: directRes.ok ? 'Remote Backend' : 'Unavailable',
          ffmpegAvailable: directRes.ok,
          jsRuntimeName: 'Remote API',
          jsRuntimePath: customBackend,
          backendReachable: directRes.ok,
          backendLabel: customBackend,
          platformLabel: isNativeCapacitorApp() ? 'Android (Remote)' : 'Web (Remote)',
        });
        return;
      }

      setDiagnostics({
        ytDlpAvailable: false,
        ytDlpVersion: 'Unavailable',
        ffmpegAvailable: false,
        jsRuntimeName: isNativeCapacitorApp() ? 'Android WebView' : 'Browser',
        jsRuntimePath: 'Standalone',
        backendReachable: false,
        backendLabel: settingsRef.current.backendUrl,
        platformLabel: isNativeCapacitorApp() ? 'Android' : 'Web',
      });
    } finally {
      setIsCheckingDiagnostics(false);
    }
  }, []);

  const updateNativeEngine = useCallback(async () => {
    const res = await nativeUpdateEngine();
    if (res) {
      showToast(res.version ? `yt-dlp updated (${res.version})` : 'yt-dlp is up to date');
      await refreshDiagnostics();
    } else {
      showToast('On-device engine update unavailable');
    }
  }, [refreshDiagnostics, showToast]);

  useEffect(() => {
    if (!settingsLoaded) return;
    void refreshDiagnostics();
  }, [refreshDiagnostics, settings.backendUrl, settingsLoaded]);

  const fetchVideoInfo = useCallback(
    async (rawUrl: string, parsed: ParsedMediaInput): Promise<VideoInfo> => {
      const targetUrl = parsed.cleanUrl || rawUrl;

      // 1. Try built-in Express API safely
      const res = await safeFetchJson<Partial<VideoInfo> & { error?: string }>('/api/video-info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: targetUrl,
          searchHint: parsed.searchHint,
          backendUrl: settingsRef.current.backendUrl,
        }),
      });

      if (res.ok && res.data) {
        return {
          title: res.data.title || parsed.searchHint || parsed.displayDomain || 'Media Item',
          uploader: res.data.uploader || PLATFORM_DISPLAY_NAMES[parsed.platform],
          thumbnail: res.data.thumbnail || parsed.instantThumbnail || '',
          duration: res.data.duration || '',
          url: res.data.url || parsed.cleanUrl,
          platform: parsed.platform,
          availableQualities:
            Array.isArray(res.data.availableQualities) && res.data.availableQualities.length > 0
              ? res.data.availableQualities
              : ['Best', '2160p', '1440p', '1080p', '720p', '480p', '360p'],
        };
      }

      // 2. Fallback to Native Android yt-dlp or CORS-friendly client metadata
      const clientMeta = await resolveMetadataClientSide(rawUrl, parsed);
      const nativeMeta = hasNativeSyncoDownloader()
        ? await nativeGetInfo(targetUrl, false)
        : null;

      return {
        title:
          nativeMeta?.title ||
          clientMeta.title ||
          parsed.searchHint ||
          parsed.displayDomain ||
          'Media Item',
        uploader:
          nativeMeta?.uploader ||
          clientMeta.uploader ||
          PLATFORM_DISPLAY_NAMES[parsed.platform],
        thumbnail:
          nativeMeta?.thumbnail || clientMeta.thumbnail || parsed.instantThumbnail || '',
        duration: nativeMeta?.duration || clientMeta.duration || '',
        url: nativeMeta?.url || parsed.cleanUrl,
        platform: parsed.platform,
        availableQualities: ['Best', '2160p', '1440p', '1080p', '720p', '480p', '360p'],
      };
    },
    []
  );

  const fetchPlaylistInfo = useCallback(
    async (rawUrl: string, parsed: ParsedMediaInput): Promise<PlaylistInfo> => {
      const targetUrl = parsed.cleanUrl || rawUrl;

      const res = await safeFetchJson<Partial<PlaylistInfo> & { error?: string }>(
        '/api/playlist-info',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: targetUrl,
            isChannel: parsed.contentType === MediaContentType.channel,
            backendUrl: settingsRef.current.backendUrl,
          }),
        }
      );

      if (res.ok && res.data) {
        return {
          title: res.data.title || parsed.displayDomain || 'Collection',
          uploader: res.data.uploader || PLATFORM_DISPLAY_NAMES[parsed.platform],
          thumbnail: res.data.thumbnail || parsed.instantThumbnail || '',
          url: res.data.url || parsed.cleanUrl,
          isChannel: parsed.contentType === MediaContentType.channel,
          entries: Array.isArray(res.data.entries) ? res.data.entries : [],
        };
      }

      const nativeMeta = hasNativeSyncoDownloader()
        ? await nativeGetInfo(targetUrl, true)
        : null;
      const clientMeta = await resolveMetadataClientSide(rawUrl, parsed);

      return {
        title: nativeMeta?.title || clientMeta.title || parsed.displayDomain || 'Collection',
        uploader:
          nativeMeta?.uploader ||
          clientMeta.uploader ||
          PLATFORM_DISPLAY_NAMES[parsed.platform],
        thumbnail:
          nativeMeta?.thumbnail || clientMeta.thumbnail || parsed.instantThumbnail || '',
        url: nativeMeta?.url || parsed.cleanUrl,
        isChannel: parsed.contentType === MediaContentType.channel,
        entries: Array.isArray(nativeMeta?.entries)
          ? nativeMeta.entries.map((e, idx) => ({
              ...e,
              id: e.id || `native-${idx + 1}`,
            }))
          : [],
      };
    },
    []
  );

  const enqueueFromInput = useCallback(
    async (rawText: string, modeOverride?: AppMediaMode) => {
      return managerRef.current!.enqueueFromInput(rawText, modeOverride);
    },
    []
  );

  const enqueueConfiguredDownload = useCallback(
    async (params: {
      rawInput: string;
      parsed: ParsedMediaInput;
      config: DownloadConfig;
      videoInfo?: VideoInfo;
      playlistInfo?: PlaylistInfo;
    }) => {
      await managerRef.current!.enqueueConfigured(params);
    },
    []
  );

  const exportHiveSnapshot = useCallback(async () => {
    const json = await syncoHiveDb.exportSnapshot();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `synco-hive-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported Synco Hive database backup');
  }, [showToast]);

  const activeCount = queue.filter((t) => isTaskActive(t.status)).length;
  const completedCount = queue.filter((t) => t.status === DownloadTaskStatus.completed).length;
  const failedCount = queue.filter((t) => t.status === DownloadTaskStatus.failed).length;

  return (
    <AppStateContext.Provider
      value={{
        ...settings,
        resolvedIsDark,
        queue,
        batches,
        history,
        foreground,
        hiveStats,
        activeCount,
        completedCount,
        failedCount,
        diagnostics,
        isCheckingDiagnostics,
        toastMessage,
        showToast,
        setThemeMode: (themeMode) => updateSettings({ themeMode }),
        setAccentColor: (accentColor) => updateSettings({ accentColor }),
        setMediaMode: (mediaMode) => updateSettings({ mediaMode }),
        setDefaultVideoQuality: (defaultVideoQuality) => updateSettings({ defaultVideoQuality }),
        setDefaultAudioFormat: (defaultAudioFormat) => updateSettings({ defaultAudioFormat }),
        setDefaultAudioBitrate: (defaultAudioBitrate) => updateSettings({ defaultAudioBitrate }),
        setMaxConcurrentDownloads: (maxConcurrentDownloads) =>
          updateSettings({ maxConcurrentDownloads }),
        toggleInstantDownload: (instantDownload) => updateSettings({ instantDownload }),
        toggleForegroundNotifications: (foregroundNotifications) =>
          updateSettings({ foregroundNotifications }),
        toggleAutoDetectClipboard: (autoDetectClipboard) => updateSettings({ autoDetectClipboard }),
        toggleAutoCreateSubfolders: (autoCreateSubfolders) => updateSettings({ autoCreateSubfolders }),
        toggleEmbedMetadata: (embedMetadata) => updateSettings({ embedMetadata }),
        toggleIncognito: (incognitoMode) => updateSettings({ incognitoMode }),
        setBackendUrl: (backendUrl) => updateSettings({ backendUrl: backendUrl.trim() || 'builtin' }),
        fetchVideoInfo,
        fetchPlaylistInfo,
        enqueueFromInput,
        enqueueConfiguredDownload,
        pauseTask: (id) => void managerRef.current!.pauseTask(id),
        resumeTask: (id) => void managerRef.current!.resumeTask(id),
        cancelTask: (id) => void managerRef.current!.cancelTask(id),
        retryTask: (id) => void managerRef.current!.retryTask(id),
        removeTask: (id) => void managerRef.current!.removeTask(id),
        removeBatch: (id) => void managerRef.current!.removeBatch(id),
        clearCompleted: () => void managerRef.current!.clearCompleted(),
        clearHistory: () => void managerRef.current!.clearHistory(),
        removeHistoryItem: (id) => void managerRef.current!.removeHistoryItem(id),
        requestNotificationPermission: () => managerRef.current!.requestNotificationPermission(),
        exportHiveSnapshot,
        refreshDiagnostics,
        hasNativeEngine: hasNativeSyncoDownloader(),
        updateNativeEngine,
      }}
    >
      {children}
    </AppStateContext.Provider>
  );
};

export function useAppState(): AppStateContextValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used within AppStateProvider');
  return ctx;
}
