package studio.arrowpuzzle.engine

import kotlin.math.abs

data class MechanicsSpec(
    val n: Int,
    val paths: List<List<Int>>,
    val locks: List<Pair<Int, Int>> = emptyList(),
    val links: List<List<Int>> = emptyList(),
    val rotating: Set<Int> = emptySet(),
    val reversible: Set<Int> = emptySet(),
    val portals: List<Pair<Int, Int>> = emptyList(),
    val gates: List<Pair<Int, Int>> = emptyList(),
    val mask: Set<Int>? = null
)

data class MechanicsState(
    val liveMask: Long,
    val turns: IntArray,
    val reversed: BooleanArray
) {
    fun isLive(id: Int): Boolean = (liveMask and (1L shl id)) != 0L
    fun liveCount(total: Int): Int = java.lang.Long.bitCount(liveMask and ((1L shl total) - 1L))
    fun key(): String = buildString {
        append(liveMask)
        append('/')
        for (t in turns) append(t)
        append('/')
        for (r in reversed) append(if (r) '1' else '0')
    }

    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (other !is MechanicsState) return false
        return liveMask == other.liveMask && turns.contentEquals(other.turns) && reversed.contentEquals(other.reversed)
    }

    override fun hashCode(): Int {
        var result = liveMask.hashCode()
        result = 31 * result + turns.contentHashCode()
        result = 31 * result + reversed.contentHashCode()
        return result
    }
}

data class MechanicsAction(val type: String, val id: Int)

data class MechanicsSolveResult(
    val status: String,
    val actions: List<MechanicsAction>,
    val visited: Int
)

data class SolvabilityAnalysis(
    val hasSolution: Boolean,
    val allReachableSolvable: Boolean,
    val exploredStates: Int,
    val deadEndCount: Int,
    val recoverableViaUndoOrRestart: Boolean,
    val undeterminedStates: Int = 0,
    val truncated: Boolean = false
)

data class MechanicsHistoryEntry(
    val state: MechanicsState,
    val lives: Int,
    val action: MechanicsAction
)

data class MechanicsTransition(
    val state: MechanicsState,
    val lives: Int,
    val serial: Long,
    val paused: Boolean,
    val event: String,
    val blocker: Int = -1
)

/**
 * Rules v2 advanced mechanics kernel supporting locked, linked, rotating,
 * reversible arrows, portals, gates, and silhouette placement masks.
 */
class MechanicsPuzzle(val spec: MechanicsSpec) {
    val n = spec.n
    val count = spec.paths.size
    private val owner = IntArray(n * n) { -1 }
    private val keys = List(count) { mutableListOf<Int>() }
    private val group = Array(count) { intArrayOf(it) }
    private val portalMap = HashMap<Int, Int>()
    private val gateMap = HashMap<Int, Int>()
    private val turnable = spec.rotating.toSet()
    private val flippable = spec.reversible.toSet()

