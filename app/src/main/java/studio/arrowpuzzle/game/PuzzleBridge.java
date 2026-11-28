package studio.arrowpuzzle.game;

import android.webkit.JavascriptInterface;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import kotlin.Pair;
import studio.arrowpuzzle.engine.*;

/** Owned by one local WebView. All bridge calls are serialized safely. */
public final class PuzzleBridge {
    private static final int MAX_PAYLOAD_BYTES = 262144;
    private Session session;
    private MechanicsSession mechSession;
    private String mode;

    @JavascriptInterface
    public synchronized String start(int size, String paths, String mode) {
        try {
            session = null;
            mechSession = null;
            if (size < 2 || size > 48) {
                return error("Invalid board size");
            }
            if (paths == null || paths.length() > MAX_PAYLOAD_BYTES) {
                return error("Board payload too large");
            }
            JSONArray data = new JSONArray(paths);
            if (data.length() == 0 || data.length() > 1152) {
                return error("Invalid arrow count");
            }
            List<List<Integer>> arrows = new ArrayList<>(data.length());
            for (int id = 0; id < data.length(); id++) {
                JSONArray cells = data.getJSONArray(id);
                if (cells.length() < 2 || cells.length() > size * size) {
                    return error("Invalid path length");
                }
                List<Integer> arrow = new ArrayList<>(cells.length());
                for (int k = 0; k < cells.length(); k++) arrow.add(cells.getInt(k));
                arrows.add(arrow);
            }
            Board board = new Board(size, arrows);
            if (board.solution().size() != board.getCount()) {
                return error("Deadlocked board");
            }
            this.mode = mode == null ? "classic" : mode;
            session = new Session(board, "zen".equals(this.mode) || "flow".equals(this.mode));
            return snapshot().toString();
        } catch (Exception e) {
            return error(e.getMessage() != null ? e.getMessage() : "Invalid board");
        }
    }

    @JavascriptInterface
    public synchronized String move(long seq, String type, int id) {
        try {
            if (session == null) return error("No active session");
            if (type == null) return error("Invalid command type");
            Transition result = session.dispatch(new Command(seq, type, id));
            return new JSONObject()
                .put("state", snapshot())
                .put("event", result.getEvent())
                .put("blocker", result.getBlocker())
                .toString();
        } catch (Exception e) {
            return error(e.getMessage() != null ? e.getMessage() : "Move failed");
        }
    }

    @JavascriptInterface
    public synchronized int hint() {
        if (session == null) return -1;
        return session.getBoard().hint(session.getState());
    }

    @JavascriptInterface
    public synchronized String explainHint() {
        try {
            if (session == null) return error("No active session");
            HintExplanation info = session.getBoard().explainHint(session.getState());
            JSONArray unlocks = new JSONArray();
            for (int u : info.getImmediateUnlocks()) unlocks.put(u);
            return new JSONObject()
                .put("id", info.getId())
                .put("unlocks", unlocks)
                .put("reason", info.getReason())
                .toString();
        } catch (Exception e) {
            return error("Hint failed");
        }
    }

    @JavascriptInterface
    public synchronized String startAdvanced(String specJson, String mode) {
        try {
            session = null;
            mechSession = null;
            if (specJson == null || specJson.length() > MAX_PAYLOAD_BYTES) {
                return error("Advanced payload too large");
            }
            JSONObject obj = new JSONObject(specJson);
            int n = obj.getInt("n");
            if (n < 2 || n > 48) {
                return error("Invalid board size");
            }
            JSONArray pathsArr = obj.getJSONArray("paths");
            if (pathsArr.length() == 0 || pathsArr.length() > 1152) {
                return error("Invalid arrow count");
            }
            List<List<Integer>> paths = new ArrayList<>(pathsArr.length());
            for (int i = 0; i < pathsArr.length(); i++) {
                JSONArray cellArr = pathsArr.getJSONArray(i);
                if (cellArr.length() < 2 || cellArr.length() > n * n) {
                    return error("Invalid path length");
                }
                List<Integer> path = new ArrayList<>(cellArr.length());
                for (int k = 0; k < cellArr.length(); k++) path.add(cellArr.getInt(k));
                paths.add(path);
            }
            List<Pair<Integer, Integer>> locks = readPairs(obj.optJSONArray("locks"));
            List<List<Integer>> links = readGroups(obj.optJSONArray("links"));
            Set<Integer> rotating = readSet(obj.optJSONArray("rotating"));
            Set<Integer> reversible = readSet(obj.optJSONArray("reversible"));
            List<Pair<Integer, Integer>> portals = readPairs(obj.optJSONArray("portals"));
            List<Pair<Integer, Integer>> gates = readPairs(obj.optJSONArray("gates"));
            Set<Integer> mask = obj.has("mask") && !obj.isNull("mask") ? readSet(obj.getJSONArray("mask")) : null;

            MechanicsSpec spec = new MechanicsSpec(n, paths, locks, links, rotating, reversible, portals, gates, mask);
            MechanicsPuzzle puzzle = new MechanicsPuzzle(spec);
            if (!"solved".equals(puzzle.solveBfs(50000).getStatus())) {
                return error("Advanced board has no verified solution");
            }
            this.mode = mode == null ? "adventure" : mode;
            boolean isUnlimited = "zen".equals(this.mode) || "flow".equals(this.mode);
            mechSession = new MechanicsSession(puzzle, isUnlimited);
            return mechSnapshot().toString();
        } catch (Exception e) {
            return error(e.getMessage() != null ? e.getMessage() : "Invalid advanced board");
        }
    }

