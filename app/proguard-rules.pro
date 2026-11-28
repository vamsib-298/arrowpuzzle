-keepattributes *Annotation*
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class studio.arrowpuzzle.game.MainActivity$Feedback {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class studio.arrowpuzzle.game.PuzzleBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class studio.arrowpuzzle.game.ReminderReceiver { *; }
-keep class studio.arrowpuzzle.engine.** { *; }
