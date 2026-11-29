package com.example.synco;

import android.app.Application;
import android.content.Context;
import android.util.Log;

import com.yausername.aria2c.Aria2c;
import com.yausername.ffmpeg.FFmpeg;
import com.yausername.youtubedl_android.YoutubeDL;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class SyncoApp extends Application {
    private static final String TAG = "SyncoApp";
    private static final Object INIT_LOCK = new Object();
    private static final ExecutorService INIT_EXECUTOR = Executors.newSingleThreadExecutor();

    public static volatile boolean isEngineInitialized = false;
    public static volatile boolean isFfmpegInitialized = false;
    public static volatile String engineInitError = null;

    public static boolean initializeEngine(Context context) {
        if (isEngineInitialized) {
            return true;
        }
        synchronized (INIT_LOCK) {
            if (isEngineInitialized) {
                return true;
            }
            Context appContext = context.getApplicationContext();
            try {
                YoutubeDL.getInstance().init(appContext);
                try {
                    FFmpeg.getInstance().init(appContext);
                    isFfmpegInitialized = true;
                } catch (Throwable ffmpegErr) {
                    Log.w(TAG, "FFmpeg init warning: " + ffmpegErr.getMessage());
                }
                try {
                    Aria2c.getInstance().init(appContext);
                } catch (Throwable ariaErr) {
                    Log.w(TAG, "Aria2c init warning: " + ariaErr.getMessage());
                }

                isEngineInitialized = true;
                engineInitError = null;
                Log.i(TAG, "Native YoutubeDL + FFmpeg engine initialized");

                INIT_EXECUTOR.execute(() -> {
                    try {
                        YoutubeDL.getInstance().updateYoutubeDL(appContext, YoutubeDL.UpdateChannel.STABLE.INSTANCE);
                        Log.i(TAG, "yt-dlp core checked/updated in background");
                    } catch (Throwable t) {
                        Log.w(TAG, "yt-dlp background update skipped: " + t.getMessage());
                    }
                });

                return true;
            } catch (Throwable t) {
                engineInitError = t.getMessage() != null ? t.getMessage() : t.toString();
                Log.e(TAG, "Failed to initialize native Synco engine", t);
                return false;
            }
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        INIT_EXECUTOR.execute(() -> initializeEngine(this));
    }
}