    @JavascriptInterface
    public synchronized String moveAdvanced(long seq, String type, int id) {
        try {
            if (mechSession == null) return error("No active advanced session");
            if (type == null) return error("Invalid command type");
            MechanicsTransition tr = mechSession.dispatch(seq, type, id);
            return new JSONObject()
                .put("state", mechSnapshot())
                .put("event", tr.getEvent())
                .put("blocker", tr.getBlocker())
                .toString();
        } catch (Exception e) {
            return error(e.getMessage() != null ? e.getMessage() : "Advanced move failed");
        }
    }

    @JavascriptInterface
    public synchronized String hintAdvanced() {
        try {
            if (mechSession == null) return error("No active advanced session");
            MechanicsAction action = mechSession.hintAction();
            if (action == null) return new JSONObject().put("id", -1).put("type", "none").toString();
            return new JSONObject().put("id", action.getId()).put("type", action.getType()).toString();
        } catch (Exception e) {
            return error("Advanced hint failed");
        }
    }

    private static List<Pair<Integer, Integer>> readPairs(JSONArray arr) throws JSONException {
        List<Pair<Integer, Integer>> list = new ArrayList<>();
        if (arr == null) return list;
        for (int i = 0; i < arr.length(); i++) {
            JSONArray p = arr.getJSONArray(i);
            list.add(new Pair<>(p.getInt(0), p.getInt(1)));
        }
        return list;
    }

    private static List<List<Integer>> readGroups(JSONArray arr) throws JSONException {
        List<List<Integer>> list = new ArrayList<>();
        if (arr == null) return list;
        for (int i = 0; i < arr.length(); i++) {
            JSONArray g = arr.getJSONArray(i);
            List<Integer> row = new ArrayList<>();
            for (int k = 0; k < g.length(); k++) row.add(g.getInt(k));
            list.add(row);
        }
        return list;
    }

    private static Set<Integer> readSet(JSONArray arr) throws JSONException {
        Set<Integer> set = new HashSet<>();
        if (arr == null) return set;
        for (int i = 0; i < arr.length(); i++) set.add(arr.getInt(i));
        return set;
    }

    private JSONObject snapshot() throws JSONException {
        State state = session.getState();
        JSONArray history = new JSONArray();
        for (Attempt attempt : state.getHistory()) {
            history.put(new JSONObject().put("id", attempt.getId()).put("lives", attempt.getLives()));
        }
        return new JSONObject()
            .put("live", new JSONArray(state.getLive()))
            .put("mode", mode)
            .put("lives", state.getLives())
            .put("serial", state.getSerial())
            .put("paused", state.getPaused())
            .put("history", history);
    }

    private JSONObject mechSnapshot() throws JSONException {
        MechanicsState st = mechSession.getState();
        int total = mechSession.getPuzzle().getCount();
        JSONArray live = new JSONArray();
        JSONArray turns = new JSONArray();
        JSONArray reversed = new JSONArray();
        for (int i = 0; i < total; i++) {
            live.put(st.isLive(i));
            turns.put(st.getTurns()[i]);
            reversed.put(st.getReversed()[i]);
        }
        JSONArray history = new JSONArray();
        for (MechanicsHistoryEntry h : mechSession.historySnapshot()) {
            history.put(new JSONObject()
                .put("id", h.getAction().getId())
                .put("type", h.getAction().getType())
                .put("lives", h.getLives()));
        }
        return new JSONObject()
            .put("live", live)
            .put("turns", turns)
            .put("reversed", reversed)
            .put("mode", mode)
            .put("lives", mechSession.getLives())
            .put("serial", mechSession.getSerial())
            .put("paused", mechSession.getPaused())
            .put("history", history);
    }

    private static String error(String message) {
        try {
            return new JSONObject().put("error", message).toString();
        } catch (JSONException ignored) {
            return "{\"error\":\"Bridge error\"}";
        }
    }
}
