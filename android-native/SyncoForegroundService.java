package com.example.synco;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;

import androidx.core.app.NotificationCompat;

public class SyncoForegroundService extends Service {
    private static final String TAG = "SyncoForegroundService";
    public static final String CHANNEL_ID = "synco_download_channel";
    public static final int NOTIFICATION_ID = 1001;
    private static final String EXTRA_TITLE = "title";
    private static final String EXTRA_TEXT = "text";
    private static final String EXTRA_PROGRESS = "progress";

    private static volatile boolean isRunning = false;
    private PowerManager.WakeLock wakeLock;

    public static void start(Context context, String title, String text, int progress) {
        try {
            Intent intent = new Intent(context, SyncoForegroundService.class);
            intent.putExtra(EXTRA_TITLE, title);
            intent.putExtra(EXTRA_TEXT, text);
            intent.putExtra(EXTRA_PROGRESS, progress);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent);
            } else {
                context.startService(intent);
            }
            isRunning = true;
        } catch (Throwable e) {
            Log.e(TAG, "Failed to start foreground service", e);
        }
    }

    public static void updateProgress(Context context, String title, String text, int progress) {
        if (!isRunning) {
            start(context, title, text, progress);
            return;
        }
        try {
            NotificationManager manager =
                    (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.notify(NOTIFICATION_ID, buildNotification(context, title, text, progress));
            }
        } catch (Throwable e) {
            Log.w(TAG, "Failed to update notification", e);
        }
    }

    public static void stop(Context context) {
        if (!isRunning) return;
        try {
            context.stopService(new Intent(context, SyncoForegroundService.class));
            isRunning = false;
        } catch (Throwable e) {
            Log.e(TAG, "Failed to stop foreground service", e);
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel(this);
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Synco:DownloadWakeLock");
                wakeLock.acquire(3 * 60 * 60 * 1000L);
            }
        } catch (Throwable e) {
            Log.w(TAG, "WakeLock unavailable", e);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String title = intent != null && intent.hasExtra(EXTRA_TITLE)
                ? intent.getStringExtra(EXTRA_TITLE)
                : "Synco";
        String text = intent != null && intent.hasExtra(EXTRA_TEXT)
                ? intent.getStringExtra(EXTRA_TEXT)
                : "Downloading media in background...";
        int progress = intent != null ? intent.getIntExtra(EXTRA_PROGRESS, -1) : -1;

        Notification notification = buildNotification(this, title, text, progress);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            );
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Throwable ignored) {
        }
        isRunning = false;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private static void createNotificationChannel(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Synco Downloads",
                    NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Shows real-time download progress in background");
            channel.setShowBadge(false);
            NotificationManager manager = context.getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private static Notification buildNotification(
            Context context,
            String title,
            String text,
            int progress
    ) {
        createNotificationChannel(context);
        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(
                context,
                0,
                launchIntent,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setContentTitle(title != null && !title.isEmpty() ? title : "Synco")
                .setContentText(text != null ? text : "Downloading...")
                .setSmallIcon(R.mipmap.ic_launcher)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setContentIntent(pendingIntent)
                .setPriority(NotificationCompat.PRIORITY_LOW);

        if (progress >= 0 && progress <= 100) {
            builder.setProgress(100, progress, false);
        } else {
            builder.setProgress(0, 0, true);
        }

        return builder.build();
    }
}
