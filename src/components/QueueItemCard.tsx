import React from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ExternalLink,
  Info,
  Pause,
  Play,
  RefreshCw,
  StopCircle,
  X,
} from 'lucide-react';
import {
  DownloadTask,
  DownloadTaskStatus,
  PLATFORM_DISPLAY_NAMES,
  isTaskActive,
} from '../models/downloadModels';
import { MediaThumbnail } from './MediaThumbnail';

interface QueueItemCardProps {
  task: DownloadTask;
  onPause: () => void;
  onResume: () => void;
  onRetry: () => void;
  onCancel: () => void;
  onRemove: () => void;
  onShowErrorDetails: () => void;
}

export const QueueItemCard: React.FC<QueueItemCardProps> = ({
  task,
  onPause,
  onResume,
  onRetry,
  onCancel,
  onRemove,
  onShowErrorDetails,
}) => {
  const active = isTaskActive(task.status);
  const pct = Math.min(100, Math.max(0, Math.round(task.progress * 100)));

  return (
    <div className="rounded-2xl border border-[var(--synco-border)] bg-[var(--synco-surface)] p-4 transition-colors duration-150">
      <div className="flex items-start gap-3.5">
        {/* Thumbnail with subtle corner status indicator */}
        <div className="relative w-24 h-14 rounded-xl overflow-hidden border border-[var(--synco-border)] shrink-0">
          <MediaThumbnail
            src={task.thumbnail}
            alt={task.title}
            isAudioOnly={task.isAudioOnly}
            contentType={task.contentType}
            className="w-full h-full"
            iconSize="w-5 h-5"
          />
          {task.status === DownloadTaskStatus.completed && (
            <span className="absolute right-1.5 bottom-1.5 w-4 h-4 rounded-full bg-[#00BB7F] flex items-center justify-center shadow">
              <Check className="w-2.5 h-2.5 text-white stroke-[3]" />
            </span>
          )}
          {task.status === DownloadTaskStatus.failed && (
            <span className="absolute right-1.5 bottom-1.5 w-4 h-4 rounded-full bg-red-500 flex items-center justify-center shadow">
              <AlertCircle className="w-2.5 h-2.5 text-white" />
            </span>
          )}
        </div>

        {/* Title, Unboxed Metadata & Progress */}
        <div className="min-w-0 flex-1">
          <h4 className="font-display text-[14.5px] font-semibold truncate leading-snug text-[var(--synco-text)]">
            {task.title}
          </h4>

          <div className="flex items-center gap-1.5 mt-1 text-[12px] text-[var(--synco-text-muted)] truncate">
            <span className="truncate">{task.subtitle || PLATFORM_DISPLAY_NAMES[task.platform]}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[11.5px] text-[var(--synco-text)] shrink-0">
              {task.qualityLabel}
            </span>
            {task.totalItems > 1 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums shrink-0">
                  {task.currentItemIndex}/{task.totalItems} items
                </span>
              </>
            )}
          </div>

          <div className="mt-2.5">
            {(task.status === DownloadTaskStatus.queued ||
              task.status === DownloadTaskStatus.resolving) && (
              <div>
                <div className="h-1 w-full rounded-full bg-[var(--synco-surface-elevated)] overflow-hidden">
                  <div
                    className="h-full w-2/5 rounded-full animate-synco-indeterminate"
                    style={{ backgroundColor: 'var(--synco-accent)' }}
                  />
                </div>
                <p className="text-[12px] text-[var(--synco-text-muted)] mt-1.5 truncate">
                  {task.statusMessage}
                </p>
              </div>
            )}

            {task.status === DownloadTaskStatus.downloading && (
              <div>
                <div className="h-1.5 w-full rounded-full bg-[var(--synco-surface-elevated)] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{
                      width: `${Math.max(4, pct)}%`,
                      backgroundColor: 'var(--synco-accent)',
                    }}
                  />
                </div>
                <div className="flex items-center justify-between gap-3 mt-1.5 text-[12px]">
                  <span className="text-[var(--synco-text-muted)] truncate">
                    {task.currentItemTitle || task.statusMessage}
                  </span>
                  <span
                    className="font-mono tabular-nums font-medium shrink-0"
                    style={{ color: 'var(--synco-accent)' }}
                  >
                    {[
                      `${pct}%`,
                      task.speed || null,
                      task.eta ? `ETA ${task.eta}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
              </div>
            )}

            {task.status === DownloadTaskStatus.paused && (
              <p className="text-[12px] text-amber-500 truncate">
                Paused · {pct}% complete · Resume anytime
              </p>
            )}

            {task.status === DownloadTaskStatus.completed && (
              <div className="flex items-center gap-1.5 text-[12px] text-[#00BB7F]">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {task.statusMessage || task.outputPath || 'Completed'}
                </span>
              </div>
            )}

            {task.status === DownloadTaskStatus.cancelled && (
              <p className="text-[12px] text-[var(--synco-text-subtle)] truncate">
                Cancelled · Tap retry to start again
              </p>
            )}

            {task.status === DownloadTaskStatus.failed && (
              <div>
                <p className="text-[12px] text-red-500 dark:text-red-400 line-clamp-2 leading-snug">
                  {task.errorSummary || 'Download failed.'}
                </p>
                <button
                  type="button"
                  onClick={onShowErrorDetails}
                  className="inline-flex items-center gap-1 mt-1 text-[12px] font-medium hover:underline cursor-pointer"
                  style={{ color: 'var(--synco-accent)' }}
                >
                  <Info className="w-3.5 h-3.5" />
                  {task.isEngineFixable ? 'View details & fix guide' : 'View details'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Trailing Controls */}
        <div className="flex items-center gap-0.5 shrink-0">
          {active && (
            <>
              <button
                type="button"
                onClick={onPause}
                title="Pause download"
                className="p-2 rounded-xl text-[var(--synco-text-muted)] hover:text-[var(--synco-text)] hover:bg-[var(--synco-surface-elevated)] transition-colors cursor-pointer"
              >
                <Pause className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onCancel}
                title="Cancel download"
                className="p-2 rounded-xl text-red-500 dark:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
              >
                <StopCircle className="w-4 h-4" />
              </button>
            </>
          )}

          {task.status === DownloadTaskStatus.paused && (
            <>
              <button
                type="button"
                onClick={onResume}
                title="Resume download"
                className="p-2 rounded-xl hover:bg-[var(--synco-surface-elevated)] transition-colors cursor-pointer"
                style={{ color: 'var(--synco-accent)' }}
              >
                <Play className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onRemove}
                title="Remove"
                className="p-2 rounded-xl text-[var(--synco-text-subtle)] hover:text-[var(--synco-text)] hover:bg-[var(--synco-surface-elevated)] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </>
          )}

          {task.status === DownloadTaskStatus.completed && (
            <>
              {task.resolvedUrl && (
                <a
                  href={task.resolvedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Open source link"
                  className="p-2 rounded-xl text-[var(--synco-text-muted)] hover:text-[var(--synco-text)] hover:bg-[var(--synco-surface-elevated)] transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
              <button
                type="button"
                onClick={onRemove}
                title="Remove from queue"
                className="p-2 rounded-xl text-[var(--synco-text-subtle)] hover:text-[var(--synco-text)] hover:bg-[var(--synco-surface-elevated)] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </>
          )}

          {(task.status === DownloadTaskStatus.failed ||
            task.status === DownloadTaskStatus.cancelled) && (
            <>
              <button
                type="button"
                onClick={onRetry}
                title="Retry download"
                className="p-2 rounded-xl hover:bg-[var(--synco-surface-elevated)] transition-colors cursor-pointer"
                style={{ color: 'var(--synco-accent)' }}
              >
                <RefreshCw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onRemove}
                title="Remove"
                className="p-2 rounded-xl text-[var(--synco-text-subtle)] hover:text-[var(--synco-text)] hover:bg-[var(--synco-surface-elevated)] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
