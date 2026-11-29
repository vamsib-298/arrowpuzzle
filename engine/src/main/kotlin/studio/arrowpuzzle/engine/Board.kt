package studio.arrowpuzzle.engine

import kotlin.math.abs

data class HintExplanation(
    val id: Int,
    val immediateUnlocks: List<Int>,
    val reason: String
)

/** Coordinates use row-major cells and paths run from tail to head. */
class Board(val size: Int, paths: List<List<Int>>) {
    val count = paths.size
    private val storedPaths: List<List<Int>>
    private val blockers: List<List<Int>>
    private val dependents: List<List<Int>>

    init {
        require(size in 2..48 && count in 1..size * size / 2) {
            "Unsupported board dimensions or arrow count"
        }
        val owner = IntArray(size * size) { -1 }
        val normalized = ArrayList<List<Int>>(count)
        for ((id, path) in paths.withIndex()) {
            require(path.size in 2..size * size) { "Invalid arrow path length" }
            for ((i, cell) in path.withIndex()) {
                require(cell in owner.indices && owner[cell] == -1) { "Invalid occupancy" }
                if (i > 0) {
                    val prev = path[i - 1]
                    val distance = abs(cell % size - prev % size) + abs(cell / size - prev / size)
                    require(distance == 1) { "Invalid segment" }
                }
                owner[cell] = id
            }
            normalized.add(path.toList())
        }
        storedPaths = normalized.toList()
        blockers = storedPaths.mapIndexed { id, path ->
            val head = path.last()
            val previous = path[path.lastIndex - 1]
            val dx = head % size - previous % size
            val dy = head / size - previous / size
            var x = head % size + dx
            var y = head / size + dy
            val ordered = linkedSetOf<Int>()
            while (x in 0 until size && y in 0 until size) {
                val occupant = owner[y * size + x]
                require(occupant != id) { "Arrow faces itself" }
                if (occupant >= 0) ordered.add(occupant)
                x += dx
                y += dy
            }
            ordered.toList()
        }
        val outgoing = List(count) { mutableListOf<Int>() }
        blockers.forEachIndexed { arrow, obstacles -> obstacles.forEach { outgoing[it].add(arrow) } }
        dependents = outgoing.map { it.toList() }
    }

    fun paths(): List<List<Int>> = storedPaths
    fun blockersOf(id: Int): List<Int> = blockers[id]
    fun dependentsOf(id: Int): List<Int> = dependents[id]

    /** Returns the nearest live blocker, or -1 for a clear exit. */
    fun blocker(id: Int, live: List<Boolean>): Int {
        if (id !in 0 until count || live.size != count) return -1
        return blockers[id].firstOrNull { live[it] } ?: -1
    }

    /** Independent coordinate-oracle blocker lookup without using precomputed rays or occupancy matrix. */
    fun referenceBlocker(id: Int, live: List<Boolean>): Int {
        if (id !in 0 until count || live.size != count || !live[id]) return -1
        val path = storedPaths[id]
        val head = path.last()
        val prev = path[path.lastIndex - 1]
        val hx = head % size
        val hy = head / size
        val dx = hx - prev % size
        val dy = hy - prev / size
        var best = Int.MAX_VALUE
        var found = -1
        for (other in 0 until count) {
            if (other == id || !live[other]) continue
            for (cell in storedPaths[other]) {
                val x = cell % size - hx
                val y = cell / size - hy
                val forward = x * dx + y * dy
                if (x * dy == y * dx && forward > 0 && forward < best) {
                    best = forward
                    found = other
                }
            }
        }
        return found
    }

    /** A partial order shorter than count is a deadlock certificate. */
    fun solution(): List<Int> {
        val pending = IntArray(count) { blockers[it].size }
        val order = ArrayList<Int>(count)
        for (id in pending.indices) if (pending[id] == 0) order.add(id)
        var cursor = 0
        while (cursor < order.size) {
            for (next in dependents[order[cursor++]]) if (--pending[next] == 0) order.add(next)
        }
        return order
    }

    /** Longest dependency chain depth in the DAG, or 0 if cyclic. */
    fun longestChainDepth(): Int {
        val pending = IntArray(count) { blockers[it].size }
        val depth = IntArray(count) { 1 }
        val queue = ArrayList<Int>(count)
        for (id in pending.indices) if (pending[id] == 0) queue.add(id)
        var cursor = 0
        while (cursor < queue.size) {
            val id = queue[cursor++]
            for (next in dependents[id]) {
                if (depth[id] + 1 > depth[next]) depth[next] = depth[id] + 1
                if (--pending[next] == 0) queue.add(next)
            }
        }
        return if (queue.size == count) depth.maxOrNull() ?: 0 else 0
    }