    init {
        require(n in 2..48 && count in 1..minOf(62, n * n / 2)) {
            "Mechanics puzzle supports n in 2..48 and 1..62 arrows"
        }
        for ((id, path) in spec.paths.withIndex()) {
            require(path.size in 2..n * n) { "Invalid path length" }
            for ((i, cell) in path.withIndex()) {
                require(cell in owner.indices && owner[cell] == -1) { "Invalid occupancy" }
                if (i > 0) {
                    val prev = path[i - 1]
                    val dist = abs(cell % n - prev % n) + abs(cell / n - prev / n)
                    require(dist == 1) { "Invalid segment" }
                }
                owner[cell] = id
            }
        }
        // Validate base orientation isn't trivial self-overlap unless turnable/flippable;
        // matches rules 2 semantics where static compile still forbids base self-facing rays.
        for ((id, path) in spec.paths.withIndex()) {
            val head = path.last()
            val prev = path[path.lastIndex - 1]
            val dx = head % n - prev % n
            val dy = head / n - prev / n
            var x = head % n + dx
            var y = head / n + dy
            while (x in 0 until n && y in 0 until n) {
                require(owner[y * n + x] != id) { "Arrow faces its own path" }
                x += dx
                y += dy
            }
        }
        if (spec.mask != null) {
            for (c in spec.mask) require(c in owner.indices) { "Mask cell out of bounds" }
            for (path in spec.paths) {
                for (c in path) require(c in spec.mask) { "Arrow outside silhouette mask" }
            }
        }
        val grouped = HashSet<Int>()
        for (members in spec.links) {
            require(members.size >= 2) { "Link needs at least two arrows" }
            for (id in members) {
                require(id in 0 until count && grouped.add(id)) { "Invalid or duplicate link member" }
            }
            val arr = members.toIntArray()
            for (id in members) group[id] = arr
        }
        for ((id, key) in spec.locks) {
            require(id in 0 until count && key in 0 until count) { "Invalid lock index" }
            keys[id].add(key)
        }
        for (id in turnable) require(id in 0 until count) { "Invalid rotating arrow index" }
        for (id in flippable) require(id in 0 until count) { "Invalid reversible arrow index" }
        for ((a, b) in spec.portals) {
            require(a in owner.indices && b in owner.indices && a != b) { "Invalid portal endpoints" }
            require(owner[a] == -1 && owner[b] == -1 && !portalMap.containsKey(a) && !portalMap.containsKey(b)) {
                "Portal cell occupied"
            }
            portalMap[a] = b
            portalMap[b] = a
        }
        for ((cell, key) in spec.gates) {
            require(cell in owner.indices && key in 0 until count) { "Invalid gate specification" }
            require(owner[cell] == -1 && !portalMap.containsKey(cell) && !gateMap.containsKey(cell)) {
                "Gate cell occupied"
            }
            gateMap[cell] = key
        }
    }

    fun initialState(): MechanicsState {
        val fullMask = if (count == 62) (1L shl 62) - 1L else (1L shl count) - 1L
        return MechanicsState(fullMask, IntArray(count), BooleanArray(count))
    }

    fun groupOf(id: Int): IntArray = group[id]
    fun keysOf(id: Int): List<Int> = keys[id]
    fun canRotate(id: Int): Boolean = id in turnable
    fun canReverse(id: Int): Boolean = id in flippable

    /** Returns -1 if clear, or blocker arrow ID / -2 for gate or lock or cycle. */
    fun blockerFor(state: MechanicsState, id: Int, members: IntArray = group[id]): Int {
        for (key in keys[id]) if (state.isLive(key)) return key
        val path = spec.paths[id]
        val rev = state.reversed[id]
        val head = if (rev) path.first() else path.last()
        val prev = if (rev) path[1] else path[path.lastIndex - 1]
        var dx = head % n - prev % n
        var dy = head / n - prev / n
        repeat(state.turns[id] % 4) {
            val ndx = -dy
            val ndy = dx
            dx = ndx
            dy = ndy
        }
        var cell = head
        val visited = HashSet<Int>()
        while (true) {
            val x = cell % n + dx
            val y = cell / n + dy
            if (x !in 0 until n || y !in 0 until n) return -1
            cell = y * n + x
            if (!visited.add(cell)) return -2 // Portal loop
            val occ = owner[cell]
            if (occ == id) return id
            if (occ >= 0 && state.isLive(occ) && occ !in members) return occ
            val gateKey = gateMap[cell]
            if (gateKey != null && state.isLive(gateKey)) return gateKey
            val tele = portalMap[cell]
            if (tele != null) cell = tele
        }
    }

    fun step(state: MechanicsState, action: MechanicsAction): MechanicsState? {
        val id = action.id
        if (id !in 0 until count || !state.isLive(id)) return null
        return when (action.type) {
            "rotate" -> {
                if (id !in turnable) return null
                val nextTurns = state.turns.clone()
                nextTurns[id] = (nextTurns[id] + 1) % 4
                MechanicsState(state.liveMask, nextTurns, state.reversed)
            }
            "reverse" -> {
                if (id !in flippable) return null
                val nextRev = state.reversed.clone()
                nextRev[id] = !nextRev[id]
                MechanicsState(state.liveMask, state.turns, nextRev)
            }
            "escape" -> {
                val members = group[id]
                for (m in members) if (blockerFor(state, m, members) != -1) return null
                var nextMask = state.liveMask
                val nextTurns = state.turns.clone()
                val nextRev = state.reversed.clone()
                for (m in members) {
                    nextMask = nextMask and (1L shl m).inv()
                    nextTurns[m] = 0
                    nextRev[m] = false
                }
                MechanicsState(nextMask, nextTurns, nextRev)
            }
            else -> null
        }
    }

