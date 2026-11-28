import React from 'react';
import { Bell, Pause, X } from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { MediaThumbnail } from './MediaThumbnail';

/**
 * Persistent Foreground Service Notification Banner
 * Displays live real-time download progress, active task thumbnail, batch tally,
 * and quick Pause/Cancel/OS Alert controls whenever background tasks are running.
 */
export const ForegroundNotificationBar: React.FC = () => {
  const {
    foreground,
    foregroundNotifications,
    pauseTask,
    cancelTask,
    requestNotificationPermission,
    showToast,
  } = useAppState();

  if (!foreground.isRunning || !foreground.primaryTask) {
    return null;
  }

  const task = foreground.primaryTask;
  const pct = Math.min(100, Math.max(0, Math.round(foreground.aggregateProgress * 100)));

  const handleEnableOsAlerts = async () => {
    const res = await requestNotificationPermission();
    if (res === 'granted') {
      showToast('Background OS notifications enabled');
    } else if (res === 'denied') {
      showToast('Browser notifications blocked in site permissions');
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-24px)] max-w-[600px] rounded-2xl border border-[var(--synco-border)] px-3.5 py-2.5 shadow-2xl"
      style={{
        background: 'var(--synco-glass)',
        backdropFilter: 'blur(20px) saturate(180%)',
        WebkitBackdropFilter: 'blur(20px) saturate(180%)',
      }}
    >
      <div className="flex items-center gap-3">
        <MediaThumbnail
          src={task.thumbnail}
          alt={task.title}
          isAudioOnly={task.isAudioOnly}
          contentType={task.contentType}
          className="w-11 h-11 rounded-xl border border-[var(--synco-border)] shrink-0"
          iconSize="w-4 h-4"
        />

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] font-semibold truncate text-[var(--synco-text)]">
              {task.title}
            </p>
            <span
              className="font-mono text-[12px] font-semibold tabular-nums shrink-0"
              style={{ color: 'var(--synco-accent)' }}
            >
              {pct}%
            </span>
          </div>

          <div className="h-1 w-full rounded-full bg-[var(--synco-surface-elevated)] overflow-hidden mt-1.5">
            <div
              className="h-full rounded-full transition-all duration-200"
              style={{
                width: `${Math.max(6, pct)}%`,
                backgroundColor: 'var(--synco-accent)',
              }}
            />
          </div>

          <div className="flex items-center justify-between gap-2 mt-1 text-[11.5px] text-[var(--synco-text-muted)]">
            <span className="truncate">
              {foreground.activeBatch
                ? `${foreground.activeBatch.completedCount}/${foreground.activeBatch.totalCount} batch · ${task.statusMessage}`
                : foreground.activeCount > 1
                  ? `${foreground.activeCount} active downloads · ${task.statusMessage}`
                  : task.statusMessage}
            </span>
            {(task.speed || task.eta) && (
              <span className="font-mono tabular-nums shrink-0">
                {[task.speed, task.eta ? `ETA ${task.eta}` : null].filter(Boolean).join(' · ')}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {foregroundNotifications && foreground.notificationPermission === 'default' && (
            <button
              type="button"
              onClick={() => void handleEnableOsAlerts()}
              title="Enable background OS notifications"
              className="p-2 rounded-xl text-[var(--synco-text-muted)] hover:text-[var(--synco-text)] hover:bg-[var(--synco-surface-elevated)] transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => pauseTask(task.id)}
            title="Pause active download"
            className="p-2 rounded-xl text-[var(--synco-text-muted)] hover:text-[var(--synco-text)] hover:bg-[var(--synco-surface-elevated)] transition-colors cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => cancelTask(task.id)}
            title="Cancel active download"
            className="p-2 rounded-xl text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
