package com.rcreative.halalformosa;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import androidx.core.content.ContextCompat;
import java.util.Calendar;

/**
 * Shared logic for the six home-screen widgets (light / dark x compact / medium / large).
 * Layouts are generated from one template, so every size has the same view ids; views a size
 * does not have are skipped by RemoteViews.
 *
 * Moving parts that run without the app:
 *  - the countdown to the next prayer is a Chronometer, ticking on the launcher every second;
 *  - the buttons use ripple backgrounds, so the launcher animates every press;
 *  - an alarm refreshes the widget when the next prayer starts, so the highlight moves on.
 */
abstract class QuickActionsWidgetBase extends AppWidgetProvider {

    // myapp://scan opens /scan, whose router guard honours the user's remembered scan method.
    private static final String SCAN_URI = "myapp://scan";
    private static final String BARCODE_URI = "myapp://scan/barcode";
    private static final String EXPLORE_URI = "myapp://explore";
    private static final String QIBLA_URI = "myapp://qibla";

    // Written by the app via @capacitor/preferences (default SharedPreferences group).
    private static final String PREFS_GROUP = "CapacitorStorage";
    private static final String KEY_LOGGED_IN = "widget_logged_in";
    private static final String KEY_SCANS_REMAINING = "widget_scans_remaining";
    private static final String KEY_SCAN_METHOD = "widget_scan_method";
    private static final String KEY_QIBLA = "widget_qibla";
    private static final String KEY_QIBLA_POINT = "widget_qibla_point";

    private static final String[] PRAYER_KEYS = {"fajr", "dhuhr", "asr", "maghrib", "isha"};
    private static final int[] PRAYER_LABEL_RES = {
            R.string.widget_prayer_fajr, R.string.widget_prayer_dhuhr, R.string.widget_prayer_asr,
            R.string.widget_prayer_maghrib, R.string.widget_prayer_isha
    };
    private static final int[] PRAYER_TIME_IDS = {
            R.id.widget_prayer_fajr_time, R.id.widget_prayer_dhuhr_time, R.id.widget_prayer_asr_time,
            R.id.widget_prayer_maghrib_time, R.id.widget_prayer_isha_time
    };
    private static final int[] PRAYER_NAME_IDS = {
            R.id.widget_prayer_fajr_name, R.id.widget_prayer_dhuhr_name, R.id.widget_prayer_asr_name,
            R.id.widget_prayer_maghrib_name, R.id.widget_prayer_isha_name
    };

    private static final long MINUTE = 60_000L;
    private static final long DAY = 24 * 60 * MINUTE;

    protected abstract int getLayoutId();