    /** Undirected dependency components (islands). */
    fun connectedComponents(): List<List<Int>> {
        val seen = BooleanArray(count)
        val components = mutableListOf<List<Int>>()
        for (root in 0 until count) {
            if (seen[root]) continue
            val group = mutableListOf<Int>()
            val queue = ArrayDeque<Int>()
            seen[root] = true
            queue.add(root)
            while (queue.isNotEmpty()) {
                val v = queue.removeFirst()
                group.add(v)
                for (w in blockers[v]) if (!seen[w]) { seen[w] = true; queue.add(w) }
                for (w in dependents[v]) if (!seen[w]) { seen[w] = true; queue.add(w) }
            }
            components.add(group)
        }
        return components
    }

    /** Tarjan strongly connected components for deadlock cycle diagnosis. */
    fun stronglyConnectedComponents(): List<List<Int>> {
        var seq = 0
        val index = IntArray(count) { -1 }
        val low = IntArray(count)
        val onStack = BooleanArray(count)
        val stack = ArrayDeque<Int>()
        val groups = mutableListOf<List<Int>>()

        fun visit(v: Int) {
            index[v] = seq
            low[v] = seq++
            stack.addLast(v)
            onStack[v] = true
            for (w in dependents[v]) {
                if (index[w] == -1) {
                    visit(w)
                    low[v] = minOf(low[v], low[w])
                } else if (onStack[w]) {
                    low[v] = minOf(low[v], index[w])
                }
            }
            if (low[v] == index[v]) {
                val group = mutableListOf<Int>()
                while (true) {
                    val w = stack.removeLast()
                    onStack[w] = false
                    group.add(w)
                    if (w == v) break
                }
                groups.add(group)
            }
        }

        for (v in 0 until count) if (index[v] == -1) visit(v)
        return groups
    }

    /** Independently replays a candidate removal order using the coordinate oracle. */
    fun verifySolution(order: List<Int>): Boolean {
        if (order.size != count) return false
        val live = BooleanArray(count) { true }.toMutableList()
        for (id in order) {
            if (id !in 0 until count || !live[id]) return false
            if (referenceBlocker(id, live) != -1) return false
            live[id] = false
        }
        return live.none { it }
    }

    fun hint(state: State): Int = explainHint(state).id

    fun explainHint(state: State): HintExplanation {
        if (!state.playing || state.live.size != count) {
            return HintExplanation(-1, emptyList(), "No active move available.")
        }
        val legal = state.live.indices.filter { state.live[it] && blocker(it, state.live) == -1 }
        if (legal.isEmpty()) {
            return HintExplanation(-1, emptyList(), "No clear arrow remains.")
        }
        // Compute longest remaining directed dependent chain height per live arrow in O(A + E).
        val indeg = IntArray(count)
        for (u in 0 until count) {
            if (!state.live[u]) continue
            for (v in dependents[u]) if (state.live[v]) indeg[v]++
        }
        val topo = IntArray(count)
        var tail = 0
        for (u in 0 until count) if (state.live[u] && indeg[u] == 0) topo[tail++] = u
        var head = 0
        while (head < tail) {
            val u = topo[head++]
            for (v in dependents[u]) if (state.live[v] && --indeg[v] == 0) topo[tail++] = v
        }
        val remHeight = IntArray(count)
        for (i in tail - 1 downTo 0) {
            val u = topo[i]
            var h = 1
            for (v in dependents[u]) if (state.live[v] && remHeight[v] + 1 > h) h = remHeight[v] + 1
            remHeight[u] = h
        }

        var bestId = -1
        var bestUnlocks: List<Int> = emptyList()
        var bestScore = -1
        var bestHeight = -1
        for (id in legal) {
            val unlocks = dependents[id].filter { next ->
                state.live[next] && blockers[next].all { it == id || !state.live[it] }
            }
            val h = remHeight[id]
            if (unlocks.size > bestScore || (unlocks.size == bestScore && h > bestHeight)) {
                bestScore = unlocks.size
                bestHeight = h
                bestId = id
                bestUnlocks = unlocks
            }
        }
        val reason = if (bestUnlocks.isNotEmpty()) {
            "Removing arrow ${bestId + 1} clears the exit for arrow ${bestUnlocks.first() + 1}."
        } else {
            "Arrow ${bestId + 1} has an unobstructed path to the board edge."
        }
        return HintExplanation(bestId, bestUnlocks, reason)
    }

