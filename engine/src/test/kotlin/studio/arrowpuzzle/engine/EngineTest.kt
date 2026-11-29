package studio.arrowpuzzle.engine

import com.google.gson.JsonParser
import java.io.File
import kotlin.random.Random
import org.junit.Assert.*
import org.junit.Test

class EngineTest {
    private val board = Board(5, listOf(listOf(12, 7), listOf(10, 11), listOf(16, 21, 22), listOf(4, 3)))

    @Test
    fun commandAndReplayContract() {
        val commands = listOf(
            Command(1, "attempt", 1), Command(1, "attempt", 1), Command(2, "undo"),
            Command(3, "pause"), Command(4, "attempt", 0), Command(4, "resume"), Command(5, "attempt", 0)
        )
        fun replay(): List<Transition> {
            val session = Session(board)
            return commands.map(session::dispatch)
        }
        val moves = replay()
        assertEquals(moves, replay())
        assertEquals(listOf("blocked", "ignored", "undone", "paused", "ignored", "resumed", "removed"), moves.map { it.event })
        assertEquals(0, moves.first().blocker)
        assertEquals(2, moves.first().state.lives)
        assertEquals(3, moves.last().state.lives)
        assertFalse(moves.last().state.live[0])

        val zen = Session(board, true)
        repeat(5) { zen.dispatch(Command(it + 1L, "attempt", 1)) }
        assertTrue(zen.state.history.isEmpty())

        val classic = Session(board)
        repeat(3) { classic.dispatch(Command(it + 1L, "attempt", 1)) }
        assertFalse(classic.state.playing)
        assertEquals(-1, board.hint(classic.state))
        assertEquals("undone", classic.dispatch(Command(4, "undo")).event)
        assertEquals(1, classic.state.lives)
        assertEquals("restarted", classic.dispatch(Command(5, "restart")).event)
        assertEquals(3, classic.state.lives)
    }

    @Test
    fun rejectInvalidGeometryAndDetectCycles() {
        for (path in listOf(listOf(4, 5), listOf(5), listOf(0, 1, 0), listOf(0, 5, 6, 7, 2, 1), listOf(-1, 0))) {
            assertThrows(IllegalArgumentException::class.java) { Board(5, listOf(path)) }
        }
        for (badSize in listOf(-1, 0, 1, 49, Int.MAX_VALUE)) {
            assertThrows(IllegalArgumentException::class.java) { Board(badSize, listOf(listOf(0, 1))) }
        }
        assertThrows(IllegalArgumentException::class.java) { Board(4, emptyList()) }
        assertThrows(IllegalArgumentException::class.java) { Board(5, listOf(listOf(0, 1), listOf(1, 2))) }

        val cyclic = Board(4, listOf(listOf(0, 1), listOf(3, 2)))
        assertTrue(cyclic.solution().isEmpty())
        assertTrue(cyclic.stronglyConnectedComponents().any { it.size == 2 })

        val chain = Board(6, listOf(listOf(0, 1), listOf(8, 2), listOf(10, 4)))
        assertEquals(1, chain.blocker(0, listOf(true, true, true)))
        assertEquals(2, chain.blocker(0, listOf(true, false, true)))
        assertEquals(-1, chain.blocker(0, listOf(true, false, false)))
        assertEquals(2, chain.longestChainDepth())
        val deep3 = Board(6, listOf(listOf(6, 7), listOf(14, 8), listOf(1, 2)))
        assertEquals(3, deep3.longestChainDepth())
        assertTrue(chain.verifySolution(chain.solution()))
    }