    fun solveBfs(limit: Int = 100_000): MechanicsSolveResult {
        require(limit >= 1) { "Invalid state budget" }
        val init = initialState()
        if (init.liveMask == 0L) return MechanicsSolveResult("solved", emptyList(), 1)
        data class Node(val state: MechanicsState, val parent: Int, val action: MechanicsAction?)
        val queue = ArrayList<Node>()
        val seen = HashSet<String>()
        queue.add(Node(init, -1, null))
        seen.add(init.key())
        var cursor = 0
        while (cursor < queue.size) {
            val cur = queue[cursor]
            for (id in 0 until count) {
                if (!cur.state.isLive(id)) continue
                for (type in listOf("escape", "rotate", "reverse")) {
                    val action = MechanicsAction(type, id)
                    val next = step(cur.state, action) ?: continue
                    val k = next.key()
                    if (!seen.add(k)) continue
                    if (next.liveMask == 0L) {
                        val actions = mutableListOf(action)
                        var p = cursor
                        while (queue[p].parent >= 0) {
                            actions.add(queue[p].action!!)
                            p = queue[p].parent
                        }
                        actions.reverse()
                        if (!verifyActions(actions)) error("Witness replay failed")
                        return MechanicsSolveResult("solved", actions, seen.size)
                    }
                    if (seen.size >= limit) return MechanicsSolveResult("budget", emptyList(), seen.size)
                    queue.add(Node(next, cursor, action))
                }
            }
            cursor++
        }
        return MechanicsSolveResult("deadlock", emptyList(), seen.size)
    }

    fun solveAStar(limit: Int = 100_000): MechanicsSolveResult {
        require(limit >= 1) { "Invalid state budget" }
        val init = initialState()
        data class AStarNode(val state: MechanicsState, val g: Int, val f: Int, val parent: Int, val action: MechanicsAction?)
        val nodes = ArrayList<AStarNode>()
        val bestG = HashMap<String, Int>()
        val pq = java.util.PriorityQueue<Int>(compareBy({ nodes[it].f }, { nodes[it].g }))

        // Distinct linked-group representatives: each live group needs >= 1 escape action.
        val groupReps = IntArray(count) { id -> group[id].min() }
        val reps = groupReps.distinct().toIntArray()

        // Admissible & consistent heuristic: live linked groups + 1 if no group can escape immediately.
        fun heuristic(s: MechanicsState): Int {
            if (s.liveMask == 0L) return 0
            var groups = 0
            var anyEscape = false
            for (r in reps) {
                if (s.isLive(r)) {
                    groups++
                    if (!anyEscape) {
                        val members = group[r]
                        var ok = true
                        for (m in members) {
                            if (blockerFor(s, m, members) != -1) {
                                ok = false
                                break
                            }
                        }
                        if (ok) anyEscape = true
                    }
                }
            }
            return groups + if (anyEscape) 0 else 1
        }

        nodes.add(AStarNode(init, 0, heuristic(init), -1, null))
        bestG[init.key()] = 0
        pq.add(0)

        while (pq.isNotEmpty()) {
            val idx = pq.poll()
            val cur = nodes[idx]
            val ck = cur.state.key()
            if (cur.g > (bestG[ck] ?: Int.MAX_VALUE)) continue
            if (cur.state.liveMask == 0L) {
                val actions = mutableListOf<MechanicsAction>()
                var p = idx
                while (nodes[p].parent >= 0) {
                    actions.add(nodes[p].action!!)
                    p = nodes[p].parent
                }
                actions.reverse()
                if (!verifyActions(actions)) error("A* witness replay failed")
                return MechanicsSolveResult("solved", actions, bestG.size)
            }
            for (id in 0 until count) {
                if (!cur.state.isLive(id)) continue
                val rep = groupReps[id]
                for (type in listOf("escape", "rotate", "reverse")) {
                    if (type == "escape" && id != rep) continue
                    val action = MechanicsAction(type, id)
                    val next = step(cur.state, action) ?: continue
                    val ng = cur.g + 1
                    val nk = next.key()
                    if (ng < (bestG[nk] ?: Int.MAX_VALUE)) {
                        if (!bestG.containsKey(nk) && bestG.size >= limit) {
                            return MechanicsSolveResult("budget", emptyList(), bestG.size)
                        }
                        bestG[nk] = ng
                        val nextIdx = nodes.size
                        nodes.add(AStarNode(next, ng, ng + heuristic(next), idx, action))
                        pq.add(nextIdx)
                    }
                }
            }
        }
        return MechanicsSolveResult("deadlock", emptyList(), bestG.size)
    }

