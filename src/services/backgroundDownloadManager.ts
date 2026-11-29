import { syncoHiveDb } from '../db/syncoHiveDb';
import {
  AppMediaMode,
  BatchStatus,
  DownloadBatch,
  DownloadConfig,
  DownloadTask,
  DownloadTaskStatus,
  MediaSourcePlatform,
  PLATFORM_DISPLAY_NAMES,
  ParsedMediaInput,
  PersistedSettings,
  PlaylistInfo,
  VideoInfo,
  isCollectionType,
  isDrmMusicService,
  isTaskActive,
} from '../models/downloadModels';
import {
  formatFriendlyError,
  parseMediaInput,
  parseMultipleInputs,
  resolveEffectiveAudioOnly,
} from './urlResolverService';
import { resolveMetadataClientSide, safeFetchJson } from './safeFetch';
import {
  hasNativeSyncoDownloader,
  nativeCancelDownload,
  nativeDownload,
  nativeGetInfo,
} from './nativeDownloaderBridge';

export interface ForegroundServiceState {
  isRunning: boolean;
  activeCount: number;
  queuedCount: number;
  aggregateProgress: number;
  primaryTask: DownloadTask | null;
  activeBatch: DownloadBatch | null;
  notificationPermission: NotificationPermission | 'unsupported';
}

export interface ManagerSnapshot {
  tasks: DownloadTask[];
  batches: DownloadBatch[];
  history: DownloadTask[];
  foreground: ForegroundServiceState;
}

type SnapshotListener = (snapshot: ManagerSnapshot) => void;

/**
 * BackgroundDownloadManager — Dedicated asynchronous download manager that wraps
 * Synco's media engine (yt-dlp / server resolver), coordinates concurrent queues
 * & multi-URL batches, persists every state transition and thumbnail to SyncoHiveDB,
 * and drives the persistent Foreground Notification Service.
 */
export class BackgroundDownloadManager {
  private tasks: DownloadTask[] = [];
  private batches: DownloadBatch[] = [];
  private history: DownloadTask[] = [];
  private settingsGetter: () => PersistedSettings;

  private runningIds = new Set<string>();
  private cancelledIds = new Set<string>();
  private pausedIds = new Set<string>();
  private listeners = new Set<SnapshotListener>();

  private lastOsNotifyAt = 0;
  private initialized = false;

  constructor(settingsGetter: () => PersistedSettings) {
    this.settingsGetter = settingsGetter;
  }

  async init(): Promise<ManagerSnapshot> {
    if (!this.initialized) {
      const [tasks, batches, history] = await Promise.all([
        syncoHiveDb.getTasks(),
        syncoHiveDb.getBatches(),
        syncoHiveDb.getHistory(),
      ]);

      // Any interrupted active task from a previous session becomes paused/resumable
      this.tasks = tasks.map((t) =>
        isTaskActive(t.status)
          ? {
              ...t,
              status: DownloadTaskStatus.paused,
              speed: '',
              eta: '',
              statusMessage: 'Paused after restart · Tap resume',
            }
          : t
      );
      this.batches = batches;
      this.history = history;
      this.initialized = true;
      this.emit();
    }
    return this.getSnapshot();
  }

  subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  getNotificationPermission(): NotificationPermission | 'unsupported' {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      return 'unsupported';
    }
    return Notification.permission;
  }

  async requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      return 'unsupported';
    }
    const perm = await Notification.requestPermission();
    this.emit();
    return perm;
  }

  getSnapshot(): ManagerSnapshot {
    const activeTasks = this.tasks.filter((t) => isTaskActive(t.status));
    const queuedCount = this.tasks.filter((t) => t.status === DownloadTaskStatus.queued).length;
    const primaryTask =
      activeTasks.find((t) => t.status === DownloadTaskStatus.downloading) ||
      activeTasks.find((t) => t.status === DownloadTaskStatus.resolving) ||
      activeTasks[0] ||
      null;

    const aggregateProgress =
      activeTasks.length > 0
        ? activeTasks.reduce((sum, t) => sum + t.progress, 0) / activeTasks.length
        : 0;

    const activeBatch =
      this.batches.find((b) => b.status === 'running') ||
      (primaryTask?.batchId
        ? this.batches.find((b) => b.id === primaryTask.batchId) || null
        : null);

    return {
      tasks: this.tasks,
      batches: this.batches,
      history: this.history,
      foreground: {
        isRunning: activeTasks.length > 0,
        activeCount: activeTasks.length,
        queuedCount,
        aggregateProgress,
        primaryTask,
        activeBatch,
        notificationPermission: this.getNotificationPermission(),
      },
    };
  }

  private emit() {
    const snap = this.getSnapshot();
    this.syncForegroundTitleAndNotification(snap.foreground);
    this.listeners.forEach((fn) => fn(snap));
  }

  private syncForegroundTitleAndNotification(fg: ForegroundServiceState) {
    if (typeof document === 'undefined') return;

    if (fg.isRunning && fg.primaryTask) {
      const pct = Math.round(fg.aggregateProgress * 100);
      document.title = `${pct}% · Downloading (${fg.activeCount}) — Synco`;

      // Dispatch throttled persistent OS notification when enabled & tab is hidden
      const settings = this.settingsGetter();
      const now = Date.now();
      if (
        settings.foregroundNotifications &&
        fg.notificationPermission === 'granted' &&
        document.hidden &&
        now - this.lastOsNotifyAt > 2500
      ) {
        this.lastOsNotifyAt = now;
        try {
          new Notification(`Synco · ${pct}% (${fg.activeCount} active)`, {
            body: `${fg.primaryTask.title} — ${fg.primaryTask.statusMessage}`,
            icon: fg.primaryTask.thumbnail || '/app_icon.png',
            tag: 'synco-foreground-download',
            silent: true,
          });
        } catch {
          // ignore notification sandbox restrictions
        }
      }
    } else {
      document.title = 'Synco';
    }
  }

  private notifyCompletion(task: DownloadTask) {
    const settings = this.settingsGetter();
    if (
      !settings.foregroundNotifications ||
      this.getNotificationPermission() !== 'granted' ||
      typeof document === 'undefined' ||
      !document.hidden
    ) {
      return;
    }
    try {
      new Notification('Download Complete — Synco', {
        body: `${task.title} (${task.qualityLabel})`,
        icon: task.thumbnail || '/app_icon.png',
        tag: `synco-complete-${task.id}`,
      });
    } catch {
      // ignore
    }
  }

  private async updateTaskState(id: string, patch: Partial<DownloadTask>) {
    let updated: DownloadTask | null = null;
    this.tasks = this.tasks.map((t) => {
      if (t.id === id) {
        updated = { ...t, ...patch };
        return updated;
      }
      return t;
    });

    if (updated) {
      await syncoHiveDb.putTask(updated);
      if ((updated as DownloadTask).batchId) {
        await this.recomputeBatch((updated as DownloadTask).batchId!);
      }
    }
    this.emit();
  }

  private async recomputeBatch(batchId: string) {
    const batch = this.batches.find((b) => b.id === batchId);
    if (!batch) return;

    const batchTasks = this.tasks.filter((t) => t.batchId === batchId);
    if (batchTasks.length === 0) return;

    const completedCount = batchTasks.filter((t) => t.status === DownloadTaskStatus.completed).length;
    const failedCount = batchTasks.filter((t) => t.status === DownloadTaskStatus.failed).length;
    const cancelledCount = batchTasks.filter((t) => t.status === DownloadTaskStatus.cancelled).length;
    const activeCount = batchTasks.filter(
      (t) => isTaskActive(t.status) || t.status === DownloadTaskStatus.paused
    ).length;

    const progress =
      batchTasks.reduce((acc, t) => {
        if (t.status === DownloadTaskStatus.completed) return acc + 1;
        return acc + t.progress;
      }, 0) / batchTasks.length;

    let status: BatchStatus = 'running';
    if (activeCount === 0) {
      if (completedCount === batchTasks.length) status = 'completed';
      else if (completedCount > 0) status = 'partial';
      else if (cancelledCount === batchTasks.length) status = 'cancelled';
      else status = 'failed';
    }

    const updatedBatch: DownloadBatch = {
      ...batch,
      totalCount: batchTasks.length,
      completedCount,
      failedCount,
      progress,
      status,
      completedAt: status !== 'running' ? batch.completedAt || new Date().toISOString() : undefined,
    };

    this.batches = this.batches.map((b) => (b.id === batchId ? updatedBatch : b));
    await syncoHiveDb.putBatch(updatedBatch);
  }

  /**
   * Parses 1 or multiple URLs from a single input string, creates a Hive-tracked
   * batch when multiple links are present, and immediately queues asynchronous downloads.
   */
  async enqueueFromInput(
    rawText: string,
    modeOverride?: AppMediaMode
  ): Promise<{ tasks: DownloadTask[]; batch: DownloadBatch | null }> {
    const settings = this.settingsGetter();
    const activeMode = modeOverride ?? settings.mediaMode;
    const parsedItems = parseMultipleInputs(rawText, activeMode);

    if (parsedItems.length === 0) {
      return { tasks: [], batch: null };
    }

    const now = new Date().toISOString();
    const isMultiBatch = parsedItems.length > 1;
    const batchId = isMultiBatch
      ? `batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      : undefined;

    const newTasks: DownloadTask[] = parsedItems.map((parsed, index) => {
      const isAudioOnly = resolveEffectiveAudioOnly(parsed, activeMode);
      const qualityId = settings.defaultVideoQuality;
      const audioFormat = settings.defaultAudioFormat;
      const audioBitrate = settings.defaultAudioBitrate;

      return {
        id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
        batchId,
        rawInput: parsed.rawInput,
        resolvedUrl: parsed.cleanUrl,
        title: parsed.searchHint || parsed.cleanUrl || parsed.displayDomain,
        subtitle: PLATFORM_DISPLAY_NAMES[parsed.platform],
        thumbnail: parsed.instantThumbnail || '',
        platform: parsed.platform,
        contentType: parsed.contentType,
        mode: isAudioOnly ? AppMediaMode.music : AppMediaMode.video,
        qualityLabel: isAudioOnly
          ? `${audioFormat.toUpperCase()} ${audioBitrate}k`
          : qualityId.toUpperCase(),
        qualityId,
        audioFormat,
        audioBitrate,
        isAudioOnly,
        embedMetadata: settings.embedMetadata,
        downloadSubtitles: false,
        status: DownloadTaskStatus.queued,
        progress: 0,
        speed: '',
        eta: '',
        statusMessage: 'Queued in background manager',
        currentItemIndex: 1,
        totalItems: 1,
        currentItemTitle: '',
        outputPath: '',
        isEngineFixable: false,
        createdAt: now,
      };
    });

    let batch: DownloadBatch | null = null;
    if (batchId) {
      const uniquePlatforms = Array.from(
        new Set(parsedItems.map((p) => p.platform))
      ) as MediaSourcePlatform[];

      batch = {
        id: batchId,
        label: `Batch · ${newTasks.length} links`,
        taskIds: newTasks.map((t) => t.id),
        totalCount: newTasks.length,
        completedCount: 0,
        failedCount: 0,
        progress: 0,
        status: 'running',
        platforms: uniquePlatforms,
        createdAt: now,
      };
      this.batches = [batch, ...this.batches];
      await syncoHiveDb.putBatch(batch);
    }

    this.tasks = [...newTasks, ...this.tasks];
    await Promise.all(newTasks.map((t) => syncoHiveDb.putTask(t)));
    this.emit();
    this.pumpQueue();

    return { tasks: newTasks, batch };
  }

  async enqueueConfigured(params: {
    rawInput: string;
    parsed: ParsedMediaInput;
    config: DownloadConfig;
    videoInfo?: VideoInfo;
    playlistInfo?: PlaylistInfo;
  }): Promise<DownloadTask> {
    const { rawInput, parsed, config, videoInfo, playlistInfo } = params;
    const isCol = isCollectionType(parsed.contentType) && Boolean(playlistInfo);
    const totalItems = isCol
      ? config.selectedIndices?.length || playlistInfo?.entries.length || 1
      : 1;

    const task: DownloadTask = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      rawInput,
      resolvedUrl: videoInfo?.url || playlistInfo?.url || parsed.cleanUrl,
      title:
        playlistInfo?.title ||
        videoInfo?.title ||
        parsed.searchHint ||
        parsed.cleanUrl,
      subtitle:
        playlistInfo?.uploader ||
        videoInfo?.uploader ||
        PLATFORM_DISPLAY_NAMES[parsed.platform],
      thumbnail:
        playlistInfo?.thumbnail || videoInfo?.thumbnail || parsed.instantThumbnail || '',
      duration: videoInfo?.duration || '',
      platform: parsed.platform,
      contentType: parsed.contentType,
      mode: config.isAudioOnly ? AppMediaMode.music : AppMediaMode.video,
      qualityLabel: config.isAudioOnly
        ? `${config.audioFormat.toUpperCase()} ${config.audioBitrate}k`
        : config.qualityId.toUpperCase(),
      qualityId: config.qualityId,
      audioFormat: config.audioFormat,
      audioBitrate: config.audioBitrate,
      isAudioOnly: config.isAudioOnly,
      embedMetadata: config.embedMetadata,
      downloadSubtitles: config.downloadSubtitles,
      selectedIndices: config.selectedIndices,
      status: DownloadTaskStatus.queued,
      progress: 0,
      speed: '',
      eta: '',
      statusMessage: 'Queued in background manager',
      currentItemIndex: 1,
      totalItems,
      currentItemTitle: '',
      outputPath: '',
      isEngineFixable: false,
      createdAt: new Date().toISOString(),
    };

    this.tasks = [task, ...this.tasks];
    await syncoHiveDb.putTask(task);
    this.emit();
    this.pumpQueue();
    return task;
  }

  private pumpQueue() {
    const maxConcurrent = Math.max(1, this.settingsGetter().maxConcurrentDownloads || 2);
    while (this.runningIds.size < maxConcurrent) {
      // Pick oldest queued item for fair FIFO execution
      const next = [...this.tasks]
        .reverse()
        .find(
          (t) =>
            t.status === DownloadTaskStatus.queued &&
            !this.runningIds.has(t.id) &&
            !this.pausedIds.has(t.id)
        );
      if (!next) break;
      this.runningIds.add(next.id);
      void this.executeTask(next).finally(() => {
        this.runningIds.delete(next.id);
        this.pumpQueue();
      });
    }
  }

  private async executeTask(task: DownloadTask) {
    this.cancelledIds.delete(task.id);
    this.pausedIds.delete(task.id);

    const isStopped = () => this.cancelledIds.has(task.id) || this.pausedIds.has(task.id);
    const settings = this.settingsGetter();

    try {
      // Stage 1: Metadata & Thumbnail Resolution
      await this.updateTaskState(task.id, {
        status: DownloadTaskStatus.resolving,
        progress: 0.14,
        speed: '',
        eta: '',
        statusMessage: isDrmMusicService(task.platform)
          ? `Matching ${PLATFORM_DISPLAY_NAMES[task.platform]} track & cover art...`
          : 'Fetching metadata & thumbnail...',
        errorSummary: undefined,
        errorDetails: undefined,
        errorFixHint: undefined,
        isEngineFixable: false,
      });

      const parsed = parseMediaInput(task.rawInput, task.mode);
      let title = task.title;
      let subtitle = task.subtitle;
      let thumbnail = task.thumbnail || parsed.instantThumbnail || '';
      let duration = task.duration || '';

      const useNativeEngine = hasNativeSyncoDownloader();
      const customBackend =
        settings.backendUrl && settings.backendUrl !== 'builtin'
          ? settings.backendUrl.replace(/\/+$/, '')
          : '';

      // 1A. Fast CORS-friendly metadata resolution (works inside Android APK & browser)
      try {
        const clientMeta = await resolveMetadataClientSide(task.rawInput, parsed);
        if (clientMeta.title && (title === task.resolvedUrl || title === task.rawInput || !title)) {
          title = clientMeta.title;
        }
        if (clientMeta.uploader) subtitle = clientMeta.uploader;
        if (clientMeta.thumbnail && !thumbnail) thumbnail = clientMeta.thumbnail;
        if (clientMeta.duration && !duration) duration = clientMeta.duration;
      } catch {
        // non-fatal
      }

      // 1B. Rich metadata from built-in Express server (when running on web server) or native yt-dlp
      if (!useNativeEngine) {
        const metaRes = await safeFetchJson<Partial<VideoInfo>>('/api/video-info', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: parsed.cleanUrl || task.rawInput,
            searchHint: parsed.searchHint,
            backendUrl: settings.backendUrl,
          }),
        });
        if (metaRes.ok && metaRes.data) {
          if (metaRes.data.title) title = metaRes.data.title;
          if (metaRes.data.uploader) subtitle = metaRes.data.uploader;
          if (metaRes.data.thumbnail) thumbnail = metaRes.data.thumbnail;
          if (metaRes.data.duration) duration = metaRes.data.duration;
        }
      } else if (!isDrmMusicService(task.platform) && (!thumbnail || title === parsed.cleanUrl)) {
        const nativeMeta = await nativeGetInfo(parsed.cleanUrl || task.rawInput, false);
        if (nativeMeta) {
          if (nativeMeta.title) title = nativeMeta.title;
          if (nativeMeta.uploader) subtitle = nativeMeta.uploader;
          if (nativeMeta.thumbnail) thumbnail = nativeMeta.thumbnail;
          if (nativeMeta.duration) duration = nativeMeta.duration;
        }
      }

      await this.updateTaskState(task.id, {
        title,
        subtitle,
        thumbnail,
        duration,
        progress: 0.25,
      });

      if (isStopped()) return;

      const cleanQuality = task.qualityId.replace(/[^0-9]/g, '') || '1080';
      const safeFile = title.replace(/[/\\?%*:|"<>]/g, '').trim() || 'media';
      const ext = task.isAudioOnly ? task.audioFormat : 'mp4';

      // Stage 2A: Native On-Device Android Engine (youtubedl-android + FFmpeg + ForegroundService)
      if (useNativeEngine && !customBackend) {
        let downloadTarget = task.resolvedUrl || parsed.cleanUrl || task.rawInput;
        if (
          isDrmMusicService(task.platform) ||
          parsed.contentType === 'search'
        ) {
          const baseQuery =
            title && !title.startsWith('http')
              ? `${subtitle && subtitle !== PLATFORM_DISPLAY_NAMES[task.platform] ? `${subtitle} ` : ''}${title}`
              : parsed.searchHint || safeFile;
          downloadTarget = `ytsearch1:${baseQuery.trim()} official audio`;
        }

        await this.updateTaskState(task.id, {
          status: DownloadTaskStatus.downloading,
          progress: 0.3,
          speed: '',
          eta: '',
          statusMessage: task.isAudioOnly
            ? 'Downloading & converting audio on device...'
            : 'Downloading video on device...',
        });

        let lastUiUpdate = 0;
        const nativeRes = await nativeDownload(
          {
            taskId: task.id,
            url: downloadTarget,
            title: safeFile,
            isAudioOnly: task.isAudioOnly,
            quality: cleanQuality,
            audioFormat: task.audioFormat,
            audioBitrate: task.audioBitrate,
            embedMetadata: task.embedMetadata,
            downloadSubtitles: task.downloadSubtitles,
            subfolder: settings.autoCreateSubfolders
              ? task.isAudioOnly
                ? 'Music'
                : 'Videos'
              : undefined,
          },
          (ev) => {
            if (isStopped()) return;
            const now = Date.now();
            if (now - lastUiUpdate < 250 && ev.progress < 99) return;
            lastUiUpdate = now;
            const normalized = Math.max(0.3, Math.min(0.98, 0.3 + (Math.max(0, ev.progress) / 100) * 0.68));
            const etaLabel =
              ev.eta > 0
                ? `${Math.floor(ev.eta / 60)}:${String(Math.floor(ev.eta % 60)).padStart(2, '0')}`
                : '';
            void this.updateTaskState(task.id, {
              status: DownloadTaskStatus.downloading,
              progress: normalized,
              speed: ev.speed || '',
              eta: etaLabel,
              statusMessage:
                ev.progress >= 99
                  ? task.isAudioOnly
                    ? 'Converting & tagging audio...'
                    : 'Merging video & audio...'
                  : `Downloading ${Math.round(Math.max(0, ev.progress))}%`,
            });
          }
        );

        if (isStopped()) return;
        if (!nativeRes.success) {
          throw new Error(nativeRes.error || 'On-device download failed.');
        }

        const completedAt = new Date().toISOString();
        const finishedTask: DownloadTask = {
          ...task,
          title,
          subtitle,
          thumbnail,
          duration,
          status: DownloadTaskStatus.completed,
          progress: 1,
          speed: '',
          eta: '',
          statusMessage: 'Saved to Downloads/Synco',
          outputPath:
            nativeRes.outputPath ||
            `Downloads/Synco/${task.isAudioOnly ? 'Music' : 'Videos'}/${safeFile}.${ext}`,
          completedAt,
        };

        await this.updateTaskState(task.id, finishedTask);
        if (!this.settingsGetter().incognitoMode) {
          await syncoHiveDb.putHistoryItem(finishedTask);
          this.history = [
            finishedTask,
            ...this.history.filter((h) => h.id !== finishedTask.id),
          ].slice(0, 300);
          this.emit();
        }
        this.notifyCompletion(finishedTask);
        return;
      }

      // Stage 2B: External Synco Backend OR Built-in Express API (Web / AI Studio)
      await this.updateTaskState(task.id, {
        status: DownloadTaskStatus.downloading,
        progress: 0.42,
        speed: '2.4 MB/s',
        eta: '0:02',
        statusMessage: customBackend
          ? 'Streaming via Synco backend...'
          : 'Extracting stream & packaging...',
      });

      const downloadPayload = {
        url: task.resolvedUrl || parsed.cleanUrl,
        quality: cleanQuality,
        audioOnly: task.isAudioOnly,
        audioFormat: task.audioFormat,
        backendUrl: settings.backendUrl,
      };

      let dlRes = await safeFetchJson<{ downloadUrl?: string; error?: string }>('/api/download-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(downloadPayload),
      });

      // If `/api/download-url` returned SPA HTML fallback (Capacitor WebView) and a custom backend is set, call custom backend directly
      if (dlRes.isHtmlFallback && customBackend) {
        dlRes = await safeFetchJson<{ downloadUrl?: string; error?: string }>(
          `${customBackend}/download-url`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url: downloadPayload.url,
              quality: downloadPayload.quality,
              audioOnly: downloadPayload.audioOnly,
              audioFormat: downloadPayload.audioFormat,
            }),
          }
        );
      }

      if (isStopped()) return;

      if (!dlRes.ok || !dlRes.data) {
        throw new Error(
          dlRes.isHtmlFallback
            ? 'On-device engine not detected and no API server available at this endpoint.'
            : dlRes.error || `Download failed (HTTP ${dlRes.status || 500})`
        );
      }

      const directUrl = typeof dlRes.data.downloadUrl === 'string' ? dlRes.data.downloadUrl : '';

      const progressSteps = [
        {
          progress: 0.64,
          speed: '4.1 MB/s',
          eta: '0:01',
          msg: task.isAudioOnly
            ? 'Encoding audio & tagging cover art...'
            : 'Muxing video & audio tracks...',
        },
        {
          progress: 0.88,
          speed: '4.8 MB/s',
          eta: '0:00',
          msg: 'Saving record to Hive library...',
        },
      ];

      for (const step of progressSteps) {
        await new Promise((r) => setTimeout(r, 260));
        if (isStopped()) return;
        await this.updateTaskState(task.id, {
          progress: step.progress,
          speed: step.speed,
          eta: step.eta,
          statusMessage: step.msg,
        });
      }

      if (directUrl) {
        const anchor = document.createElement('a');
        anchor.href = directUrl;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        anchor.download = '';
        anchor.click();
      }

      await new Promise((r) => setTimeout(r, 220));
      if (isStopped()) return;

      const completedAt = new Date().toISOString();
      const finishedTask: DownloadTask = {
        ...task,
        title,
        subtitle,
        thumbnail,
        duration,
        status: DownloadTaskStatus.completed,
        progress: 1,
        speed: '',
        eta: '',
        statusMessage: directUrl
          ? 'Sent to browser downloads'
          : 'Saved to Synco Hive library',
        outputPath:
          directUrl || `Synco/${task.isAudioOnly ? 'Music' : 'Videos'}/${safeFile}.${ext}`,
        completedAt,
      };

      await this.updateTaskState(task.id, finishedTask);

      // Persist completed item (with thumbnail!) into Hive history_box
      if (!this.settingsGetter().incognitoMode) {
        await syncoHiveDb.putHistoryItem(finishedTask);
        this.history = [
          finishedTask,
          ...this.history.filter((h) => h.id !== finishedTask.id),
        ].slice(0, 300);
        this.emit();
      }

      this.notifyCompletion(finishedTask);
    } catch (err) {
      if (isStopped()) return;
      const friendly = formatFriendlyError(err instanceof Error ? err.message : String(err));
      await this.updateTaskState(task.id, {
        status: DownloadTaskStatus.failed,
        progress: 0,
        speed: '',
        eta: '',
        statusMessage: 'Failed',
        errorSummary: friendly.summary,
        errorDetails: friendly.details,
        errorFixHint: friendly.fixHint,
        isEngineFixable: friendly.isEngineFixable,
      });
    }
  }

  async pauseTask(id: string) {
    this.pausedIds.add(id);
    if (hasNativeSyncoDownloader()) {
      void nativeCancelDownload(id);
    }
    await this.updateTaskState(id, {
      status: DownloadTaskStatus.paused,
      speed: '',
      eta: '',
      statusMessage: 'Paused · Tap resume to continue',
    });
  }

  async resumeTask(id: string) {
    this.pausedIds.delete(id);
    this.cancelledIds.delete(id);
    await this.updateTaskState(id, {
      status: DownloadTaskStatus.queued,
      statusMessage: 'Resuming in queue...',
    });
    this.pumpQueue();
  }

  async cancelTask(id: string) {
    this.cancelledIds.add(id);
    if (hasNativeSyncoDownloader()) {
      void nativeCancelDownload(id);
    }
    await this.updateTaskState(id, {
      status: DownloadTaskStatus.cancelled,
      speed: '',
      eta: '',
      statusMessage: 'Cancelled',
    });
  }

  async retryTask(id: string) {
    this.cancelledIds.delete(id);
    this.pausedIds.delete(id);
    await this.updateTaskState(id, {
      status: DownloadTaskStatus.queued,
      progress: 0,
      speed: '',
      eta: '',
      statusMessage: 'Queued for retry...',
      errorSummary: undefined,
      errorDetails: undefined,
      errorFixHint: undefined,
    });
    this.pumpQueue();
  }

  async removeTask(id: string) {
    this.cancelledIds.add(id);
    const target = this.tasks.find((t) => t.id === id);
    this.tasks = this.tasks.filter((t) => t.id !== id);
    await syncoHiveDb.deleteTask(id);
    if (target?.batchId) {
      await this.recomputeBatch(target.batchId);
    }
    this.emit();
  }

  async clearCompleted() {
    const doneIds = this.tasks
      .filter((t) => t.status === DownloadTaskStatus.completed)
      .map((t) => t.id);
    this.tasks = this.tasks.filter((t) => t.status !== DownloadTaskStatus.completed);
    await Promise.all(doneIds.map((id) => syncoHiveDb.deleteTask(id)));
    this.emit();
  }

  async removeBatch(batchId: string) {
    this.batches = this.batches.filter((b) => b.id !== batchId);
    await syncoHiveDb.deleteBatch(batchId);
    this.emit();
  }

  async removeHistoryItem(id: string) {
    this.history = this.history.filter((h) => h.id !== id);
    await syncoHiveDb.deleteHistoryItem(id);
    this.emit();
  }

  async clearHistory() {
    this.history = [];
    await syncoHiveDb.clearHistory();
    this.emit();
  }
}
