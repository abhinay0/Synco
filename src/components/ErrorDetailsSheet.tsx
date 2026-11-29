import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  RefreshCw,
  Sliders,
  X,
} from 'lucide-react';
import { DownloadTask } from '../models/downloadModels';

interface ErrorDetailsSheetProps {
  task: DownloadTask;
  onClose: () => void;
  onRetry: () => void;
  onOpenSettings: () => void;
}

export const ErrorDetailsSheet: React.FC<ErrorDetailsSheetProps> = ({
  task,
  onClose,
  onRetry,
  onOpenSettings,
}) => {
  const [copied, setCopied] = useState(false);
  const logText = task.errorDetails || task.errorSummary || 'No technical logs available.';

  const copyLogs = async () => {
    try {
      await navigator.clipboard.writeText(logText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[540px] rounded-[22px] border border-[var(--synco-border)] bg-[var(--synco-surface)] p-5 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-full bg-red-500/15 text-red-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-[16px] font-bold">Download Error Details</h3>
              <p className="text-[12px] text-[var(--synco-text-muted)] truncate">
                {task.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--synco-text-subtle)] hover:text-[var(--synco-text)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 rounded-2xl bg-red-500/10 border border-red-500/20 p-3.5">
          <p className="text-[13.5px] font-semibold text-red-400">
            {task.errorSummary || 'Download failed.'}
          </p>
          {task.errorFixHint && (
            <p className="text-[12.5px] text-[var(--synco-text-muted)] mt-1.5 leading-relaxed">
              {task.errorFixHint}
            </p>
          )}
        </div>

        <div className="mt-4">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[12px] font-semibold text-[var(--synco-text-muted)]">
              Technical Log
            </span>
            <button
              type="button"
              onClick={copyLogs}
              className="inline-flex items-center gap-1 text-[12px] font-medium hover:underline cursor-pointer"
              style={{ color: 'var(--synco-accent)' }}
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Log'}
            </button>
          </div>
          <pre className="max-h-44 overflow-auto rounded-xl border border-[var(--synco-border)] bg-[var(--synco-surface-elevated)] p-3 font-mono text-[11.5px] leading-relaxed text-[var(--synco-text-muted)] whitespace-pre-wrap break-words">
            {logText}
          </pre>
        </div>

        <div className="flex items-center justify-end gap-2.5 mt-5">
          {task.isEngineFixable && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--synco-border)] text-[13px] font-semibold hover:bg-[var(--synco-surface-elevated)] transition-colors cursor-pointer"
            >
              <Sliders className="w-4 h-4" />
              Engine Settings
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onClose();
              onRetry();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[13px] font-semibold text-white cursor-pointer"
            style={{ backgroundColor: 'var(--synco-accent)' }}
          >
            <RefreshCw className="w-4 h-4" />
            Retry Download
          </button>
        </div>
      </div>
    </div>
  );
};
