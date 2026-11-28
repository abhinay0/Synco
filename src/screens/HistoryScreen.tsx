import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Layers,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { PLATFORM_DISPLAY_NAMES } from '../models/downloadModels';
import { MediaThumbnail } from '../components/MediaThumbnail';

interface HistoryScreenProps {
  onGoHome: () => void;
}

type HistoryFilter = 'all' | 'video' | 'music' | 'batches';

export const HistoryScreen: React.FC<HistoryScreenProps> = ({ onGoHome }) => {
  const appState = useAppState();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const counts = useMemo(() => {
    let video = 0;
    let music = 0;
    for (const item of appState.history) {
      if (item.isAudioOnly) music += 1;
      else video += 1;
    }
    return { all: appState.history.length, video, music };
  }, [appState.history]);

  const filteredItems = useMemo(() => {
    if (filter === 'batches') return [];
    const q = query.trim().toLowerCase();
    return appState.history.filter((item) => {
      if (filter === 'video' && item.isAudioOnly) return false;
      if (filter === 'music' && !item.isAudioOnly) return false;
      if (q) {
        return (
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.qualityLabel.toLowerCase().includes(q) ||
          item.resolvedUrl.toLowerCase().includes(q) ||
          PLATFORM_DISPLAY_NAMES[item.platform].toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [appState.history, filter, query]);

  const filteredBatches = useMemo(() => {
    if (!query.trim()) return appState.batches;
    const q = query.trim().toLowerCase();
    return appState.batches.filter(
      (b) =>
        b.label.toLowerCase().includes(q) ||
        b.platforms.some((p) => PLATFORM_DISPLAY_NAMES[p].toLowerCase().includes(q))
    );
  }, [appState.batches, query]);

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      appState.showToast('Link copied to clipboard');
    } catch {
      appState.showToast('Could not copy link');
    }
  };

  const filterChips: [HistoryFilter, string][] = [
    ['all', `All (${counts.all})`],
    ['video', `Video (${counts.video})`],
    ['music', `Music (${counts.music})`],
    ...(appState.batches.length > 0
      ? ([['batches', `Batches (${appState.batches.length})`]] as [HistoryFilter, string][])
      : []),
  ];

  return (
    <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-8 sm:pt-10 pb-28">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[var(--synco-border)]">
        <div>
          <h1 className="font-display text-[26px] font-bold tracking-[-0.03em]">
            History
          </h1>
          <p className="text-[12.5px] text-[var(--synco-text-muted)] mt-0.5 font-mono tabular-nums">
            {appState.history.length} items · {appState.batches.length} batches
          </p>
        </div>

        {appState.history.length > 0 && (
          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--synco-border)] text-[13px] font-medium text-[var(--synco-text-muted)] hover:text-red-500 hover:border-red-500/40 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            Clear history
          </button>
        )}
      </div>

      {/* Search Bar & Filter Chips (All, Video, Music) */}
      <div className="mt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--synco-text-subtle)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search downloads..."
            aria-label="Search download history"
            className="w-full rounded-xl border border-[var(--synco-border)] bg-[var(--synco-surface)] pl-10 pr-9 py-2.5 text-[13.5px] outline-none focus:border-[var(--synco-accent)] transition-colors"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--synco-text-subtle)] hover:text-[var(--synco-text)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Filter download history"
          className="flex items-center gap-1 p-0.5 rounded-xl bg-[var(--synco-surface-elevated)] border border-[var(--synco-border)] overflow-x-auto"
        >
          {filterChips.map(([val, label]) => {
            const selected = filter === val;
            return (
              <button
                key={val}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setFilter(val)}
                className={`px-3 py-1.5 rounded-[10px] text-[12.5px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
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
      </div>

      {/* Batches Grid View */}
      {filter === 'batches' ? (
        filteredBatches.length === 0 ? (
          <div className="py-20 text-center">
            <p className="text-[15px] font-medium text-[var(--synco-text)]">
              No batch downloads recorded yet
            </p>
            <p className="text-[13.5px] text-[var(--synco-text-muted)] mt-1">
              Paste multiple URLs into the Downloader input field to create a tracked Hive batch.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-6">
            {filteredBatches.map((batch) => {
              const pct = Math.round(batch.progress * 100);
              return (
                <div
                  key={batch.id}
                  className="rounded-2xl border border-[var(--synco-border)] bg-[var(--synco-surface)] p-4 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Layers className="w-4 h-4 text-[var(--synco-text-muted)] shrink-0" />
                        <h3 className="font-display text-[15px] font-semibold truncate">
                          {batch.label}
                        </h3>
                      </div>
                      <button
                        type="button"
                        title="Remove batch"
                        onClick={() => appState.removeBatch(batch.id)}
                        className="p-1 rounded-lg text-[var(--synco-text-subtle)] hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-[12.5px] text-[var(--synco-text-muted)] mt-1.5 truncate">
                      {batch.platforms.map((p) => PLATFORM_DISPLAY_NAMES[p]).join(' · ')}
                    </p>
                  </div>

                  <div className="mt-4">
                    <div className="h-1.5 w-full rounded-full bg-[var(--synco-surface-elevated)] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(4, pct)}%`,
                          backgroundColor:
                            batch.status === 'completed' ? '#00BB7F' : 'var(--synco-accent)',
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between mt-2 text-[12px] text-[var(--synco-text-muted)] font-mono tabular-nums">
                      <span>
                        {batch.completedCount}/{batch.totalCount} completed
                      </span>
                      <span className="inline-flex items-center gap-1 capitalize">
                        {batch.status === 'completed' && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#00BB7F]" />
                        )}
                        {batch.status}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : filteredItems.length === 0 ? (
        <div className="py-20 text-center">
          <p className="text-[15.5px] font-medium text-[var(--synco-text)]">
            {appState.history.length === 0
              ? 'No downloads in history yet'
              : 'No downloads match your search'}
          </p>
          <p className="text-[13.5px] text-[var(--synco-text-muted)] mt-1.5">
            {appState.incognitoMode
              ? 'Incognito mode is enabled in Settings — new downloads are not saved.'
              : 'Completed videos, tracks, and playlists appear here with their thumbnails.'}
          </p>
          {appState.history.length === 0 ? (
            <button
              type="button"
              onClick={onGoHome}
              className="mt-5 px-4 py-2 rounded-xl text-[13.5px] font-semibold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--synco-accent)' }}
            >
              Download first link
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setFilter('all');
              }}
              className="mt-5 px-4 py-2 rounded-xl border border-[var(--synco-border)] text-[13px] font-medium hover:bg-[var(--synco-surface-elevated)] transition-colors cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>
      ) : (
        /* Dedicated Card-Based Media Grid with Thumbnails from Hive DB */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-6">
          {filteredItems.map((item) => {
            const dateLabel = item.completedAt
              ? new Date(item.completedAt).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                })
              : '';
            return (
              <article
                key={item.id}
                className="group rounded-2xl border border-[var(--synco-border)] bg-[var(--synco-surface)] overflow-hidden flex flex-col transition-colors duration-150"
              >
                {/* 16:9 Thumbnail Preview with Measured Bottom Scrim */}
                <div className="relative aspect-video w-full overflow-hidden border-b border-[var(--synco-border-subtle)]">
                  <MediaThumbnail
                    src={item.thumbnail}
                    alt={item.title}
                    isAudioOnly={item.isAudioOnly}
                    contentType={item.contentType}
                    className="w-full h-full"
                    iconSize="w-8 h-8"
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/80 via-black/35 to-transparent flex items-end justify-between px-3 pb-2.5 text-[11.5px] font-mono text-white/95">
                    <span>{item.qualityLabel}</span>
                    {item.duration && <span className="tabular-nums">{item.duration}</span>}
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="font-display text-[14.5px] font-semibold leading-snug line-clamp-2 text-[var(--synco-text)]">
                      {item.title}
                    </h3>
                    <p className="text-[12px] text-[var(--synco-text-muted)] mt-1.5 truncate">
                      {[
                        item.subtitle || PLATFORM_DISPLAY_NAMES[item.platform],
                        dateLabel || null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>

                  {/* Single-Row Card Actions */}
                  <div className="flex items-center justify-between gap-2 mt-4 pt-3 border-t border-[var(--synco-border-subtle)]">
                    <button
                      type="button"
                      onClick={() => {
                        void appState.enqueueFromInput(item.rawInput, item.mode);
                        appState.showToast('Queued for download again');
                        onGoHome();
                      }}
                      className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold hover:underline cursor-pointer"
                      style={{ color: 'var(--synco-accent)' }}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Download again
                    </button>

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        title="Copy link"
                        onClick={() => void copyUrl(item.resolvedUrl || item.rawInput)}
                        className="p-1.5 rounded-lg text-[var(--synco-text-muted)] hover:text-[var(--synco-text)] hover:bg-[var(--synco-surface-elevated)] transition-colors cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {item.resolvedUrl && (
                        <a
                          href={item.resolvedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Open source"
                          className="p-1.5 rounded-lg text-[var(--synco-text-muted)] hover:text-[var(--synco-text)] hover:bg-[var(--synco-surface-elevated)] transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        title="Delete from Hive history"
                        onClick={() => appState.removeHistoryItem(item.id)}
                        className="p-1.5 rounded-lg text-[var(--synco-text-subtle)] hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Clear Confirmation Modal */}
      {confirmClearOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
          onClick={() => setConfirmClearOpen(false)}
        >
          <div
            className="w-full max-w-[400px] rounded-2xl border border-[var(--synco-border)] bg-[var(--synco-surface)] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-[17px] font-bold">Clear Hive History?</h3>
            <p className="text-[13.5px] text-[var(--synco-text-muted)] mt-2 leading-relaxed">
              This removes all saved cards and cached thumbnail references from the local Hive
              database. Downloaded files remain untouched.
            </p>
            <div className="flex justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="px-4 py-2 rounded-xl text-[13.5px] font-medium text-[var(--synco-text-muted)] hover:bg-[var(--synco-surface-elevated)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  appState.clearHistory();
                  setConfirmClearOpen(false);
                }}
                className="px-4 py-2 rounded-xl text-[13.5px] font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--synco-accent)' }}
              >
                Clear all
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