    @Test
    fun adversarialLargeBoardAndInvariants() {
        // Max supported board: 48x48 with 1,152 horizontal dominoes facing edges cleanly.
        val maxPaths = mutableListOf<List<Int>>()
        for (y in 0 until 48) {
            for (x in 0 until 48 step 2) {
                val c0 = y * 48 + x
                val c1 = c0 + 1
                // Left half faces left, right half faces right so none face inward into remaining pairs until outer clears.
                if (x < 24) maxPaths.add(listOf(c1, c0)) else maxPaths.add(listOf(c0, c1))
            }
        }
        val big = Board(48, maxPaths)
        assertEquals(1152, big.count)
        val sol = big.solution()
        assertEquals(1152, sol.size)
        assertTrue(big.verifySolution(sol))

        // Verify SpatialOccupancyIndex & IncrementalGraph parity on 1,152-arrow board
        val spatial = big.spatialIndex()
        val inc = big.incrementalGraph()
        val liveMask = MutableList(big.count) { true }
        for (i in 0 until 64) {
            val id = sol[i]
            assertEquals(big.blocker(id, liveMask), spatial.nearestBlocker(id, big.paths()[id], liveMask))
            assertTrue(inc.remove(id))
            liveMask[id] = false
        }
        assertEquals(1152 - 64, inc.solveRemaining().size)
        assertTrue(inc.undo(sol[63]))
        liveMask[sol[63]] = true
        val recov = big.incrementalGraph()
        recov.restore(liveMask)
        assertEquals(inc.legalCount, recov.legalCount)

        // Randomized 5,000 transition invariant sweep
        val rng = Random(9911)
        val session = Session(board)
        val types = arrayOf("attempt", "attempt", "attempt", "undo", "pause", "resume", "restart", "invalid")
        repeat(5000) {
            val before = session.state
            val badSeq = rng.nextInt(12) == 0
            val seq = if (badSeq) before.serial else before.serial + 1
            val cmd = Command(seq, types[rng.nextInt(types.size)], rng.nextInt(-1, board.count + 1))
            val tr = session.dispatch(cmd)
            val errs = session.checkTransitionInvariants(before, cmd, tr)
            assertTrue("Invariant violation: $errs", errs.isEmpty())
        }
    }

    @Test
    fun mechanicsRulesV2ContractsAndSolvers() {
        // Locks, links, rotating, reversible, portals, gates, masks
        val paths = listOf(listOf(10, 11), listOf(12, 7), listOf(23, 24))
        val locked = MechanicsPuzzle(MechanicsSpec(5, paths, locks = listOf(1 to 2)))
        val bfs = locked.solveBfs()
        val astar = locked.solveAStar()
        assertEquals("solved", bfs.status)
        assertEquals("solved", astar.status)
        assertEquals(bfs.actions.size, astar.actions.size)
        assertEquals(listOf(2, 1, 0), bfs.actions.map { it.id })

        // Reversible arrow flips 180 degrees to unlock key dependency
        val revSpec = MechanicsSpec(
            n = 5,
            paths = listOf(listOf(11, 12), listOf(14, 9), listOf(20, 21)),
            reversible = setOf(0),
            locks = listOf(1 to 0)
        )
        val revPuzzle = MechanicsPuzzle(revSpec)
        val revSol = revPuzzle.solveAStar()
        assertEquals("solved", revSol.status)
        val revSession = MechanicsSession(revPuzzle)
        for (a in revSol.actions) {
            val tr = revSession.dispatch(revSession.serial + 1, a.type, a.id)
            assertTrue(tr.event in listOf("removed", "reversed", "rotated"))
        }
        assertEquals(0L, revSession.state.liveMask)

        // Recoverable dead-end classification: rotating wrong way or escaping out of order vs undo
        val portalLoop = MechanicsPuzzle(MechanicsSpec(5, listOf(listOf(11, 12)), portals = listOf(13 to 10)))
        assertEquals("deadlock", portalLoop.solveBfs().status)
        val solvability = revPuzzle.analyzeSolvability()
        assertTrue(solvability.hasSolution)
        assertTrue(solvability.allReachableSolvable)
        assertFalse(solvability.truncated)
    }

