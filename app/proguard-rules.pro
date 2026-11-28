-keepattributes *Annotation*
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.arrowpuzzlee.app.MainActivity$Feedback {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.arrowpuzzlee.app.PuzzleBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.arrowpuzzlee.app.ReminderReceiver { *; }
-keep class studio.arrowpuzzle.engine.** { *; }
