package com.example.synco;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Log;
import android.webkit.MimeTypeMap;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.yausername.youtubedl_android.YoutubeDL;
import com.yausername.youtubedl_android.YoutubeDLRequest;
import com.yausername.youtubedl_android.YoutubeDLResponse;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import kotlin.Unit;
import kotlin.jvm.functions.Function3;

@CapacitorPlugin(name = "SyncoDownloader")
public class SyncoDownloaderPlugin extends Plugin {
    private static final String TAG = "SyncoDownloaderPlugin";
    private static final Pattern SPEED_PATTERN = Pattern.compile("at\\s+([0-9.]+\\s*[KMGTP]?i?B/s)");

    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final AtomicInteger activeDownloads = new AtomicInteger(0);

    private File resolveWorkDir(String subfolder) {
        File base = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (base == null) {
            base = getContext().getFilesDir();
        }
        File syncoDir = new File(base, "Synco");
        if (subfolder != null && !subfolder.trim().isEmpty()) {
            syncoDir = new File(syncoDir, subfolder.trim());
        }
        if (!syncoDir.exists()) {
            syncoDir.mkdirs();
        }
        return syncoDir;
    }

    private String exportToPublicDownloads(Context ctx, File sourceFile, String subfolder) {
        if (sourceFile == null || !sourceFile.exists()) {
            return "";
        }
        String fileName = sourceFile.getName();
        String relSub = (subfolder != null && !subfolder.trim().isEmpty())
                ? "Synco/" + subfolder.trim()
                : "Synco";

        String ext = "";
        int dot = fileName.lastIndexOf('.');
        if (dot >= 0 && dot < fileName.length() - 1) {
            ext = fileName.substring(dot + 1).toLowerCase();
        }
        String mimeType = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
        if (mimeType == null || mimeType.isEmpty()) {
            mimeType = "application/octet-stream";
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                ContentResolver resolver = ctx.getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
                values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
                values.put(
                        MediaStore.Downloads.RELATIVE_PATH,
                        Environment.DIRECTORY_DOWNLOADS + "/" + relSub
                );
                values.put(MediaStore.Downloads.IS_PENDING, 1);

                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri != null) {
                    try (InputStream in = new FileInputStream(sourceFile);
                         OutputStream out = resolver.openOutputStream(uri)) {
                        if (out != null) {
                            byte[] buf = new byte[65536];
                            int read;
                            while ((read = in.read(buf)) != -1) {
                                out.write(buf, 0, read);
                            }
                            out.flush();
                        }
                    }
                    values.clear();
                    values.put(MediaStore.Downloads.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                    // Clean up temporary app-private copy after successful MediaStore export
                    sourceFile.delete();
                    return "Downloads/" + relSub + "/" + fileName;
                }
            } catch (Throwable e) {
                Log.w(TAG, "MediaStore export fallback to app directory: " + e.getMessage());
            }
        } else {
            try {
                File pubDir = new File(
                        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                        relSub
                );
                if (pubDir.exists() || pubDir.mkdirs()) {
                    File dest = new File(pubDir, fileName);
                    try (InputStream in = new FileInputStream(sourceFile);
                         OutputStream out = new java.io.FileOutputStream(dest)) {
                        byte[] buf = new byte[65536];
                        int read;
                        while ((read = in.read(buf)) != -1) {
                            out.write(buf, 0, read);
                        }
                    }
                    sourceFile.delete();
                    MediaScannerConnection.scanFile(ctx, new String[]{dest.getAbsolutePath()}, null, null);
                    return dest.getAbsolutePath();
                }
            } catch (Throwable e) {
                Log.w(TAG, "Legacy public copy fallback: " + e.getMessage());
            }
        }

