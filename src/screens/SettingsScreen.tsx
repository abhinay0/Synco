import React, { useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  Database,
  Disc3,
  Download,
  EyeOff,
  FolderPlus,
  HardDrive,
  Laptop,
  Loader2,
  Moon,
  Music,
  RefreshCw,
  Server,
  Sun,
  Video,
  XCircle,
  Zap,
} from 'lucide-react';
import { useAppState } from '../context/AppStateContext';
import { SYNCO_ACCENT_PRESETS, ThemeModeSetting } from '../models/downloadModels';

export const SettingsScreen: React.FC = () => {
  const appState = useAppState();
  const [backendDraft, setBackendDraft] = useState(
    appState.backendUrl === 'builtin' ? '' : appState.backendUrl
  );
  const [editingBackend, setEditingBackend] = useState(false);

  const diag = appState.diagnostics;
  const hiveStats = appState.hiveStats;
  const notifPerm = appState.foreground.notificationPermission;

  const saveBackend = () => {
    appState.setBackendUrl(backendDraft.trim() || 'builtin');
    setEditingBackend(false);
    appState.showToast(backendDraft.trim() ? 'Backend URL saved' : 'Using built-in API');
  };

  const handleRequestAlerts = async () => {
    const res = await appState.requestNotificationPermission();
    if (res === 'granted') {
      appState.showToast('Background notifications enabled');
    } else if (res === 'denied') {
      appState.showToast('Notifications blocked in browser settings');
    }
  };

  return (
    <main className="flex-1 w-full max-w-2xl mx-auto px-4 sm:px-6 pt-8 sm:pt-10 pb-28 space-y-7">
      <h1 className="font-display text-[26px] font-bold tracking-[-0.03em]">Settings</h1>

      {/* Background & Hive */}
      <section>
        <h2 className="font-display text-[13.5px] font-semibold text-[var(--synco-text-muted)] mb-2.5">
          Manager & Hive
        </h2>
        <div className="rounded-2xl border border-[var(--synco-border)] bg-[var(--synco-surface)] divide-y divide-[var(--synco-border)]">
          <div className="px-4 py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <Database className="w-4 h-4 text-[var(--synco-text-muted)] shrink-0" />
              <div className="min-w-0">
                <p className="text-[14px] font-medium">Hive Store</p>
                <p className="text-[12px] text-[var(--synco-text-muted)] font-mono tabular-nums truncate">
                  {hiveStats
                    ? `${hiveStats.historyCount} items · ${hiveStats.thumbnailCount} thumbnails · ${hiveStats.batchCount} batches`
                    : 'Loading...'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void appState.exportHiveSnapshot()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--synco-border)] text-[12.5px] font-medium hover:bg-[var(--synco-surface-elevated)] transition-colors cursor-pointer shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export
            </button>
          </div>

          <CompactToggleRow
            icon={<Zap className="w-4 h-4 text-[var(--synco-text-muted)]" />}
            title="Instant Download"
            checked={appState.instantDownload}
            onChange={appState.toggleInstantDownload}
          />

          <div className="px-4 py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <Bell className="w-4 h-4 text-[var(--synco-text-muted)] shrink-0" />
              <span className="text-[14px] font-medium truncate">Background Alerts</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {notifPerm === 'default' && (
                <button
                  type="button"
                  onClick={() => void handleRequestAlerts()}
                  className="px-2.5 py-1 rounded-lg text-[12px] font-semibold text-white cursor-pointer"
                  style={{ backgroundColor: 'var(--synco-accent)' }}
                >
                  Allow
                </button>
              )}
              <ToggleSwitch
                checked={appState.foregroundNotifications}
                onChange={appState.toggleForegroundNotifications}
              />
            </div>
          </div>

          <div className="px-4 py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Cpu className="w-4 h-4 text-[var(--synco-text-muted)]" />
              <span className="text-[14px] font-medium">Concurrent Workers</span>
            </div>
            <select
              value={appState.maxConcurrentDownloads}
              onChange={(e) => appState.setMaxConcurrentDownloads(Number(e.target.value))}
              className="rounded-xl border border-[var(--synco-border)] bg-[var(--synco-surface-elevated)] px-3 py-1.5 text-[13px] font-mono outline-none"
            >
              <option value={1}>1</option>
              <option value={2}>2</option>
              <option value={3}>3</option>
              <option value={4}>4</option>
            </select>
          </div>
        </div>
      </section>

      {/* Defaults */}
      <section>
        <h2 className="font-display text-[13.5px] font-semibold text-[var(--synco-text-muted)] mb-2.5">
          Downloads
        </h2>
        <div className="rounded-2xl border border-[var(--synco-border)] bg-[var(--synco-surface)] divide-y divide-[var(--synco-border)]">
          <div className="px-4 py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Video className="w-4 h-4 text-[var(--synco-text-muted)]" />
              <span className="text-[14px] font-medium">Video Quality</span>
            </div>
            <select
              value={appState.defaultVideoQuality}
              onChange={(e) => appState.setDefaultVideoQuality(e.target.value)}
              className="rounded-xl border border-[var(--synco-border)] bg-[var(--synco-surface-elevated)] px-3 py-1.5 text-[13px] outline-none"
            >
              <option value="Best">Best</option>
              <option value="2160p">4K</option>
              <option value="1440p">1440p</option>
              <option value="1080p">1080p</option>
              <option value="720p">720p</option>
              <option value="480p">480p</option>
            </select>
          </div>

          <div className="px-4 py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Music className="w-4 h-4 text-[var(--synco-text-muted)]" />
              <span className="text-[14px] font-medium">Audio Format</span>
            </div>
            <select
              value={appState.defaultAudioFormat}
              onChange={(e) => appState.setDefaultAudioFormat(e.target.value)}
              className="rounded-xl border border-[var(--synco-border)] bg-[var(--synco-surface-elevated)] px-3 py-1.5 text-[13px] outline-none"
            >
              <option value="mp3">MP3</option>
              <option value="m4a">M4A</option>
              <option value="opus">OPUS</option>
              <option value="wav">WAV</option>
            </select>
          </div>

          <div className="px-4 py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <HardDrive className="w-4 h-4 text-[var(--synco-text-muted)]" />
              <span className="text-[14px] font-medium">Audio Bitrate</span>
            </div>
            <select
              value={appState.defaultAudioBitrate}
              onChange={(e) => appState.setDefaultAudioBitrate(e.target.value)}
              className="rounded-xl border border-[var(--synco-border)] bg-[var(--synco-surface-elevated)] px-3 py-1.5 text-[13px] font-mono outline-none"
            >
              <option value="320">320k</option>
              <option value="192">192k</option>
              <option value="128">128k</option>
            </select>
          </div>

          <CompactToggleRow
            icon={<ClipboardCheck className="w-4 h-4 text-[var(--synco-text-muted)]" />}
            title="Clipboard Detection"
            checked={appState.autoDetectClipboard}
            onChange={appState.toggleAutoDetectClipboard}
          />

          <CompactToggleRow
            icon={<FolderPlus className="w-4 h-4 text-[var(--synco-text-muted)]" />}
            title="Playlist Subfolders"
            checked={appState.autoCreateSubfolders}
            onChange={appState.toggleAutoCreateSubfolders}
          />

          <CompactToggleRow
            icon={<Disc3 className="w-4 h-4 text-[var(--synco-text-muted)]" />}
            title="Embed Metadata & Art"
            checked={appState.embedMetadata}
            onChange={appState.toggleEmbedMetadata}
          />

          <CompactToggleRow
            icon={<EyeOff className="w-4 h-4 text-[var(--synco-text-muted)]" />}
            title="Incognito Mode"
            checked={appState.incognitoMode}
            onChange={appState.toggleIncognito}
          />
        </div>
      </section>

      {/* Engine */}
      <section>
        <div className="flex items-center justify-between mb-2.5">
          <h2 className="font-display text-[13.5px] font-semibold text-[var(--synco-text-muted)]">
            Engine
          </h2>
          <button
            type="button"
            disabled={appState.isCheckingDiagnostics}
            onClick={() => void appState.refreshDiagnostics()}
            title="Refresh"
            className="p-1.5 rounded-lg text-[var(--synco-text-muted)] hover:text-[var(--synco-text)] cursor-pointer"
          >
            {appState.isCheckingDiagnostics ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        <div className="rounded-2xl border border-[var(--synco-border)] bg-[var(--synco-surface)] divide-y divide-[var(--synco-border)]">
          {diag && (
            <div className="px-4 py-3.5 space-y-2 text-[13px]">
              <DiagRow
                label="yt-dlp"
                value={diag.ytDlpAvailable ? diag.ytDlpVersion || 'Ready' : 'Offline'}
                ok={diag.ytDlpAvailable}
              />
              <DiagRow
                label="FFmpeg"
                value={diag.ffmpegAvailable ? 'Ready' : 'Missing'}
                ok={diag.ffmpegAvailable}
              />
              <DiagRow
                label="Runtime"
                value={`${diag.jsRuntimeName} ${diag.jsRuntimePath}`}
                ok={Boolean(diag.jsRuntimeName)}
              />
              <DiagRow
                label="Engine"
                value={
                  diag.backendReachable
                    ? appState.hasNativeEngine && appState.backendUrl === 'builtin'
                      ? 'On-Device'
                      : 'Connected'
                    : 'Offline'
                }
                ok={diag.backendReachable}
              />
              {appState.hasNativeEngine && (
                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => void appState.updateNativeEngine()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--synco-border)] text-[12px] font-medium hover:bg-[var(--synco-surface-elevated)] transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Update yt-dlp
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="px-4 py-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Server className="w-4 h-4 text-[var(--synco-text-muted)] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[14px] font-medium">Backend URL</p>
                  <p className="text-[12px] text-[var(--synco-text-muted)] font-mono truncate">
                    {appState.backendUrl === 'builtin' ? 'Built-in API' : appState.backendUrl}
                  </p>
                </div>
              </div>
              {!editingBackend && (
                <button
                  type="button"
                  onClick={() => setEditingBackend(true)}
                  className="text-[12.5px] font-semibold hover:underline cursor-pointer shrink-0"
                  style={{ color: 'var(--synco-accent)' }}
                >
                  Edit
                </button>
              )}
            </div>

            {editingBackend && (
              <div className="mt-3 pt-3 border-t border-[var(--synco-border)] flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={backendDraft}
                  onChange={(e) => setBackendDraft(e.target.value)}
                  placeholder="https://backend.example.com"
                  className="flex-1 rounded-xl border border-[var(--synco-border)] bg-[var(--synco-surface-elevated)] px-3 py-2 text-[13px] outline-none focus:border-[var(--synco-accent)]"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingBackend(false)}
                    className="px-3 py-2 rounded-xl text-[13px] text-[var(--synco-text-muted)] hover:bg-[var(--synco-surface-elevated)] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={saveBackend}
                    className="px-3.5 py-2 rounded-xl text-[13px] font-semibold text-white cursor-pointer"
                    style={{ backgroundColor: 'var(--synco-accent)' }}
                  >
                    Save
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Appearance */}
      <section>
        <h2 className="font-display text-[13.5px] font-semibold text-[var(--synco-text-muted)] mb-2.5">
          Appearance
        </h2>
        <div className="rounded-2xl border border-[var(--synco-border)] bg-[var(--synco-surface)] p-4 space-y-4">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--synco-surface-elevated)] border border-[var(--synco-border)]">
            {(
              [
                ['dark', 'Dark', Moon],
                ['light', 'Light', Sun],
                ['system', 'System', Laptop],
              ] as [ThemeModeSetting, string, React.ElementType][]
            ).map(([mode, label, Icon]) => {
              const selected = appState.themeMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => appState.setThemeMode(mode)}
                  className={`flex items-center justify-center gap-1.5 py-2 rounded-[10px] text-[13px] font-medium transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[var(--synco-surface)] text-[var(--synco-text)] shadow-sm'
                      : 'text-[var(--synco-text-muted)] hover:text-[var(--synco-text)]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[13.5px] font-medium">Accent</span>
            <div className="flex flex-wrap gap-2.5">
              {SYNCO_ACCENT_PRESETS.map((preset) => {
                const selected =
                  appState.accentColor.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    title={preset.name}
                    onClick={() => appState.setAccentColor(preset.hex)}
                    className="w-7 h-7 rounded-full flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
                    style={{
                      backgroundColor: preset.hex,
                      boxShadow: selected
                        ? `0 0 0 2px var(--synco-surface), 0 0 0 4px ${preset.hex}`
                        : undefined,
                    }}
                  >
                    {selected && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
};

const DiagRow: React.FC<{ label: string; value: string; ok: boolean }> = ({
  label,
  value,
  ok,
}) => (
  <div className="flex items-center justify-between gap-3">
    <span className="text-[var(--synco-text-muted)] shrink-0">{label}</span>
    <span className="inline-flex items-center gap-1.5 font-mono text-[12px] min-w-0">
      <span className="truncate">{value}</span>
      {ok ? (
        <CheckCircle2 className="w-3.5 h-3.5 text-[#00BB7F] shrink-0" />
      ) : (
        <XCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
      )}
    </span>
  </div>
);

const ToggleSwitch: React.FC<{ checked: boolean; onChange: (next: boolean) => void }> = ({
  checked,
  onChange,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="w-10 h-6 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer"
    style={{
      backgroundColor: checked ? 'var(--synco-accent)' : 'var(--synco-border)',
    }}
  >
    <span
      className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
        checked ? 'translate-x-4' : 'translate-x-0'
      }`}
    />
  </button>
);

const CompactToggleRow: React.FC<{
  icon: React.ReactNode;
  title: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}> = ({ icon, title, checked, onChange }) => (
  <div className="px-4 py-3.5 flex items-center justify-between gap-4">
    <div className="flex items-center gap-3 min-w-0">
      <span className="shrink-0">{icon}</span>
      <span className="text-[14px] font-medium truncate">{title}</span>
    </div>
    <ToggleSwitch checked={checked} onChange={onChange} />
  </div>
);