    fun verifyActions(actions: List<MechanicsAction>): Boolean {
        var cur = initialState()
        for (a in actions) {
            cur = step(cur, a) ?: return false
        }
        return cur.liveMask == 0L
    }

    /**
     * Distinguishes solvable puzzles from all-reachable-solvable and recoverable dead ends.
     * deadEndCount counts only proven dead ends; states that can reach an unexpanded frontier
     * after [stateLimit] cuts the search are reported as undeterminedStates with truncated = true.
     */
    fun analyzeSolvability(stateLimit: Int = 5_000): SolvabilityAnalysis {
        val init = initialState()
        val bfs = solveBfs(stateLimit)
        if (bfs.status == "deadlock") {
            return SolvabilityAnalysis(false, false, bfs.visited, bfs.visited, false, 0, false)
        }
        if (bfs.status != "solved") {
            return SolvabilityAnalysis(false, false, bfs.visited, 0, false, bfs.visited, true)
        }
        val rev = HashMap<String, MutableList<String>>()
        val states = HashMap<String, MechanicsState>()
        val expanded = HashSet<String>()
        val initKey = init.key()
        states[initKey] = init
        val queue = ArrayDeque<String>()
        queue.add(initKey)
        while (queue.isNotEmpty()) {
            val k = queue.removeFirst()
            val s = states[k]!!
            var complete = true
            if (s.liveMask != 0L) {
                for (id in 0 until count) {
                    if (!s.isLive(id)) continue
                    for (type in listOf("escape", "rotate", "reverse")) {
                        val ns = step(s, MechanicsAction(type, id)) ?: continue
                        val nk = ns.key()
                        if (!states.containsKey(nk)) {
                            if (states.size >= stateLimit) {
                                complete = false
                                continue
                            }
                            states[nk] = ns
                            queue.add(nk)
                        }
                        rev.getOrPut(nk) { mutableListOf() }.add(k)
                    }
                }
            }
            if (complete) expanded.add(k)
        }
        fun reverseClosure(seeds: List<String>): HashSet<String> {
            val seen = HashSet(seeds)
            val revQ = ArrayDeque(seeds)
            while (revQ.isNotEmpty()) {
                val v = revQ.removeFirst()
                for (u in rev[v].orEmpty()) {
                    if (seen.add(u)) revQ.add(u)
                }
            }
            return seen
        }
        val canWin = reverseClosure(states.filterValues { it.liveMask == 0L }.keys.toList())
        val mayWin = reverseClosure(states.keys.filter { it !in expanded })
        var deadEnds = 0
        var undetermined = 0
        for (k in states.keys) {
            if (k in canWin) continue
            if (k in mayWin) undetermined++ else deadEnds++
        }
        val truncated = expanded.size < states.size
        return SolvabilityAnalysis(
            hasSolution = true,
            allReachableSolvable = !truncated && deadEnds == 0,
            exploredStates = states.size,
            deadEndCount = deadEnds,
            recoverableViaUndoOrRestart = deadEnds > 0,
            undeterminedStates = undetermined,
            truncated = truncated
        )
    }
}

class MechanicsSession(val puzzle: MechanicsPuzzle, private val unlimited: Boolean = false) {
    var state = puzzle.initialState()
        private set
    var lives = 3
        private set
    var serial = 0L
        private set
    var paused = false
        private set
    private val history = ArrayList<MechanicsHistoryEntry>()