    protected abstract boolean isDarkTheme();

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_GROUP, Context.MODE_PRIVATE);
        PrayerState prayer = PrayerState.read(prefs, System.currentTimeMillis());

        for (int appWidgetId : appWidgetIds) {
            RemoteViews views = new RemoteViews(context.getPackageName(), getLayoutId());

            // A tap anywhere that is not a button just opens the app.
            views.setOnClickPendingIntent(android.R.id.background, openAppIntent(context));
            views.setOnClickPendingIntent(R.id.widget_btn_scan, buildPendingIntent(context, SCAN_URI, 1));
            views.setOnClickPendingIntent(R.id.widget_btn_barcode, buildPendingIntent(context, BARCODE_URI, 2));
            views.setOnClickPendingIntent(R.id.widget_btn_explore, buildPendingIntent(context, EXPLORE_URI, 3));
            views.setOnClickPendingIntent(R.id.widget_btn_qibla, buildPendingIntent(context, QIBLA_URI, 4));

            applyScanLabel(context, prefs, views);
            applyQuotaText(context, prefs, views);
            applyQiblaText(context, prefs, views);
            applyPrayer(context, prayer, views);

            appWidgetManager.updateAppWidget(appWidgetId, views);
        }

        scheduleNextRefresh(context, prayer);
    }

    @Override
    public void onDisabled(Context context) {
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms != null) alarms.cancel(refreshIntent(context));
    }

    // ------------------------------------------------------------------ scan button

    private void applyScanLabel(Context context, SharedPreferences prefs, RemoteViews views) {
        String method = prefs.getString(KEY_SCAN_METHOD, "ask");
        int label;
        if ("auto".equals(method)) label = R.string.widget_action_scan_auto;
        else if ("live".equals(method)) label = R.string.widget_action_scan_live;
        else if ("gallery".equals(method)) label = R.string.widget_action_scan_gallery;
        else label = R.string.widget_action_scan;
        String text = context.getString(label);
        views.setTextViewText(R.id.widget_scan_label, text);
        views.setContentDescription(R.id.widget_btn_scan, text);
    }

    // ------------------------------------------------------------------ footer texts

    private void applyQuotaText(Context context, SharedPreferences prefs, RemoteViews views) {
        boolean loggedIn = "1".equals(prefs.getString(KEY_LOGGED_IN, "0"));
        String remaining = prefs.getString(KEY_SCANS_REMAINING, "");

        String text;
        boolean highlight;
        if (!loggedIn) {
            text = context.getString(R.string.widget_quota_logged_out);
            highlight = false;
        } else if ("∞".equals(remaining)) {
            text = context.getString(R.string.widget_quota_unlimited);
            highlight = true;
        } else if (remaining != null && !remaining.isEmpty()) {
            text = context.getString(R.string.widget_quota_remaining, remaining);
            highlight = true;
        } else {
            text = context.getString(R.string.widget_quota_unknown);
            highlight = false;
        }

        views.setTextViewText(R.id.widget_quota_text, text);
        setColor(context, views, R.id.widget_quota_text, highlight ? accentRes() : mutedRes());
    }

    private void applyQiblaText(Context context, SharedPreferences prefs, RemoteViews views) {
        String bearing = prefs.getString(KEY_QIBLA, "");
        if (bearing == null || bearing.isEmpty()) {
            views.setViewVisibility(R.id.widget_qibla_text, View.GONE);
            return;
        }
        String point = prefs.getString(KEY_QIBLA_POINT, "");
        views.setTextViewText(R.id.widget_qibla_text,
                context.getString(R.string.widget_qibla_bearing, bearing, point == null ? "" : point).trim());
        views.setViewVisibility(R.id.widget_qibla_text, View.VISIBLE);
    }

    // ------------------------------------------------------------------ prayer header + strip

    private void applyPrayer(Context context, PrayerState p, RemoteViews views) {
        if (p == null) {
            views.setViewVisibility(R.id.widget_prayer_header, View.GONE);
            views.setViewVisibility(R.id.widget_prayer_strip, View.GONE);
            views.setViewVisibility(R.id.widget_brand, View.VISIBLE);
            return;
        }
        views.setViewVisibility(R.id.widget_brand, View.GONE);
        views.setViewVisibility(R.id.widget_prayer_header, View.VISIBLE);

        views.setTextViewText(R.id.widget_next_name, context.getString(PRAYER_LABEL_RES[p.next]));
        views.setTextViewText(R.id.widget_next_time, p.labels[p.next]);

        // Live countdown. Chronometer counts against elapsedRealtime, so convert the wall-clock gap.
        long remaining = Math.max(0, p.nextAt - p.now);
        long base = SystemClock.elapsedRealtime() + remaining;
        views.setChronometer(R.id.widget_countdown, base, context.getString(R.string.widget_countdown_format), true);
        views.setChronometerCountDown(R.id.widget_countdown, true);

        // How far we are between the previous prayer and the next one.
        long span = Math.max(1, p.nextAt - p.prevAt);
        int progress = (int) Math.min(1000, Math.max(0, (p.now - p.prevAt) * 1000 / span));
        views.setProgressBar(R.id.widget_progress, 1000, progress, false);

        for (int i = 0; i < PRAYER_KEYS.length; i++) {
            views.setTextViewText(PRAYER_TIME_IDS[i], p.labels[i]);
            setColor(context, views, PRAYER_TIME_IDS[i], i == p.next ? accentRes() : textRes());
            setColor(context, views, PRAYER_NAME_IDS[i], i == p.next ? accentRes() : mutedRes());
        }
        views.setViewVisibility(R.id.widget_prayer_strip, View.VISIBLE);
    }

    /**
     * On Android 12+ the colour is resolved by the launcher, so wallpaper (Material You) colours
     * keep following the wallpaper even between widget updates. Older versions get a fixed colour.
     */
    private static void setColor(Context context, RemoteViews views, int viewId, int colorRes) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            views.setColorStateList(viewId, "setTextColor", colorRes);
        } else {
            views.setTextColor(viewId, ContextCompat.getColor(context, colorRes));
        }
    }

    private int accentRes() {
        return isDarkTheme() ? R.color.widget_dark_accent : R.color.widget_light_accent;
    }

    private int textRes() {
        return isDarkTheme() ? R.color.widget_dark_text : R.color.widget_light_text;
    }

    private int mutedRes() {
        return isDarkTheme() ? R.color.widget_dark_muted : R.color.widget_light_muted;
    }

    // ------------------------------------------------------------------ refresh at the next prayer

    private void scheduleNextRefresh(Context context, PrayerState p) {
        if (p == null) return;
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null) return;
        // An inexact window needs no exact-alarm permission. It may land up to a minute late; the
        // 30-minute update period is the fallback if the device is dozing.
        alarms.setWindow(AlarmManager.RTC, p.nextAt + 1000, MINUTE, refreshIntent(context));
    }

    private PendingIntent refreshIntent(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, getClass()));
        Intent intent = new Intent(context, getClass());
        intent.setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE);
        intent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
        return PendingIntent.getBroadcast(
                context,
                getClass().getName().hashCode(),
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    /** Same as tapping the app icon: brings the app back to where the user left it. */
    private PendingIntent openAppIntent(Context context) {
        Intent intent = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        return PendingIntent.getActivity(
                context,
                0,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private PendingIntent buildPendingIntent(Context context, String uri, int requestCode) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(uri));
        intent.setPackage(context.getPackageName());
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(
                context,
                requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    // ------------------------------------------------------------------ prayer maths

    /** Today's synced prayer times and where "now" sits between them. Null until the app syncs. */
    private static final class PrayerState {
        final String[] labels = new String[PRAYER_KEYS.length];
        int next;
        long now;
        long prevAt;
        long nextAt;

        static PrayerState read(SharedPreferences prefs, long now) {
            PrayerState s = new PrayerState();
            long[] at = new long[PRAYER_KEYS.length];
            Calendar midnight = Calendar.getInstance();
            midnight.setTimeInMillis(now);
            midnight.set(Calendar.HOUR_OF_DAY, 0);
            midnight.set(Calendar.MINUTE, 0);
            midnight.set(Calendar.SECOND, 0);
            midnight.set(Calendar.MILLISECOND, 0);
            long dayStart = midnight.getTimeInMillis();

            for (int i = 0; i < PRAYER_KEYS.length; i++) {
                s.labels[i] = prefs.getString("widget_prayer_" + PRAYER_KEYS[i], "");
                int min = parseMinutes(s.labels[i]);
                if (min < 0) return null;
                at[i] = dayStart + min * MINUTE;
            }

            s.now = now;
            int last = PRAYER_KEYS.length - 1;
            s.next = -1;
            for (int i = 0; i < at.length; i++) {
                if (at[i] > now) {
                    s.next = i;
                    break;
                }
            }
            if (s.next == -1) {
                // After Isha: count down to tomorrow's Fajr (today's time is a close estimate).
                s.next = 0;
                s.nextAt = at[0] + DAY;
                s.prevAt = at[last];
            } else if (s.next == 0) {
                // Before Fajr: the previous prayer was yesterday's Isha.
                s.nextAt = at[0];
                s.prevAt = at[last] - DAY;
            } else {
                s.nextAt = at[s.next];
                s.prevAt = at[s.next - 1];
            }
            return s;
        }
    }

    private static int parseMinutes(String hhmm) {
        if (hhmm == null) return -1;
        String[] parts = hhmm.split(":");
        if (parts.length != 2) return -1;
        try {
            int h = Integer.parseInt(parts[0].trim());
            int m = Integer.parseInt(parts[1].trim());
            if (h < 0 || h > 23 || m < 0 || m > 59) return -1;
            return h * 60 + m;
        } catch (NumberFormatException e) {
            return -1;
        }
    }
}
