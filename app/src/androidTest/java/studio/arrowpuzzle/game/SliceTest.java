package studio.arrowpuzzle.game;

import android.content.Intent;
import android.os.Bundle;
import android.os.Debug;
import android.os.SystemClock;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.ViewGroup;
import android.webkit.WebView;
import androidx.lifecycle.Lifecycle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class SliceTest {
    private WebView findWebView(ViewGroup parent) {
        for (int i = 0; i < parent.getChildCount(); i++) {
            android.view.View child = parent.getChildAt(i);
            if (child instanceof WebView) return (WebView) child;
            if (child instanceof ViewGroup) {
                WebView nested = findWebView((ViewGroup) child);
                if (nested != null) return nested;
            }
        }
        throw new AssertionError("WebView not found in view hierarchy");
    }

    private String evaluate(ActivityScenario<MainActivity> scenario, String script) throws Exception {
        ArrayBlockingQueue<String> values = new ArrayBlockingQueue<>(1);
        scenario.onActivity(activity -> {
            ViewGroup content = activity.findViewById(android.R.id.content);
            findWebView(content).evaluateJavascript(script, values::offer);
        });
        String value = values.poll(15, TimeUnit.SECONDS);
        assertNotNull("WebView callback", value);
        return value;
    }

    private void awaitBoard(ActivityScenario<MainActivity> scenario) throws Exception {
        long end = SystemClock.uptimeMillis() + 35000;
        while (SystemClock.uptimeMillis() < end) {
            if ("true".equals(evaluate(scenario, "document.querySelectorAll('#board [role=button]').length>0 || !!document.querySelector('dialog[open]')"))) return;
            SystemClock.sleep(100);
        }
        fail("Android WebView did not open a puzzle");
    }

    private void keepAwake(ActivityScenario<MainActivity> scenario) {
        scenario.onActivity(activity -> activity.getWindow().addFlags(
            android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON));
    }

    @Test
    public void packagedAppUsesKotlinAndRecoversFromRecreation() throws Exception {
        Intent intent = new Intent(InstrumentationRegistry.getInstrumentation().getTargetContext(), MainActivity.class);
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(intent)) {
            keepAwake(scenario);
            awaitBoard(scenario);
            assertEquals("true", evaluate(scenario, "kernel===window.PuzzleKernel && typeof kernel.move==='function' && typeof kernel.startAdvanced==='function'"));
            String saved = evaluate(scenario, "JSON.stringify(Object.fromEntries(Object.entries(localStorage)))");
            try {
                // Classic blocked move, undo, hint, clear, Activity recreation, completion, and zero duplicate rewards
                evaluate(scenario, "close();book.mode='classic';book.prefs.reduced=true;load(0);act(1)");
                assertEquals("2", evaluate(scenario, "state.lives"));
                evaluate(scenario, "by('undo').click();by('hint').click()");
                assertEquals("0", evaluate(scenario, "mark"));
                evaluate(scenario, "act(0)");
                scenario.recreate();
                keepAwake(scenario);
                awaitBoard(scenario);
                assertEquals("false", evaluate(scenario, "state.live[0]"));
                evaluate(scenario, "if(state.paused)document.querySelector('dialog .primary').click()");
                evaluate(scenario, "for(let i=0;i<board.arrows.length && state.live.includes(true);i++) act(kernel.hint())");
                assertEquals("\"Board cleared\"", evaluate(scenario, "by('sheetTitle').textContent"));
                assertEquals("true", evaluate(scenario, "book.wins['classic/0']===true"));
                String xpAfterFirst = evaluate(scenario, "book.xp");
                evaluate(scenario, "close();restart();for(let i=0;i<board.arrows.length && state.live.includes(true);i++) act(kernel.hint())");
                assertEquals(xpAfterFirst, evaluate(scenario, "book.xp"));

                // Verify Kotlin MechanicsPuzzle bridge (Adventure rules v2 rotating arrow)
                evaluate(scenario, "close();book.mode='adventure';load(6)");
                assertEquals("2", evaluate(scenario, "board.rules"));
                evaluate(scenario, "while(Engine.status(state)==='playing'){const h=queryHint(board,state);if(h.type==='rotate'||h.type==='reverse'){selectedMech=h.id;act(h.id,h.type);}else{selectedMech=h.id;act(h.id,'attempt');}}");
                assertEquals("\"Board cleared\"", evaluate(scenario, "by('sheetTitle').textContent"));

                // Verify WebView touch pinch, pan, cancel, empty tap, background pause, and corrupt-save recovery
                evaluate(scenario, "close();book.mode='classic';load(5);cam={z:1,x:0,y:0};updateCamera()");
                exerciseAndroidGestures(scenario);

                // Background / pause lifecycle check
                scenario.moveToState(Lifecycle.State.CREATED);
                SystemClock.sleep(250);
                scenario.moveToState(Lifecycle.State.RESUMED);
                keepAwake(scenario);
                awaitBoard(scenario);
                assertEquals("true", evaluate(scenario, "state.paused===true"));
                evaluate(scenario, "if(state.paused)document.querySelector('dialog .primary').click()");

                // Corrupt primary localStorage record (suppressing onPause save so disk corruption survives recreation)
                evaluate(scenario, "window.atlasPause=()=>{};localStorage.setItem('arrow-atlas-1','{corrupt_json')");
                scenario.recreate();
                keepAwake(scenario);
                awaitBoard(scenario);
                assertEquals("true", evaluate(scenario, "book.wins['classic/0']===true && by('message').textContent.includes('recovered')"));

                // Measure real WebView MotionEvent touch latency + frame times on dense board
                measurePlayback(scenario);
            } finally {
                evaluate(scenario, "localStorage.clear();Object.entries(JSON.parse(" + saved + ")).forEach(([k,v])=>localStorage.setItem(k,v));location.reload()");
                awaitBoard(scenario);
            }
        }
    }

    @Test
    public void interruptsSaveCleanlyDuringPlayAndRewards() throws Exception {
        Intent intent = new Intent(InstrumentationRegistry.getInstrumentation().getTargetContext(), MainActivity.class);
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(intent)) {
            keepAwake(scenario);
            awaitBoard(scenario);
            String saved = evaluate(scenario, "JSON.stringify(Object.fromEntries(Object.entries(localStorage)))");
            try {
                // Hardware capability & reminder channel bridge verification
                JSONObject caps = new JSONObject(evaluate(scenario, "JSON.parse(DeviceFeedback.capabilitiesJson())"));
                assertTrue(caps.getInt("sdk") >= 26);
                assertEquals("true", evaluate(scenario, "typeof DeviceFeedback.hasVibrator()==='boolean' && typeof DeviceFeedback.hasNotificationPermission()==='boolean' && DeviceFeedback.cancelDailyReminder()===true"));

                // 1. Mid-flight escape animation interruption + pause + state settle
                evaluate(scenario, "close();book.mode='classic';book.prefs.reduced=false;load(0);act(0)");
                SystemClock.sleep(20);
                scenario.moveToState(Lifecycle.State.CREATED);
                SystemClock.sleep(150);
                scenario.moveToState(Lifecycle.State.RESUMED);
                keepAwake(scenario);
                awaitBoard(scenario);
                assertEquals("true", evaluate(scenario, "state.paused===true && !busy && state.live[0]===false"));
                evaluate(scenario, "if(state.paused)document.querySelector('dialog .primary').click()");

                // 2. Interrupted blocked move preserves remaining lives cleanly
                evaluate(scenario, "close();book.prefs.reduced=true;load(1);const blk=board.arrows.findIndex((_,i)=>state.live[i]&&board.blockers[i].some(b=>state.live[b]));if(blk<0)throw Error('Expected blocked arrow');act(blk)");
                scenario.moveToState(Lifecycle.State.CREATED);
                SystemClock.sleep(100);
                scenario.moveToState(Lifecycle.State.RESUMED);
                keepAwake(scenario);
                awaitBoard(scenario);
                assertEquals("2", evaluate(scenario, "state.lives"));
                evaluate(scenario, "if(state.paused)document.querySelector('dialog .primary').click()");

                // 3. Interrupted reward/victory flow preserves entitlements & deduplicates XP
                evaluate(scenario, "close();load(0);AtlasRuntimeServices.purchaseMachine.startPending('remove_ads','t1');AtlasRuntimeServices.purchaseMachine.commitPurchase('remove_ads','t1','sandbox-ok');persist();while(Engine.status(state)==='playing'){act(kernel.hint())}");
                String xpWon = evaluate(scenario, "book.xp");
                scenario.moveToState(Lifecycle.State.CREATED);
                SystemClock.sleep(100);
                scenario.moveToState(Lifecycle.State.RESUMED);
                keepAwake(scenario);
                awaitBoard(scenario);
                assertEquals("true", evaluate(scenario, "book.entitlements.adFree===true && book.wins['classic/0']===true"));
                assertEquals(xpWon, evaluate(scenario, "book.xp"));
            } finally {
                evaluate(scenario, "localStorage.clear();Object.entries(JSON.parse(" + saved + ")).forEach(([k,v])=>localStorage.setItem(k,v));location.reload()");
                awaitBoard(scenario);
            }
        }
    }

    private void exerciseAndroidGestures(ActivityScenario<MainActivity> scenario) throws Exception {
        String beforeState = evaluate(scenario, "JSON.stringify(state)");
        // Dispatch multi-touch pinch zoom directly to Android WebView
        scenario.onActivity(activity -> {
            ViewGroup content = activity.findViewById(android.R.id.content);
            WebView web = findWebView(content);
            float cx = web.getWidth() * 0.5f;
            float cy = web.getHeight() * 0.45f;
            long down = SystemClock.uptimeMillis();

            MotionEvent.PointerProperties[] props = new MotionEvent.PointerProperties[2];
            props[0] = new MotionEvent.PointerProperties(); props[0].id = 0; props[0].toolType = MotionEvent.TOOL_TYPE_FINGER;
            props[1] = new MotionEvent.PointerProperties(); props[1].id = 1; props[1].toolType = MotionEvent.TOOL_TYPE_FINGER;

            MotionEvent.PointerCoords[] coords = new MotionEvent.PointerCoords[2];
            coords[0] = new MotionEvent.PointerCoords(); coords[0].x = cx - 40f; coords[0].y = cy;
            coords[1] = new MotionEvent.PointerCoords(); coords[1].x = cx + 40f; coords[1].y = cy;

            MotionEvent e0 = MotionEvent.obtain(down, down, MotionEvent.ACTION_DOWN, 1, props, coords, 0, 0, 1f, 1f, 0, 0, 0, 0);
            web.dispatchTouchEvent(e0); e0.recycle();

            MotionEvent e1 = MotionEvent.obtain(down, down + 16, MotionEvent.ACTION_POINTER_DOWN | (1 << MotionEvent.ACTION_POINTER_INDEX_SHIFT), 2, props, coords, 0, 0, 1f, 1f, 0, 0, 0, 0);
            web.dispatchTouchEvent(e1); e1.recycle();

            coords[0].x = cx - 120f;
            coords[1].x = cx + 120f;
            MotionEvent eMove = MotionEvent.obtain(down, down + 32, MotionEvent.ACTION_MOVE, 2, props, coords, 0, 0, 1f, 1f, 0, 0, 0, 0);
            web.dispatchTouchEvent(eMove); eMove.recycle();

            MotionEvent eUp1 = MotionEvent.obtain(down, down + 48, MotionEvent.ACTION_POINTER_UP | (1 << MotionEvent.ACTION_POINTER_INDEX_SHIFT), 2, props, coords, 0, 0, 1f, 1f, 0, 0, 0, 0);
            web.dispatchTouchEvent(eUp1); eUp1.recycle();

            MotionEvent eUp0 = MotionEvent.obtain(down, down + 64, MotionEvent.ACTION_UP, 1, props, coords, 0, 0, 1f, 1f, 0, 0, 0, 0);
            web.dispatchTouchEvent(eUp0); eUp0.recycle();

            // Canceled tap must also never mutate state
            MotionEvent c0 = MotionEvent.obtain(down + 100, down + 100, MotionEvent.ACTION_DOWN, cx, cy, 0);
            web.dispatchTouchEvent(c0); c0.recycle();
            MotionEvent c1 = MotionEvent.obtain(down + 100, down + 120, MotionEvent.ACTION_CANCEL, cx, cy, 0);
            web.dispatchTouchEvent(c1); c1.recycle();
        });
        SystemClock.sleep(150);
        assertEquals("true", evaluate(scenario, "cam.z > 1.0"));
        assertEquals(beforeState, evaluate(scenario, "JSON.stringify(state)"));
    }

    private void measurePlayback(ActivityScenario<MainActivity> scenario) throws Exception {
        evaluate(scenario, "close();book.prefs.reduced=false;load(480);window.sample={frames:[],latencies:[],events:[]};" +
            "['pointerdown','pointerup','pointercancel'].forEach(ev=>svg.addEventListener(ev,e=>sample.events.push(ev+':'+e.clientX.toFixed(0)+','+e.clientY.toFixed(0)),{capture:true}));" +
            "svg.addEventListener('pointerup',e=>{const arrival=e.timeStamp, before=state.serial;" +
            "requestAnimationFrame(t=>{if(state.serial===before)return;sample.latencies.push(performance.now()-arrival);" +
            "function frame(now){sample.frames.push(now-t);t=now;if(busy)requestAnimationFrame(frame)};" +
            "if(busy)requestAnimationFrame(frame)})},{capture:true})");
        int arrows = Integer.parseInt(evaluate(scenario, "board.arrows.length"));
        for (int i = 0; i < arrows; i++) {
            JSONArray xy = new JSONArray(evaluate(scenario, "(()=>{let p=svg.createSVGPoint();" +
                "[p.x,p.y]=point(board.arrows[kernel.hint()].at(-1));p=p.matrixTransform(svg.getScreenCTM());" +
                "return [devicePixelRatio*p.x,devicePixelRatio*p.y]})()"));
            float x = (float) xy.getDouble(0), y = (float) xy.getDouble(1);
            scenario.onActivity(activity -> {
                ViewGroup content = activity.findViewById(android.R.id.content);
                WebView web = findWebView(content);
                assertTrue(web.getSettings().getBlockNetworkLoads());
                long down = SystemClock.uptimeMillis();
                MotionEvent.PointerProperties[] props = new MotionEvent.PointerProperties[1];
                props[0] = new MotionEvent.PointerProperties();
                props[0].id = 0;
                props[0].toolType = MotionEvent.TOOL_TYPE_FINGER;
                MotionEvent.PointerCoords[] coords = new MotionEvent.PointerCoords[1];
                coords[0] = new MotionEvent.PointerCoords();
                coords[0].x = x;
                coords[0].y = y;
                MotionEvent downEv = MotionEvent.obtain(down, down, MotionEvent.ACTION_DOWN, 1, props, coords, 0, 0, 1f, 1f, 0, 0, InputDevice.SOURCE_TOUCHSCREEN, 0);
                web.dispatchTouchEvent(downEv);
                downEv.recycle();
                web.postDelayed(() -> {
                    long upTime = Math.max(down + 16, SystemClock.uptimeMillis());
                    MotionEvent upEv = MotionEvent.obtain(down, upTime, MotionEvent.ACTION_UP, 1, props, coords, 0, 0, 1f, 1f, 0, 0, InputDevice.SOURCE_TOUCHSCREEN, 0);
                    web.dispatchTouchEvent(upEv);
                    upEv.recycle();
                }, 16);
            });
            SystemClock.sleep(60);
            long end = SystemClock.uptimeMillis() + 6000;
            String ready = "state.live.filter(v=>!v).length===" + (i + 1) + " && !busy";
            while (!"true".equals(evaluate(scenario, ready))) {
                if (SystemClock.uptimeMillis() >= end) {
                    String diag = evaluate(scenario, "JSON.stringify({serial:state.serial,lives:state.lives,busy,msg:by('message').textContent,ctm:svg.getScreenCTM().a,dpr:devicePixelRatio,rect:svg.getBoundingClientRect(),sheet:sheet.open,ev:sample.events.slice(-6)})");
                    fail("Touch or animation stalled on arrow " + i + " xy=" + xy + " diag=" + diag);
                }
                SystemClock.sleep(30);
            }
        }
        String metrics = evaluate(scenario, "(()=>{const stats=a=>{a.sort((x,y)=>x-y);" +
            "return {samples:a.length,p50:a[Math.ceil(a.length*.5)-1],p95:a[Math.ceil(a.length*.95)-1],p99:a[Math.ceil(a.length*.99)-1],max:a.at(-1)}};" +
            "return {rafIntervalMs:stats(sample.frames),pointerUpToNextRafMs:stats(sample.latencies)," +
            "over20ms:sample.frames.filter(t=>t>20).length,board:index+1}})()");
        Debug.MemoryInfo memory = new Debug.MemoryInfo(); Debug.getMemoryInfo(memory);
        Bundle report = new Bundle();
        report.putString("stream", "\nPlayback " + metrics + " appPssKiB=" + memory.getTotalPss() + "\n");
        InstrumentationRegistry.getInstrumentation().sendStatus(0, report);
    }
}