    val playing get() = lives > 0 && !paused && state.liveMask != 0L

    fun historySnapshot(): List<MechanicsHistoryEntry> = history.toList()

    fun dispatch(seq: Long, type: String, id: Int = -1): MechanicsTransition {
        if (seq != serial + 1 || seq <= 0) {
            return MechanicsTransition(state, lives, serial, paused, "ignored")
        }
        var blocker = -1
        var event = type
        when (type) {
            "restart" -> {
                state = puzzle.initialState()
                lives = 3
                paused = false
                history.clear()
                event = "restarted"
            }
            "pause" -> {
                if (!playing) return MechanicsTransition(state, lives, serial, paused, "ignored")
                paused = true
                event = "paused"
            }
            "resume" -> {
                if (!paused) return MechanicsTransition(state, lives, serial, paused, "ignored")
                paused = false
                event = "resumed"
            }
            "undo" -> {
                if (paused || history.isEmpty()) {
                    return MechanicsTransition(state, lives, serial, paused, "ignored")
                }
                val last = history.removeAt(history.lastIndex)
                state = last.state
                lives = last.lives
                event = "undone"
            }
            "rotate", "reverse" -> {
                if (!playing) return MechanicsTransition(state, lives, serial, paused, "ignored")
                val next = puzzle.step(state, MechanicsAction(type, id))
                    ?: return MechanicsTransition(state, lives, serial, paused, "ignored")
                history.add(MechanicsHistoryEntry(state, lives, MechanicsAction(type, id)))
                state = next
                event = if (type == "rotate") "rotated" else "reversed"
            }
            "attempt", "escape" -> {
                if (!playing || id !in 0 until puzzle.count || !state.isLive(id)) {
                    return MechanicsTransition(state, lives, serial, paused, "ignored")
                }
                val next = puzzle.step(state, MechanicsAction("escape", id))
                if (next != null) {
                    history.add(MechanicsHistoryEntry(state, lives, MechanicsAction("escape", id)))
                    state = next
                    event = "removed"
                } else {
                    blocker = puzzle.blockerFor(state, id)
                    event = "blocked"
                    if (!unlimited) {
                        history.add(MechanicsHistoryEntry(state, lives, MechanicsAction("blocked", id)))
                        lives = (lives - 1).coerceAtLeast(0)
                    }
                }
            }
            else -> return MechanicsTransition(state, lives, serial, paused, "ignored")
        }
        serial = seq
        return MechanicsTransition(state, lives, serial, paused, event, blocker)
    }

    fun hintAction(): MechanicsAction? {
        if (!playing) return null
        // Try immediate clear escape first, then fast bounded BFS from current state.
        for (id in 0 until puzzle.count) {
            if (state.isLive(id) && puzzle.step(state, MechanicsAction("escape", id)) != null) {
                return MechanicsAction("escape", id)
            }
        }
        // Check 1-step rotate or reverse to enable an escape, or run small BFS from current state.
        val tempVisited = HashSet<String>()
        data class Node(val st: MechanicsState, val first: MechanicsAction)
        val q = ArrayDeque<Node>()
        tempVisited.add(state.key())
        for (id in 0 until puzzle.count) {
            if (!state.isLive(id)) continue
            for (t in listOf("rotate", "reverse", "escape")) {
                val a = MechanicsAction(t, id)
                val ns = puzzle.step(state, a) ?: continue
                if (ns.liveMask == 0L) return a
                if (tempVisited.add(ns.key())) q.add(Node(ns, a))
            }
        }
        while (q.isNotEmpty() && tempVisited.size < 4000) {
            val cur = q.removeFirst()
            for (id in 0 until puzzle.count) {
                if (!cur.st.isLive(id)) continue
                for (t in listOf("escape", "rotate", "reverse")) {
                    val ns = puzzle.step(cur.st, MechanicsAction(t, id)) ?: continue
                    if (ns.liveMask == 0L) return cur.first
                    if (tempVisited.add(ns.key())) q.add(Node(ns, cur.first))
                }
            }
        }
        return null
    }
}
