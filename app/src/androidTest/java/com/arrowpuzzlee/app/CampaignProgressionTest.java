package com.arrowpuzzlee.app;

import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

@RunWith(AndroidJUnit4.class)
public class CampaignProgressionTest {
    private static final String ARROWS = "#board g[role=button]";
    private static final String COUNT = "document.querySelectorAll('" + ARROWS + "').length";
    private static final String SAVE = "JSON.parse(localStorage.getItem('arrow-atlas-1'))";
    private static final String HUGE = "9007199254740993";
    private ActivityScenario<MainActivity> scenario;

    @Test
    public void classicCrossesCatalogAndRestoresExactDecimalBoard() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assumeTrue("Requires a disposable campaign test APK, never a player's app",
            context.getPackageName().matches("(?:studio\\.arrowpuzzle\\.game|com\\.arrowpuzzlee\\.app)\\.v503probe[0-9a-f]{12}"));
        try (ActivityScenario<MainActivity> activity = ActivityScenario.launch(new Intent(context, MainActivity.class))) {
            scenario = activity;
            await("typeof board !== 'undefined' && !!board");
            click("#mode");
            dialogButton("Classic");
            ready();
            assertEquals("Level 1", text("#title"));
            assertTrue(text("#mode").startsWith("Classic"));
            openPuzzle("1000");
            assertTrue(js(SAVE + ".sessions.classic.index === 999").getBoolean("v"));
            // SHA-256 of the original persisted rules-1 layout from the packaged catalog.
            assertEquals("cabcfc52dcc69aac1a1261a2deb2fd54c69dd654ae5a9e58b853078e902c19c4", boardHash());
            int legacyArrows = count();
            for (int i = legacyArrows; i > 0; i--) {
                removeNativeHint();
                assertEquals(i - 1, count());
            }
            await("document.querySelector('dialog[open] #sheetTitle')?.textContent === 'Board cleared'");
            assertEquals(-1, nativeHint());
            assertTrue(js(SAVE + ".wins['classic/999'] === true").getBoolean("v"));
            dialogButton("Next puzzle");
            assertPuzzle("1001");

            String fullBoard = geometry(), continued = boardHash();
            int start = count();
            assertTrue("Need an in-progress board for recreation", start > 1);
            int blocked = js("board.blockers.findIndex(ids => ids.length > 0)").getInt("v");
            assertTrue("Level 1001 needs a blocked arrow for the loss/retry scenario", blocked >= 0);
            for (int i = 0; i < 3; i++) clickArrow(blocked);
            await("document.querySelector('dialog[open] #sheetTitle')?.textContent === 'Out of lives'");
            dialogButton("Retry puzzle");
            assertPuzzle("1001");
            assertEquals(fullBoard, geometry());
            assertEquals(continued, boardHash());
            assertEquals("3 lives", js("document.querySelector('#lives').getAttribute('aria-label')").getString("v"));

            String partial = removeAndRecreate("1001");
            assertEquals(continued, boardHash());
            openPuzzle(HUGE);
            String large = boardHash();
            removeAndRecreate(HUGE);
            assertEquals(large, boardHash());
            assertTrue(js(SAVE + ".sessions.classic.index === '9007199254740992'").getBoolean("v"));
            // The input itself must round-trip the exact ID, not merely display it in a title.
            click("#library");
            assertEquals(HUGE, js("document.querySelector('dialog[open] input').value").getString("v"));
            report("1000 native removals=" + legacyArrows + "; 1001 arrows=" + start
                + ", loss/retry and recreation sha256=" + continued + ", partialSvgSha256=" + partial
                + "; " + HUGE + " library/recreation sha256=" + large);
        }
    }

    private String removeAndRecreate(String level) throws Exception {
        int before = count();
        removeNativeHint();
        assertEquals(before - 1, count());
        String partial = geometry();
        int expectedNext = nativeHint();
        assertTrue("Expected a second legal move", expectedNext >= 0);
        scenario.recreate();
        ready();
        assertPuzzle(level);
        if (js("!!document.querySelector('dialog[open]')").getBoolean("v")) dialogButton("Resume");
        assertEquals(partial, geometry());
        assertEquals(before - 1, count());
        assertEquals(expectedNext, nativeHint());
        removeNativeHint();
        assertEquals(before - 2, count());
        return sha256(partial);
    }

    private void openPuzzle(String level) throws Exception {
        click("#library");
        js("document.querySelector('dialog[open] input').value = " + JSONObject.quote(level));
        dialogButton("Open level");
        assertPuzzle(level);
    }

    private void assertPuzzle(String level) throws Exception {
        assertEquals("Level " + level, text("#title"));
        assertTrue(text("#mode").startsWith("Classic"));
    }

    private void dialogButton(String label) throws Exception {
        js("[...document.querySelectorAll('dialog[open] button')].find(b => !b.disabled && b.textContent.trim() === "
            + JSONObject.quote(label) + ").click()");
    }

    private int count() throws Exception { return js(COUNT).getInt("v"); }
    private int nativeHint() throws Exception { return js("window.PuzzleKernel.hint()").getInt("v"); }
    private void removeNativeHint() throws Exception {
        int id = nativeHint();
        assertTrue("The Kotlin session must have a legal move", id >= 0);
        clickArrow(id);
    }

    private void clickArrow(int id) throws Exception {
        js("document.querySelector('" + ARROWS + "[data-id=\"" + id + "\"]').dispatchEvent("
            + "new KeyboardEvent('keydown', {key:'Enter', bubbles:true, cancelable:true}))");
    }

    private String geometry() throws Exception {
        return js("JSON.stringify(Array.from(document.querySelectorAll('" + ARROWS + "'), "
            + "g => [g.dataset.id,g.querySelector('path').getAttribute('d')]))").getString("v");
    }

    private String boardHash() throws Exception { return sha256(js(SAVE + ".sessions.classic.boardSig").getString("v")); }
    private static String sha256(String text) throws Exception {
        StringBuilder out = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)))
            out.append(String.format(java.util.Locale.ROOT, "%02x", b & 255));
        return out.toString();
    }
    private String text(String selector) throws Exception {
        return js("document.querySelector(" + JSONObject.quote(selector) + ").textContent").getString("v");
    }
    private void click(String selector) throws Exception {
        js("document.querySelector(" + JSONObject.quote(selector) + ").click()");
    }

    private void ready() throws Exception {
        scenario.onActivity(a -> a.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON));
        await(COUNT + " > 0");
    }

    private void await(String expression) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 30000;
        do {
            if (js(expression).getBoolean("v")) return;
            SystemClock.sleep(60);
        } while (SystemClock.elapsedRealtime() < deadline);
        fail("Timed out: " + expression + "; title=" + text("#title") + "; remaining=" + text("#remaining"));
    }

    private JSONObject js(String expression) throws Exception {
        ArrayBlockingQueue<String> result = new ArrayBlockingQueue<>(1);
        scenario.onActivity(a -> {
            WebView web = findWeb(a.findViewById(android.R.id.content));
            assertNotNull("Game WebView", web);
            web.evaluateJavascript("(() => {try {return {v:(" + expression
                + ") ?? null}} catch(e) {return {error:String(e)}}})()", result::offer);
        });
        String raw = result.poll(15, TimeUnit.SECONDS);
        assertNotNull("WebView callback: " + expression, raw);
        JSONObject value = new JSONObject(raw);
        assertFalse(expression + ": " + value.optString("error"), value.has("error"));
        return value;
    }

    private static WebView findWeb(View view) {
        if (view instanceof WebView) return (WebView) view;
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) {
                WebView web = findWeb(group.getChildAt(i));
                if (web != null) return web;
            }
        }
        return null;
    }

    private static void report(String text) {
        Bundle status = new Bundle();
        status.putString("stream", "\nV5-03 " + text + "\n");
        InstrumentationRegistry.getInstrumentation().sendStatus(0, status);
    }
}