    @Test
    fun truncatedSolvabilityAnalysisNeverInventsDeadEnds() {
        val spinners = MechanicsPuzzle(MechanicsSpec(6, listOf(listOf(0, 1), listOf(12, 13), listOf(24, 25)), rotating = setOf(0, 1, 2)))
        val full = spinners.analyzeSolvability(1_000_000)
        assertEquals(125, full.exploredStates)
        assertEquals(0, full.deadEndCount)
        assertFalse(full.truncated)
        assertTrue(full.allReachableSolvable)
        val cut = spinners.analyzeSolvability(40)
        assertTrue(cut.hasSolution)
        assertTrue(cut.truncated)
        assertEquals(0, cut.deadEndCount)
        assertTrue(cut.undeterminedStates > 0)
        assertFalse(cut.allReachableSolvable)
        val budget = spinners.analyzeSolvability(5)
        assertTrue(budget.truncated)
        assertEquals(0, budget.deadEndCount)
        val deadlocked = MechanicsPuzzle(MechanicsSpec(5, listOf(listOf(10, 11), listOf(12, 7), listOf(23, 24)), locks = listOf(1 to 0)))
        val dead = deadlocked.analyzeSolvability(8_000)
        assertFalse(dead.hasSolution)
        assertFalse(dead.truncated)
        assertEquals(dead.exploredStates, dead.deadEndCount)
    }

    @Test
    fun replayEveryPackagedWitnessAndHint() {
        val source = File(System.getProperty("atlas.catalog")).readText().trim()
        val levels = JsonParser.parseString(source.removePrefix("const LEVELS = ").removeSuffix(";")).asJsonArray
        assertEquals(1000, levels.size())
        for ((index, record) in levels.withIndex()) {
            val level = record.asJsonObject
            val paths = level["paths"].asJsonArray.map { cells -> cells.asJsonArray.map { it.asInt } }
            val puzzle = Board(level["n"].asInt, paths)
            val witness = level["solution"].asJsonArray.map { it.asInt }
            assertEquals("board ${index + 1}", witness, puzzle.solution())
            assertTrue("verifySolution ${index + 1}", puzzle.verifySolution(witness))
            val session = Session(puzzle)
            for (id in witness) {
                val hintId = puzzle.hint(session.state)
                assertEquals(-1, puzzle.blocker(hintId, session.state.live))
                val before = session.state
                val cmd = Command(before.serial + 1, "attempt", id)
                val tr = session.dispatch(cmd)
                assertEquals("removed", tr.event)
                assertTrue(session.checkTransitionInvariants(before, cmd, tr).isEmpty())
            }
            assertFalse(session.state.live.any { it })
            assertEquals(-1, puzzle.hint(session.state))
        }
    }

    @Test
    fun criticalPathHintPrefersChainOverSingleton() {
            val board = Board(
                6,
                listOf(
                    listOf(30, 31), // 0: isolated singleton, height = 1
                    listOf(2, 3),   // 1: blocks arrow 3, height = 2
                    listOf(8, 9),   // 2: blocks arrow 3, height = 2
                    listOf(20, 14)  // 3: blocked by both 1 and 2
                )
            )
            val session = Session(board)
            val hint = board.explainHint(session.state)
            assertEquals(1, hint.id)
    }

    @Test
    fun admissibleAStarMatchesBfsOnLinkedGroups() {
            val spec = MechanicsSpec(
                n = 6,
                paths = listOf(
                    listOf(0, 1), listOf(6, 7), listOf(12, 13), listOf(18, 19),
                    listOf(3, 2), listOf(30, 31)
                ),
                links = listOf(listOf(0, 1, 2, 3)),
                rotating = setOf(0, 4)
            )
            val puzzle = MechanicsPuzzle(spec)
            val bfs = puzzle.solveBfs(50_000)
            val astar = puzzle.solveAStar(50_000)
            assertEquals("solved", bfs.status)
            assertEquals("solved", astar.status)
            assertEquals(bfs.actions.size, astar.actions.size)
    }
}
