import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  Download,
  Layers,
  Loader2,
  Music,
  SlidersHorizontal,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import {
  AppMediaMode,
  DownloadConfig,
  DownloadTask,
  DownloadTaskStatus,
  PLATFORM_DISPLAY_NAMES,
  ParsedMediaInput,
  PlaylistInfo,
  VideoInfo,
  isCollectionType,
  isTaskActive,
} from '../models/downloadModels';
import {
  extractClipboardMediaLink,
  formatFriendlyError,
  parseMultipleInputs,
} from '../services/urlResolverService';
import { QueueItemCard } from '../components/QueueItemCard';
import { DownloadSetupModal } from '../components/DownloadSetupModal';
import { ErrorDetailsSheet } from '../components/ErrorDetailsSheet';

interface HomeScreenProps {
  onOpenSettings: () => void;
}

type QueueFilter = 'all' | 'active' | 'completed' | 'failed';

const SUPPORTED_SOURCES = [
  'YouTube & Shorts',
  'Playlists & Channels',
  'Spotify',
  'Apple Music',
  'Amazon Music',
  'SoundCloud',
  'Instagram & TikTok',
  '1,000+ Sites',
];

export const HomeScreen: React.FC<HomeScreenProps> = ({ onOpenSettings }) => {
  const appState = useAppState();
  const [rawInput, setRawInput] = useState('');
  const [isFetchingMetadata, setIsFetchingMetadata] = useState(false);
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('all');
  const [clipboardLinks, setClipboardLinks] = useState<ParsedMediaInput[]>([]);
  const [dismissedClipboardRaw, setDismissedClipboardRaw] = useState<string | null>(null);

  const [setupModalState, setSetupModalState] = useState<{
    rawInput: string;
    parsed: ParsedMediaInput;
    videoInfo?: VideoInfo;
    playlistInfo?: PlaylistInfo;
  } | null>(null);

  const [errorDetailsTask, setErrorDetailsTask] = useState<DownloadTask | null>(null);

  // Live parsing of 1 or multiple URLs in the unified input box
  const parsedPreview = useMemo(
    () => parseMultipleInputs(rawInput, appState.mediaMode),
    [rawInput, appState.mediaMode]
  );

  const detectedPlatformsLabel = useMemo(() => {
    const unique = Array.from(
      new Set(parsedPreview.map((p) => PLATFORM_DISPLAY_NAMES[p.platform]))
    );
    return unique.slice(0, 3).join(', ') + (unique.length > 3 ? ` +${unique.length - 3}` : '');
  }, [parsedPreview]);

  const checkClipboard = useCallback(async () => {
    if (!appState.autoDetectClipboard || !navigator.clipboard?.readText) return;
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text || text === dismissedClipboardRaw) return;
      const links = extractClipboardMediaLink(text, appState.mediaMode);
      if (links.length > 0) setClipboardLinks(links);
    } catch {
      // Clipboard read may require gesture
    }
  }, [appState.autoDetectClipboard, appState.mediaMode, dismissedClipboardRaw]);

  useEffect(() => {
    const onFocus = () => void checkClipboard();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [checkClipboard]);

  const handlePaste = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        appState.showToast('Clipboard is empty');
        return;
      }
      setRawInput((prev) => (prev.trim() ? `${prev.trim()}\n${text}` : text));
    } catch {
      appState.showToast('Paste directly into the input field');
    }
  };

  /**
   * Primary download action:
   * - Multiple URLs → immediately queues a tracked batch in BackgroundDownloadManager & Hive DB
   * - Single URL with Instant Download enabled → immediately downloads with optimal format & live thumbnail
   * - Single URL with Custom Options clicked (or Instant Download off) → opens DownloadSetupModal
   */
  const handleDownload = async (opts?: { overrideInput?: string; openOptionsModal?: boolean }) => {
    const sourceText = (opts?.overrideInput ?? rawInput).trim();
    if (!sourceText) return;

    const items = parseMultipleInputs(sourceText, appState.mediaMode);
    if (items.length === 0) {
      appState.showToast('Paste one or more valid video, music, or playlist links');
      return;
    }

    const shouldOpenModal =
      items.length === 1 &&
      (opts?.openOptionsModal || (!appState.instantDownload && !opts?.overrideInput));

    if (!shouldOpenModal) {
      const { tasks, batch } = await appState.enqueueFromInput(sourceText, appState.mediaMode);
      if (!opts?.overrideInput) setRawInput('');
      if (batch) {
        appState.showToast(`Batch queued · ${tasks.length} links tracked in Hive`);
      } else if (tasks.length === 1) {
        appState.showToast(`Started downloading from ${PLATFORM_DISPLAY_NAMES[tasks[0].platform]}`);
      }
      return;
    }

    // Open DownloadSetupModal for single-item quality/playlist customization
    const parsed = items[0];
    setIsFetchingMetadata(true);
    try {
      let videoInfo: VideoInfo | undefined;
      let playlistInfo: PlaylistInfo | undefined;
      if (isCollectionType(parsed.contentType)) {
        playlistInfo = await appState.fetchPlaylistInfo(parsed.rawInput, parsed);
      } else {
        videoInfo = await appState.fetchVideoInfo(parsed.rawInput, parsed);
      }
      setSetupModalState({ rawInput: parsed.rawInput, parsed, videoInfo, playlistInfo });
    } catch (err) {
      const friendly = formatFriendlyError(err instanceof Error ? err.message : String(err));
      appState.showToast(friendly.summary);
    } finally {
      setIsFetchingMetadata(false);
    }
  };

  const handleConfirmSetup = async (config: DownloadConfig) => {
    if (!setupModalState) return;
    await appState.enqueueConfiguredDownload({
      rawInput: setupModalState.rawInput,
      parsed: setupModalState.parsed,
      config,
      videoInfo: setupModalState.videoInfo,
      playlistInfo: setupModalState.playlistInfo,
    });
    setRawInput('');
    setSetupModalState(null);
    appState.showToast('Added to background download queue');
  };

  const visibleTasks = useMemo(() => {
    return appState.queue.filter((task) => {
      if (queueFilter === 'active')
        return isTaskActive(task.status) || task.status === DownloadTaskStatus.paused;
      if (queueFilter === 'completed') return task.status === DownloadTaskStatus.completed;
      if (queueFilter === 'failed') return task.status === DownloadTaskStatus.failed;
      return true;
    });
  }, [appState.queue, queueFilter]);

  const activeBatches = useMemo(
    () => appState.batches.slice(0, 3),
    [appState.batches]
  );

  const isMultiLine = rawInput.includes('\n') || parsedPreview.length > 1;

  const hasQueueOrBatches = appState.queue.length > 0 || activeBatches.length > 0;

  return (
    <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-14 sm:pt-20 pb-24 flex flex-col">
      {/* Minimal Focused Capture Zone */}
      <section className={`max-w-2xl w-full mx-auto text-center ${!hasQueueOrBatches ? 'my-auto pb-10' : ''}`}>
        <h1 className="font-display text-[30px] sm:text-[40px] font-bold tracking-[-0.035em] leading-[1.12] text-[var(--synco-text)] [text-wrap:balance]">
          Download anything from any link
        </h1>

        {/* Clipboard Quick Banner */}
        {clipboardLinks.length > 0 && (
          <div className="mt-6 rounded-2xl border border-[var(--synco-border)] bg-[var(--synco-surface)] px-4 py-3 flex items-center justify-between gap-3 text-left">
            <div className="min-w-0 flex-1">
              <p className="text-[12px] text-[var(--synco-text-muted)]">
                Clipboard ·{' '}
                {clipboardLinks.length === 1
                  ? PLATFORM_DISPLAY_NAMES[clipboardLinks[0].platform]
                  : `${clipboardLinks.length} links`}
              </p>
              <p className="text-[13.5px] font-medium truncate mt-0.5 text-[var(--synco-text)]">
                {clipboardLinks[0].searchHint || clipboardLinks[0].cleanUrl}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const joined = clipboardLinks.map((c) => c.rawInput).join('\n');
                  setDismissedClipboardRaw(joined);
                  setClipboardLinks([]);
                  void handleDownload({ overrideInput: joined });
                }}
                className="px-3.5 py-1.5 rounded-xl text-[13px] font-semibold text-white cursor-pointer whitespace-nowrap"
                style={{ backgroundColor: 'var(--synco-accent)' }}
              >
                Download{clipboardLinks.length > 1 ? ` (${clipboardLinks.length})` : ''}
              </button>
              <button
                type="button"
                aria-label="Dismiss clipboard suggestion"
                onClick={() => {
                  setDismissedClipboardRaw(clipboardLinks.map((c) => c.rawInput).join('\n'));
                  setClipboardLinks([]);
                }}
                className="p-1.5 rounded-lg text-[var(--synco-text-subtle)] hover:text-[var(--synco-text)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Unified Single & Multi-URL Capture Surface */}
        <div className="mt-7 rounded-2xl border border-[var(--synco-border)] bg-[var(--synco-surface)] focus-within:border-[var(--synco-accent)] transition-colors duration-150 text-left overflow-hidden">
          <textarea
            rows={isMultiLine ? Math.min(6, Math.max(3, rawInput.split('\n').length)) : 2}
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleDownload();
              }
            }}
            placeholder="Paste a link or multiple URLs..."
            className="w-full resize-none bg-transparent px-4 pt-4 pb-2 text-[15px] leading-relaxed text-[var(--synco-text)] placeholder:text-[var(--synco-text-subtle)] outline-none"
          />

          {/* Compact Integrated Control Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 border-t border-[var(--synco-border-subtle)] bg-[var(--synco-surface-elevated)]/40">
            {/* Mode Segmented Control */}
            <div className="flex items-center gap-1 p-0.5 rounded-xl bg-[var(--synco-surface-elevated)] border border-[var(--synco-border)]">
              {(
                [
                  [AppMediaMode.auto, 'Auto', Wand2],
                  [AppMediaMode.video, 'Video', Video],
                  [AppMediaMode.music, 'Music', Music],
                ] as [AppMediaMode, string, React.ElementType][]
              ).map(([mode, label, Icon]) => {
                const selected = appState.mediaMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => appState.setMediaMode(mode)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[10px] text-[12.5px] font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
                      selected
                        ? 'bg-[var(--synco-surface)] text-[var(--synco-text)] shadow-sm'
                        : 'text-[var(--synco-text-muted)] hover:text-[var(--synco-text)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Live Detection Readout */}
            {parsedPreview.length > 0 && (
              <p className="text-[12px] text-[var(--synco-text-muted)] font-mono tabular-nums truncate">
                {parsedPreview.length === 1
                  ? `${PLATFORM_DISPLAY_NAMES[parsedPreview[0].platform]} · ${parsedPreview[0].contentType}`
                  : `${parsedPreview.length} links · ${detectedPlatformsLabel}`}
              </p>
            )}

            {/* Right Actions */}
            <div className="flex items-center gap-1.5 ml-auto">
              {rawInput && (
                <button
                  type="button"
                  title="Clear input"
                  onClick={() => setRawInput('')}
                  className="p-2 rounded-xl text-[var(--synco-text-subtle)] hover:text-[var(--synco-text)] hover:bg-[var(--synco-surface-elevated)] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                title="Paste"
                onClick={() => void handlePaste()}
                className="p-2 rounded-xl text-[var(--synco-text-muted)] hover:text-[var(--synco-text)] hover:bg-[var(--synco-surface-elevated)] transition-colors cursor-pointer"
              >
                <ClipboardPaste className="w-4 h-4" />
              </button>
              {parsedPreview.length === 1 && (
                <button
                  type="button"
                  title="Quality & format options"
                  disabled={isFetchingMetadata}
                  onClick={() => void handleDownload({ openOptionsModal: true })}
                  className="p-2 rounded-xl text-[var(--synco-text-muted)] hover:text-[var(--synco-text)] hover:bg-[var(--synco-surface-elevated)] transition-colors cursor-pointer"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                disabled={isFetchingMetadata || parsedPreview.length === 0}
                onClick={() => void handleDownload()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-[13.5px] font-semibold text-white disabled:opacity-40 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
                style={{ backgroundColor: 'var(--synco-accent)' }}
              >
                {isFetchingMetadata ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                {parsedPreview.length > 1 ? `Download ${parsedPreview.length}` : 'Download'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Active Multi-URL Batches */}
      {activeBatches.length > 0 && (
        <section className="mt-10 max-w-4xl w-full mx-auto">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-[15px] font-semibold text-[var(--synco-text)]">
              Batches
            </h2>
            <span className="text-[12px] text-[var(--synco-text-muted)] font-mono tabular-nums">
              {appState.batches.length}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {activeBatches.map((batch) => {
              const pct = Math.round(batch.progress * 100);
              return (
                <div
                  key={batch.id}
                  className="rounded-2xl border border-[var(--synco-border)] bg-[var(--synco-surface)] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Layers className="w-4 h-4 text-[var(--synco-text-muted)] shrink-0" />
                      <span className="text-[13.5px] font-semibold truncate">{batch.label}</span>
                    </div>
                    <button
                      type="button"
                      title="Dismiss batch"
                      onClick={() => appState.removeBatch(batch.id)}
                      className="text-[var(--synco-text-subtle)] hover:text-[var(--synco-text)] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="h-1 w-full rounded-full bg-[var(--synco-surface-elevated)] overflow-hidden mt-3">
                    <div
                      className="h-full rounded-full transition-all duration-200"
                      style={{
                        width: `${Math.max(4, pct)}%`,
                        backgroundColor:
                          batch.status === 'completed' ? '#00BB7F' : 'var(--synco-accent)',
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between mt-2 text-[12px] text-[var(--synco-text-muted)] font-mono tabular-nums">
                    <span>
                      {batch.completedCount}/{batch.totalCount}
                      {batch.failedCount > 0 ? ` · ${batch.failedCount} failed` : ''}
                    </span>
                    <span className="inline-flex items-center gap-1 capitalize">
                      {batch.status === 'completed' && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#00BB7F]" />
                      )}
                      {batch.status === 'running' ? `${pct}%` : batch.status}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Download Queue (Only shown once tasks exist) */}
      {appState.queue.length > 0 && (
        <section className="mt-10 max-w-4xl w-full mx-auto">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--synco-border)]">
            <div className="flex items-center gap-3">
              <h2 className="font-display text-[16px] font-bold tracking-tight">Queue</h2>
              <span className="text-[12px] text-[var(--synco-text-muted)] font-mono tabular-nums">
                {appState.activeCount} active · {appState.completedCount} done
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 p-0.5 rounded-xl bg-[var(--synco-surface-elevated)] border border-[var(--synco-border)]">
                {(
                  [
                    ['all', `All (${appState.queue.length})`],
                    ['active', `Active (${appState.activeCount})`],
                    ['completed', `Done (${appState.completedCount})`],
                    ['failed', `Failed (${appState.failedCount})`],
                  ] as [QueueFilter, string][]
                ).map(([val, label]) => {
                  const selected = queueFilter === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setQueueFilter(val)}
                      className={`px-2.5 py-1 rounded-[10px] text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                        selected
                          ? 'bg-[var(--synco-surface)] text-[var(--synco-text)] shadow-sm'
                          : 'text-[var(--synco-text-muted)] hover:text-[var(--synco-text)]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {appState.completedCount > 0 && (
                <button
                  type="button"
                  onClick={appState.clearCompleted}
                  className="text-[12px] font-medium hover:underline cursor-pointer whitespace-nowrap ml-1"
                  style={{ color: 'var(--synco-accent)' }}
                >
                  Clear done
                </button>
              )}
            </div>
          </div>

          <div className="mt-4">
            {visibleTasks.length === 0 ? (
              <p className="py-10 text-center text-[13.5px] text-[var(--synco-text-muted)]">
                No downloads in this filter.
              </p>
            ) : (
              <div className="space-y-3">
                {visibleTasks.map((task) => (
                  <QueueItemCard
                    key={task.id}
                    task={task}
                    onPause={() => appState.pauseTask(task.id)}
                    onResume={() => appState.resumeTask(task.id)}
                    onRetry={() => appState.retryTask(task.id)}
                    onCancel={() => appState.cancelTask(task.id)}
                    onRemove={() => appState.removeTask(task.id)}
                    onShowErrorDetails={() => setErrorDetailsTask(task)}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Quiet Small Footer Note */}
      <footer className="mt-auto pt-12 text-center">
        <p className="text-[11.5px] text-[var(--synco-text-subtle)] leading-relaxed max-w-xl mx-auto">
          Supports single links, playlists, and multiple URLs · {SUPPORTED_SOURCES.join(' · ')}
        </p>
      </footer>

      {/* Modals */}
      {setupModalState && (
        <DownloadSetupModal
          videoInfo={setupModalState.videoInfo}
          playlistInfo={setupModalState.playlistInfo}
          initialAudioOnly={appState.mediaMode === AppMediaMode.music}
          defaultVideoQuality={appState.defaultVideoQuality}
          defaultAudioFormat={appState.defaultAudioFormat}
          defaultAudioBitrate={appState.defaultAudioBitrate}
          defaultEmbedMetadata={appState.embedMetadata}
          onClose={() => setSetupModalState(null)}
          onConfirm={(cfg) => void handleConfirmSetup(cfg)}
        />
      )}

      {errorDetailsTask && (
        <ErrorDetailsSheet
          task={errorDetailsTask}
          onClose={() => setErrorDetailsTask(null)}
          onRetry={() => appState.retryTask(errorDetailsTask.id)}
          onOpenSettings={onOpenSettings}
        />
      )}
    </main>
  );
};
