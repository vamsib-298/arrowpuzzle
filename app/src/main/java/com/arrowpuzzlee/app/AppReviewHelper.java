package com.arrowpuzzlee.app;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;

import com.google.android.play.core.review.ReviewInfo;
import com.google.android.play.core.review.ReviewManager;
import com.google.android.play.core.review.ReviewManagerFactory;
import com.google.android.gms.tasks.Task;

/**
 * Smart Google Play In-App Review manager with local quota & anti-spam protection.
 *
 * NOTE ON TESTING:
 * Google's In-App Review dialog will NOT appear on local debug builds or sideloaded APKs.
 * To test the real Play Store review flow, upload a signed `.aab` to Google Play Console's
 * Internal Testing or Internal App Sharing track and install the app via the Play Store.
 */
public final class AppReviewHelper {
    private static final String PREFS_NAME = "app_review_prefs";
    private static final String KEY_APP_OPEN_COUNT = "app_open_count";
    private static final String KEY_POSITIVE_ACTION_COUNT = "positive_action_count";
    private static final String KEY_LAST_REVIEW_PROMPT_TIME = "last_review_prompt_time";

    private static final int MIN_APP_OPENS = 3;
    private static final int MIN_POSITIVE_ACTIONS = 2;
    private static final long THIRTY_DAYS_MS = 30L * 24L * 60L * 60L * 1000L;

    private AppReviewHelper() {}

    public static void recordAppOpen(Context context) {
        try {
            SharedPreferences prefs = context.getApplicationContext()
                .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            int opens = prefs.getInt(KEY_APP_OPEN_COUNT, 0) + 1;
            prefs.edit().putInt(KEY_APP_OPEN_COUNT, opens).apply();
        } catch (Throwable ignored) {
            // Silent failure
        }
    }

    public static void recordPositiveActionAndTryReview(Activity activity) {
        try {
            SharedPreferences prefs = activity.getApplicationContext()
                .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            int positiveCount = prefs.getInt(KEY_POSITIVE_ACTION_COUNT, 0) + 1;
            prefs.edit().putInt(KEY_POSITIVE_ACTION_COUNT, positiveCount).apply();

            int openCount = prefs.getInt(KEY_APP_OPEN_COUNT, 0);
            long lastPromptTime = prefs.getLong(KEY_LAST_REVIEW_PROMPT_TIME, 0L);
            long now = System.currentTimeMillis();
            boolean enoughTimePassed = lastPromptTime == 0L || (now - lastPromptTime) >= THIRTY_DAYS_MS;

            if (openCount >= MIN_APP_OPENS && positiveCount >= MIN_POSITIVE_ACTIONS && enoughTimePassed) {
                ReviewManager manager = ReviewManagerFactory.create(activity);
                Task<ReviewInfo> request = manager.requestReviewFlow();
                request.addOnCompleteListener(task -> {
                    try {
                        if (task.isSuccessful()) {
                            prefs.edit().putLong(KEY_LAST_REVIEW_PROMPT_TIME, System.currentTimeMillis()).apply();
                            ReviewInfo reviewInfo = task.getResult();
                            manager.launchReviewFlow(activity, reviewInfo);
                        }
                    } catch (Throwable ignored) {
                        // Silent failure
                    }
                });
            }
        } catch (Throwable ignored) {
            // Silent failure: never show error toasts, snackbars, or alerts
        }
    }
}