    /** Verifies structural and live-state mathematical invariants. */
    fun checkInvariants(state: State): List<String> {
        val errors = mutableListOf<String>()
        if (state.live.size != count) errors.add("Live mask size mismatch")
        if (state.lives < 0) errors.add("Negative lives: ${state.lives}")
        if (state.serial < 0) errors.add("Negative serial: ${state.serial}")
        if (errors.isNotEmpty()) return errors

        val seenCells = HashSet<Int>()
        for (id in 0 until count) {
            if (!state.live[id]) continue
            for (cell in storedPaths[id]) {
                if (!seenCells.add(cell)) errors.add("Overlapping live cell $cell on arrow $id")
            }
            val fastBlocker = blocker(id, state.live)
            val oracleBlocker = referenceBlocker(id, state.live)
            if (fastBlocker != oracleBlocker) {
                errors.add("Blocker mismatch on arrow $id: fast=$fastBlocker oracle=$oracleBlocker")
            }
        }
        return errors
    }

    /** Row & column spatial index for binary-search blocker verification without full empty-cell scanning. */
    class SpatialOccupancyIndex(val size: Int, paths: List<List<Int>>) {
        data class Entry(val pos: Int, val id: Int) : Comparable<Entry> {
            override fun compareTo(other: Entry): Int = pos.compareTo(other.pos)
        }
        private val rows = Array(size) { mutableListOf<Entry>() }
        private val cols = Array(size) { mutableListOf<Entry>() }

        init {
            paths.forEachIndexed { id, path ->
                for (c in path) {
                    val x = c % size
                    val y = c / size
                    rows[y].add(Entry(x, id))
                    cols[x].add(Entry(y, id))
                }
            }
            for (i in 0 until size) {
                rows[i].sort()
                cols[i].sort()
            }
        }

        private fun lowerBound(list: List<Entry>, target: Int): Int {
            var lo = 0
            var hi = list.size
            while (lo < hi) {
                val mid = (lo + hi) ushr 1
                if (list[mid].pos < target) lo = mid + 1 else hi = mid
            }
            return lo
        }

        fun nearestBlocker(id: Int, path: List<Int>, live: List<Boolean>): Int {
            val head = path.last()
            val prev = path[path.lastIndex - 1]
            val hx = head % size
            val hy = head / size
            val dx = hx - prev % size
            val dy = hy - prev / size
            val list = if (dy == 0) rows[hy] else cols[hx]
            val origin = if (dy == 0) hx else hy
            val step = if (dy == 0) dx else dy
            if (step > 0) {
                for (i in lowerBound(list, origin + 1) until list.size) {
                    val cid = list[i].id
                    if (cid != id && live[cid]) return cid
                }
            } else {
                for (i in (lowerBound(list, origin) - 1) downTo 0) {
                    val cid = list[i].id
                    if (cid != id && live[cid]) return cid
                }
            }
            return -1
        }
    }

    fun spatialIndex(): SpatialOccupancyIndex = SpatialOccupancyIndex(size, storedPaths)

    /** O(deg(v)) ring-buffer incremental dependency graph for Classic rules=1 sessions. */
    class IncrementalGraph(private val board: Board) {
        private val pending = IntArray(board.count) { board.blockers[it].size }
        private val live = BooleanArray(board.count) { true }
        private val queue = IntArray(board.count)
        private val scratchPending = IntArray(board.count)
        var legalCount: Int = pending.count { it == 0 }
            private set

        fun remove(id: Int): Boolean {
            if (id !in 0 until board.count || !live[id] || pending[id] != 0) return false
            live[id] = false
            legalCount--
            for (dep in board.dependents[id]) {
                if (--pending[dep] == 0 && live[dep]) legalCount++
            }
            return true
        }

        fun undo(id: Int): Boolean {
            if (id !in 0 until board.count || live[id]) return false
            live[id] = true
            if (pending[id] == 0) legalCount++
            for (dep in board.dependents[id]) {
                if (live[dep] && pending[dep] == 0) legalCount--
                pending[dep]++
            }
            return true
        }

        fun restore(liveMask: List<Boolean>) {
            require(liveMask.size == board.count)
            legalCount = 0
            for (i in 0 until board.count) {
                live[i] = liveMask[i]
                pending[i] = 0
            }
            for (i in 0 until board.count) {
                if (!live[i]) continue
                var rem = 0
                for (b in board.blockers[i]) if (live[b]) rem++
                pending[i] = rem
                if (rem == 0) legalCount++
            }
        }

        fun solveRemaining(): List<Int> {
            pending.copyInto(scratchPending)
            var head = 0
            var tail = 0
            var alive = 0
            for (i in 0 until board.count) {
                if (live[i]) {
                    alive++
                    if (scratchPending[i] == 0) queue[tail++] = i
                }
            }
            val out = ArrayList<Int>(alive)
            while (head < tail) {
                val cur = queue[head++]
                out.add(cur)
                for (dep in board.dependents[cur]) {
                    if (live[dep] && --scratchPending[dep] == 0) queue[tail++] = dep
                }
            }
            return if (tail == alive) out else emptyList()
        }
    }

    fun incrementalGraph(): IncrementalGraph = IncrementalGraph(this)
}
