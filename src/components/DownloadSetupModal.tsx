import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  Music,
  Search,
  Video,
  X,
} from 'lucide-react';
import {
  DownloadConfig,
  PlaylistInfo,
  VideoInfo,
} from '../models/downloadModels';
import { MediaThumbnail } from './MediaThumbnail';

interface DownloadSetupModalProps {
  videoInfo?: VideoInfo;
  playlistInfo?: PlaylistInfo;
  initialAudioOnly: boolean;
  defaultVideoQuality: string;
  defaultAudioFormat: string;
  defaultAudioBitrate: string;
  defaultEmbedMetadata: boolean;
  onClose: () => void;
  onConfirm: (config: DownloadConfig) => void;
}

export const DownloadSetupModal: React.FC<DownloadSetupModalProps> = ({
  videoInfo,
  playlistInfo,
  initialAudioOnly,
  defaultVideoQuality,
  defaultAudioFormat,
  defaultAudioBitrate,
  defaultEmbedMetadata,
  onClose,
  onConfirm,
}) => {
  const isCollection = Boolean(playlistInfo);
  const isChannel = Boolean(playlistInfo?.isChannel);

  const availableQualities = useMemo(() => {
    const base = videoInfo?.availableQualities?.length
      ? videoInfo.availableQualities
      : ['Best', '2160p', '1440p', '1080p', '720p', '480p', '360p'];
    return base.includes(defaultVideoQuality) ? base : [defaultVideoQuality, ...base];
  }, [videoInfo, defaultVideoQuality]);

  const [isAudioOnly, setIsAudioOnly] = useState(initialAudioOnly);
  const [selectedQuality, setSelectedQuality] = useState(defaultVideoQuality);
  const [audioFormat, setAudioFormat] = useState(defaultAudioFormat);
  const [audioBitrate, setAudioBitrate] = useState(defaultAudioBitrate);
  const [embedMetadata, setEmbedMetadata] = useState(defaultEmbedMetadata);
  const [downloadSubtitles, setDownloadSubtitles] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIndices, setSelectedIndices] = useState<number[]>(() =>
    playlistInfo ? playlistInfo.entries.map((_, i) => i + 1) : []
  );

  const title = playlistInfo?.title || videoInfo?.title || 'Media Download';
  const uploader = playlistInfo?.uploader || videoInfo?.uploader || '';
  const thumbnail = playlistInfo?.thumbnail || videoInfo?.thumbnail || '';

  const indexedEntries = useMemo(() => {
    if (!playlistInfo) return [];
    return playlistInfo.entries
      .map((entry, idx) => ({ entry, oneBasedIndex: idx + 1 }))
      .filter(({ entry }) =>
        searchQuery
          ? entry.title.toLowerCase().includes(searchQuery.toLowerCase())
          : true
      );
  }, [playlistInfo, searchQuery]);

  const isAllSelected =
    Boolean(playlistInfo) &&
    playlistInfo!.entries.length > 0 &&
    selectedIndices.length === playlistInfo!.entries.length;

  const toggleSelectAll = () => {
    if (!playlistInfo) return;
    if (isAllSelected) {
      setSelectedIndices([]);
    } else {
      setSelectedIndices(playlistInfo.entries.map((_, i) => i + 1));
    }
  };

  const toggleItem = (idx: number) => {
    setSelectedIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx].sort((a, b) => a - b)
    );
  };

  const canStart = !isCollection || selectedIndices.length > 0;

  const handleConfirm = () => {
    if (!canStart) return;
    onConfirm({
      isAudioOnly,
      qualityId: selectedQuality,
      audioFormat,
      audioBitrate,
      embedMetadata,
      downloadSubtitles: !isAudioOnly && downloadSubtitles,
      selectedIndices: isCollection ? selectedIndices : undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[520px] max-h-[90vh] overflow-y-auto rounded-2xl border border-[var(--synco-border)] bg-[var(--synco-surface)] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Media Preview */}
        <div className="flex items-start gap-3.5">
          <MediaThumbnail
            src={thumbnail}
            alt={title}
            isAudioOnly={isAudioOnly}
            className="w-24 h-14 rounded-xl border border-[var(--synco-border)] shrink-0"
            iconSize="w-5 h-5"
          />
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-[16px] font-bold leading-snug line-clamp-2">{title}</h3>
            <p className="text-[12.5px] text-[var(--synco-text-muted)] mt-0.5 truncate">
              {[
                uploader,
                videoInfo?.duration || null,
                isCollection
                  ? `${playlistInfo!.entries.length} ${isChannel ? 'videos' : 'items'}`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--synco-text-subtle)] hover:text-[var(--synco-text)] hover:bg-[var(--synco-surface-elevated)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Video vs Audio Toggle */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-[14px] bg-[var(--synco-surface-elevated)] border border-[var(--synco-border)] mt-4">
          <button
            type="button"
            onClick={() => setIsAudioOnly(false)}
            className={`flex items-center justify-center gap-2 py-2.5 rounded-[10px] text-[13.5px] font-semibold transition-all cursor-pointer ${
              !isAudioOnly ? 'text-white shadow-sm' : 'text-[var(--synco-text-muted)]'
            }`}
            style={!isAudioOnly ? { backgroundColor: 'var(--synco-accent)' } : undefined}
          >
            <Video className="w-4 h-4" />
            Video (MP4)
          </button>
          <button
            type="button"
            onClick={() => setIsAudioOnly(true)}
            className={`flex items-center justify-center gap-2 py-2.5 rounded-[10px] text-[13.5px] font-semibold transition-all cursor-pointer ${
              isAudioOnly ? 'text-white shadow-sm' : 'text-[var(--synco-text-muted)]'
            }`}
            style={isAudioOnly ? { backgroundColor: 'var(--synco-accent)' } : undefined}
          >
            <Music className="w-4 h-4" />
            Audio / Music
          </button>
        </div>

        {/* Quality / Audio Format Pickers */}
        <div className="mt-4">
          {!isAudioOnly ? (
            <label className="block">
              <span className="text-[12px] font-medium text-[var(--synco-text-muted)] block mb-1.5">
                Video Quality
              </span>
              <select
                value={selectedQuality}
                onChange={(e) => setSelectedQuality(e.target.value)}
                className="w-full rounded-[14px] border border-[var(--synco-border)] bg-[var(--synco-surface-elevated)] px-3.5 py-2.5 text-[14px] outline-none focus:border-[var(--synco-accent)]"
              >
                {availableQualities.map((q) => (
                  <option key={q} value={q}>
                    {q === '2160p' ? '4K (2160p)' : q}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-[12px] font-medium text-[var(--synco-text-muted)] block mb-1.5">
                  Format
                </span>
                <select
                  value={audioFormat}
                  onChange={(e) => setAudioFormat(e.target.value)}
                  className="w-full rounded-[14px] border border-[var(--synco-border)] bg-[var(--synco-surface-elevated)] px-3.5 py-2.5 text-[14px] outline-none focus:border-[var(--synco-accent)]"
                >
                  <option value="mp3">MP3</option>
                  <option value="m4a">M4A</option>
                  <option value="opus">OPUS</option>
                  <option value="wav">WAV</option>
                </select>
              </label>
              <label className="block">
                <span className="text-[12px] font-medium text-[var(--synco-text-muted)] block mb-1.5">
                  Bitrate
                </span>
                <select
                  value={audioBitrate}
                  onChange={(e) => setAudioBitrate(e.target.value)}
                  className="w-full rounded-[14px] border border-[var(--synco-border)] bg-[var(--synco-surface-elevated)] px-3.5 py-2.5 text-[14px] outline-none focus:border-[var(--synco-accent)]"
                >
                  <option value="320">320 kbps</option>
                  <option value="192">192 kbps</option>
                  <option value="128">128 kbps</option>
                </select>
              </label>
            </div>
          )}
        </div>

        {/* Option Chips */}
        <div className="flex flex-wrap gap-2 mt-3.5">
          <button
            type="button"
            onClick={() => setEmbedMetadata((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12.5px] font-medium border transition-colors cursor-pointer"
            style={
              embedMetadata
                ? {
                    borderColor: 'var(--synco-accent)',
                    backgroundColor: 'rgba(var(--synco-accent-rgb), 0.14)',
                    color: 'var(--synco-accent)',
                  }
                : {
                    borderColor: 'var(--synco-border)',
                    color: 'var(--synco-text-muted)',
                  }
            }
          >
            {embedMetadata && <Check className="w-3.5 h-3.5" />}
            Embed Metadata & Art
          </button>

          {!isAudioOnly && (
            <button
              type="button"
              onClick={() => setDownloadSubtitles((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12.5px] font-medium border transition-colors cursor-pointer"
              style={
                downloadSubtitles
                  ? {
                      borderColor: 'var(--synco-accent)',
                      backgroundColor: 'rgba(var(--synco-accent-rgb), 0.14)',
                      color: 'var(--synco-accent)',
                    }
                  : {
                      borderColor: 'var(--synco-border)',
                      color: 'var(--synco-text-muted)',
                    }
              }
            >
              {downloadSubtitles && <Check className="w-3.5 h-3.5" />}
              Embed Subtitles
            </button>
          )}
        </div>

        {/* Playlist / Channel Item Selector */}
        {isCollection && playlistInfo && (
          <div className="mt-4">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--synco-text-subtle)]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Filter items in ${isChannel ? 'channel' : 'playlist'}...`}
                className="w-full rounded-xl border border-[var(--synco-border)] bg-[var(--synco-surface-elevated)] pl-9 pr-8 py-2 text-[13px] outline-none focus:border-[var(--synco-accent)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--synco-text-subtle)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center justify-between mt-2.5 pb-2 border-b border-[var(--synco-border)]">
              <label className="inline-flex items-center gap-2 text-[13px] font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAllSelected}
                  onChange={toggleSelectAll}
                  className="rounded accent-[var(--synco-accent)]"
                />
                Select All
              </label>
              <span className="text-[12px] font-semibold" style={{ color: 'var(--synco-accent)' }}>
                {selectedIndices.length} of {playlistInfo.entries.length} selected
              </span>
            </div>

            <div className="max-h-[220px] overflow-y-auto divide-y divide-[var(--synco-border)]/50">
              {indexedEntries.map(({ entry, oneBasedIndex }) => (
                <label
                  key={`${entry.id}-${oneBasedIndex}`}
                  className="flex items-center gap-3 py-2 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedIndices.includes(oneBasedIndex)}
                    onChange={() => toggleItem(oneBasedIndex)}
                    className="rounded accent-[var(--synco-accent)]"
                  />
                  <div className="w-12 h-7 rounded-md overflow-hidden bg-[var(--synco-surface-elevated)] shrink-0 flex items-center justify-center text-[11px] text-[var(--synco-text-muted)]">
                    {entry.thumbnail ? (
                      <img
                        src={entry.thumbnail}
                        alt={entry.title}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      oneBasedIndex
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] truncate">{entry.title}</p>
                    {entry.duration && (
                      <p className="text-[11px] text-[var(--synco-text-subtle)]">{entry.duration}</p>
                    )}
                  </div>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-2.5 mt-5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-[13.5px] font-medium text-[var(--synco-text-muted)] hover:bg-[var(--synco-surface-elevated)] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canStart}
            onClick={handleConfirm}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-[13.5px] font-semibold text-white disabled:opacity-40 transition-opacity cursor-pointer"
            style={{ backgroundColor: 'var(--synco-accent)' }}
          >
            <Download className="w-4 h-4" />
            {isCollection ? `Download (${selectedIndices.length})` : 'Start Download'}
          </button>
        </div>
      </div>
    </div>
  );
};