        try {
            MediaScannerConnection.scanFile(ctx, new String[]{sourceFile.getAbsolutePath()}, null, null);
        } catch (Throwable ignored) {
        }
        return sourceFile.getAbsolutePath();
    }

    private String formatDuration(double seconds) {
        if (seconds <= 0) return "";
        long total = (long) seconds;
        long h = total / 3600;
        long m = (total % 3600) / 60;
        long s = total % 60;
        if (h > 0) {
            return String.format("%d:%02d:%02d", h, m, s);
        }
        return String.format("%d:%02d", m, s);
    }

    @PluginMethod
    public void getDiagnostics(PluginCall call) {
        executor.execute(() -> {
            Context ctx = getContext();
            boolean ready = SyncoApp.initializeEngine(ctx);
            String version = "Unavailable";
            if (ready) {
                try {
                    String v = YoutubeDL.getInstance().version(ctx);
                    version = (v != null && !v.isEmpty()) ? v : "Embedded yt-dlp";
                } catch (Throwable ignored) {
                    version = "Embedded yt-dlp";
                }
            }

            JSObject ret = new JSObject();
            ret.put("ytDlpAvailable", ready);
            ret.put("ytDlpVersion", version);
            ret.put("ffmpegAvailable", SyncoApp.isFfmpegInitialized);
            ret.put("downloadDir", "Downloads/Synco");
            ret.put("platformLabel", "Android On-Device");
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void updateYtDlp(PluginCall call) {
        executor.execute(() -> {
            Context ctx = getContext();
            if (!SyncoApp.initializeEngine(ctx)) {
                call.reject("Engine failed to initialize: " + SyncoApp.engineInitError);
                return;
            }
            try {
                YoutubeDL.UpdateStatus status = YoutubeDL.getInstance().updateYoutubeDL(
                        ctx,
                        YoutubeDL.UpdateChannel.STABLE.INSTANCE
                );
                String version = YoutubeDL.getInstance().version(ctx);
                JSObject ret = new JSObject();
                ret.put("status", status != null ? status.name() : "DONE");
                ret.put("version", version != null ? version : "");
                call.resolve(ret);
            } catch (Throwable e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Failed to update yt-dlp");
            }
        });
    }

    @PluginMethod
    public void getInfo(PluginCall call) {
        final String url = call.getString("url", "");
        final boolean isPlaylist = call.getBoolean("isPlaylist", false);
        if (url == null || url.trim().isEmpty()) {
            call.reject("Missing URL");
            return;
        }

        executor.execute(() -> {
            Context ctx = getContext();
            if (!SyncoApp.initializeEngine(ctx)) {
                call.reject(SyncoApp.engineInitError != null ? SyncoApp.engineInitError : "Engine unavailable");
                return;
            }

            try {
                YoutubeDLRequest request = new YoutubeDLRequest(url.trim());
                request.addOption("--dump-single-json");
                request.addOption("--no-warnings");
                request.addOption("--socket-timeout", "12");
                if (isPlaylist) {
                    request.addOption("--flat-playlist");
                    request.addOption("--playlist-end", "50");
                } else {
                    request.addOption("--no-playlist");
                }

                YoutubeDLResponse response = YoutubeDL.getInstance().execute(request, null, null);
                String out = response.getOut();
                if (out == null || out.trim().isEmpty()) {
                    call.reject("No metadata returned");
                    return;
                }

                JSONObject json = new JSONObject(out.trim());
                JSObject ret = new JSObject();
                ret.put("title", json.optString("title", ""));
                ret.put("uploader", json.optString("uploader", json.optString("channel", "")));
                ret.put("thumbnail", json.optString("thumbnail", ""));
                ret.put("duration", formatDuration(json.optDouble("duration", 0)));
                ret.put("url", json.optString("webpage_url", url));

                JSONArray entries = json.optJSONArray("entries");
                if (entries != null && entries.length() > 0) {
                    ret.put("isPlaylist", true);
                    JSArray mappedEntries = new JSArray();
                    for (int i = 0; i < entries.length(); i++) {
                        JSONObject item = entries.optJSONObject(i);
                        if (item == null) continue;
                        JSObject entry = new JSObject();
                        entry.put("id", item.optString("id", "item-" + (i + 1)));
                        entry.put("index", i + 1);
                        entry.put("title", item.optString("title", "Item " + (i + 1)));
                        entry.put("uploader", item.optString("uploader", ret.getString("uploader")));
                        entry.put("duration", formatDuration(item.optDouble("duration", 0)));
                        String thumb = item.optString("thumbnail", "");
                        if (thumb.isEmpty()) {
                            JSONArray thumbs = item.optJSONArray("thumbnails");
                            if (thumbs != null && thumbs.length() > 0) {
                                JSONObject lastThumb = thumbs.optJSONObject(thumbs.length() - 1);
                                if (lastThumb != null) thumb = lastThumb.optString("url", "");
                            }
                        }
                        entry.put("thumbnail", thumb);
                        String entryUrl = item.optString("url", item.optString("webpage_url", ""));
                        if (!entryUrl.startsWith("http") && !entryUrl.isEmpty()) {
                            entryUrl = "https://www.youtube.com/watch?v=" + entryUrl;
                        }
                        entry.put("url", entryUrl);
                        mappedEntries.put(entry);
                    }
                    ret.put("entries", mappedEntries);
                } else {
                    ret.put("isPlaylist", false);
                }

                call.resolve(ret);
            } catch (Throwable e) {
                Log.w(TAG, "getInfo failed: " + e.getMessage());
                call.reject(e.getMessage() != null ? e.getMessage() : "Metadata fetch failed");
            }
        });
    }

    @PluginMethod
    public void download(PluginCall call) {
        final String taskId = call.getString("taskId", String.valueOf(System.currentTimeMillis()));
        final String url = call.getString("url", "");
        final String displayTitle = call.getString("title", "Media");
        final boolean isAudioOnly = call.getBoolean("isAudioOnly", false);
        final String quality = call.getString("quality", "1080");
        final String audioFormat = call.getString("audioFormat", "mp3");
        final String audioBitrate = call.getString("audioBitrate", "320");
        final boolean embedMetadata = call.getBoolean("embedMetadata", true);
        final boolean downloadSubtitles = call.getBoolean("downloadSubtitles", false);
        final String subfolder = call.getString("subfolder", null);

        if (url == null || url.trim().isEmpty()) {
            JSObject err = new JSObject();
            err.put("success", false);
            err.put("error", "Missing download URL");
            call.resolve(err);
            return;
        }

        executor.execute(() -> {
            Context ctx = getContext();
            int count = activeDownloads.incrementAndGet();
            if (count == 1) {
                SyncoForegroundService.start(ctx, "Synco · Downloading", displayTitle, 0);
            }

            try {
                if (!SyncoApp.initializeEngine(ctx)) {
                    JSObject err = new JSObject();
                    err.put("success", false);
                    err.put("error", SyncoApp.engineInitError != null
                            ? SyncoApp.engineInitError
                            : "Native extractor engine failed to initialize");
                    call.resolve(err);
                    return;
                }

                File workDir = resolveWorkDir(subfolder);
                String outputTemplate = new File(workDir, "%(title).120B.%(ext)s").getAbsolutePath();

                YoutubeDLRequest request = new YoutubeDLRequest(url.trim());
                request.addOption("-o", outputTemplate);
                request.addOption("--no-mtime");
                request.addOption("--newline");
                request.addOption("--no-warnings");
                request.addOption("--socket-timeout", "15");
                request.addOption("-R", "3");
                request.addOption("--print", "after_move:filepath");

                if (isAudioOnly) {
                    request.addOption("-x");
                    request.addOption("--audio-format", audioFormat != null ? audioFormat.toLowerCase() : "mp3");
                    String bitrate = (audioBitrate != null && !audioBitrate.isEmpty()) ? audioBitrate + "K" : "320K";
                    request.addOption("--audio-quality", bitrate);
                    if (embedMetadata && SyncoApp.isFfmpegInitialized) {
                        request.addOption("--embed-metadata");
                        if ("mp3".equalsIgnoreCase(audioFormat) || "m4a".equalsIgnoreCase(audioFormat)) {
                            request.addOption("--embed-thumbnail");
                        }
                    }
                } else {
                    String numericQuality = quality != null ? quality.replaceAll("[^0-9]", "") : "";
                    if (!numericQuality.isEmpty()) {
                        request.addOption(
                                "-f",
                                "bestvideo[height<=" + numericQuality + "]+bestaudio/best[height<=" + numericQuality + "]/best"
                        );
                    } else {
                        request.addOption("-f", "bestvideo+bestaudio/best");
                    }
                    if (SyncoApp.isFfmpegInitialized) {
                        request.addOption("--merge-output-format", "mp4");
                        if (embedMetadata) {
                            request.addOption("--embed-metadata");
                        }
                    }
                    if (downloadSubtitles) {
                        request.addOption("--write-subs");
                        request.addOption("--write-auto-subs");
                        request.addOption("--sub-langs", "en.*");
                    }
                }

                final long[] lastNotifyTime = {0L};
                Function3<Float, Long, String, Unit> progressCallback = (progress, etaInSeconds, line) -> {
                    float safeProgress = progress != null ? Math.max(0f, Math.min(100f, progress)) : 0f;
                    long safeEta = etaInSeconds != null ? etaInSeconds : -1L;
                    String safeLine = line != null ? line : "";

                    String speed = "";
                    Matcher m = SPEED_PATTERN.matcher(safeLine);
                    if (m.find()) {
                        speed = m.group(1);
                    }

                    JSObject ev = new JSObject();
                    ev.put("taskId", taskId);
                    ev.put("progress", safeProgress);
                    ev.put("eta", safeEta);
                    ev.put("speed", speed);
                    ev.put("line", safeLine);
                    notifyListeners("downloadProgress", ev);

                    long now = System.currentTimeMillis();
                    if (now - lastNotifyTime[0] > 700 || safeProgress >= 99f) {
                        lastNotifyTime[0] = now;
                        int pct = Math.round(safeProgress);
                        SyncoForegroundService.updateProgress(
                                ctx,
                                "Synco · " + pct + "%",
                                displayTitle + (speed.isEmpty() ? "" : " · " + speed),
                                pct
                        );
                    }
                    return Unit.INSTANCE;
                };

                YoutubeDLResponse response = YoutubeDL.getInstance().execute(request, taskId, progressCallback);

                String savedPath = "Downloads/Synco";
                String fileName = displayTitle;
                String out = response.getOut();
                if (out != null && !out.trim().isEmpty()) {
                    String[] lines = out.trim().split("\\r?\\n");
                    for (int i = lines.length - 1; i >= 0; i--) {
                        String candidate = lines[i].trim();
                        File f = new File(candidate);
                        if (!candidate.isEmpty() && f.exists()) {
                            fileName = f.getName();
                            savedPath = exportToPublicDownloads(ctx, f, subfolder);
                            break;
                        }
                    }
                }

                JSObject ok = new JSObject();
                ok.put("success", true);
                ok.put("outputPath", savedPath);
                ok.put("fileName", fileName);
                call.resolve(ok);
            } catch (Throwable e) {
                Log.e(TAG, "Download error for task " + taskId, e);
                String msg = e.getMessage() != null ? e.getMessage() : e.toString();
                JSObject err = new JSObject();
                err.put("success", false);
                err.put("error", msg);
                call.resolve(err);
            } finally {
                if (activeDownloads.decrementAndGet() <= 0) {
                    activeDownloads.set(0);
                    SyncoForegroundService.stop(ctx);
                }
            }
        });
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        final String taskId = call.getString("taskId", "");
        boolean destroyed = false;
        if (taskId != null && !taskId.isEmpty()) {
            try {
                destroyed = YoutubeDL.getInstance().destroyProcessById(taskId);
            } catch (Throwable ignored) {
            }
        }
        JSObject ret = new JSObject();
        ret.put("cancelled", destroyed);
        call.resolve(ret);
    }
}
