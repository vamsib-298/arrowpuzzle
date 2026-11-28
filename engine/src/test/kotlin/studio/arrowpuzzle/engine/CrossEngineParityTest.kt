package studio.arrowpuzzle.engine

import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import java.io.BufferedReader
import java.io.BufferedWriter
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import kotlin.random.Random
import org.junit.Assert.*
import org.junit.Test

class CrossEngineParityTest {
    @Test
    fun differentialParityRules1AndRules2AndInvalidPayloads() {
        val oraclePath = listOf("tools/js-oracle.cjs", "../tools/js-oracle.cjs").first { java.io.File(it).exists() }
        val proc = ProcessBuilder("node", oraclePath)
            .redirectError(ProcessBuilder.Redirect.INHERIT)
            .start()
        val writer = BufferedWriter(OutputStreamWriter(proc.outputStream))
        val reader = BufferedReader(InputStreamReader(proc.inputStream))

        var r1Boards = 0
        var r1Commands = 0
        var r2Boards = 0
        var r2Commands = 0

        try {
            fun callJs(req: JsonObject): JsonObject {
                writer.write(req.toString())
                writer.newLine()
                writer.flush()
                val line = reader.readLine() ?: error("JS oracle exited unexpectedly")
                val obj = JsonParser.parseString(line).asJsonObject
                assertFalse("Oracle error: $obj", obj.has("error"))
                return obj
            }

            // 1. Differential Rules 1 fuzzing across 200 generated boards x 16 random commands (Classic / Zen / Flow)
            val rng = Random(20261128)
            val modes = listOf("classic", "zen", "flow")
            val tpls = listOf("balanced", "cascade", "gateway", "knot", "maze")
            var seed = 50000
            while (r1Boards < 200) {
                seed++
                val n = 4 + (r1Boards % 9) // 4..12
                val count = minOf((n * n) / 3, 4 + (r1Boards % 12))
                val mode = modes[r1Boards % modes.size]
                val cmdList = JsonArray()
                var expectedSerial = 0L
                val actionCount = 18
                for (s in 0 until actionCount) {
                    val cmd = JsonObject()
                    // Include stale seq (~10%), out-of-range seq (~6%), undo/pause/resume/restart/attempt & bad id (~10%)
                    val badSeqRoll = rng.nextInt(15)
                    val seq = when (badSeqRoll) {
                        0 -> expectedSerial
                        1 -> expectedSerial + 2
                        else -> ++expectedSerial
                    }
                    val type = when (rng.nextInt(12)) {
                        0 -> "undo"
                        1 -> "pause"
                        2 -> "resume"
                        3 -> "restart"
                        4 -> if (rng.nextBoolean()) "attempt" else "bogus_op"
                        else -> "attempt"
                    }
                    val id = if (rng.nextInt(10) == 0) rng.nextInt(-2, count + 2) else rng.nextInt(count)
                    cmd.addProperty("seq", seq)
                    cmd.addProperty("type", type)
                    cmd.addProperty("id", id)
                    cmdList.add(cmd)
                }

                val req = JsonObject().apply {
                    addProperty("op", "r1_session")
                    addProperty("seed", seed)
                    addProperty("n", n)
                    addProperty("count", count)
                    addProperty("mode", mode)
                    addProperty("template", tpls[r1Boards % tpls.size])
                    add("commands", cmdList)
                }
                val jsRes = callJs(req)
                if (jsRes.has("skipped")) continue
                r1Boards++

                val paths = jsRes.getAsJsonArray("paths").map { arr -> arr.asJsonArray.map { it.asInt } }
                val ktBoard = Board(jsRes.get("n").asInt, paths)
                val jsSol = jsRes.getAsJsonArray("solution").map { it.asInt }
                assertEquals("Solution order parity seed=$seed", jsSol, ktBoard.solution())
                assertEquals("Depth parity seed=$seed", jsRes.get("depth").asInt, ktBoard.longestChainDepth())

                val ktSess = Session(ktBoard, mode == "zen" || mode == "flow")
                val jsSteps = jsRes.getAsJsonArray("steps")
                for (i in 0 until actionCount) {
                    val cmdJson = cmdList[i].asJsonObject
                    val tr = ktSess.dispatch(Command(cmdJson.get("seq").asLong, cmdJson.get("type").asString, cmdJson.get("id").asInt))
                    val jStep = jsSteps[i].asJsonObject
                    assertEquals("Event mismatch b=$r1Boards step=$i", jStep.get("event").asString, tr.event)
                    assertEquals("Blocker mismatch b=$r1Boards step=$i", jStep.get("blocker").asInt, tr.blocker)
                    assertEquals("Serial mismatch b=$r1Boards step=$i", jStep.get("serial").asLong, tr.state.serial)
                    assertEquals("Lives mismatch b=$r1Boards step=$i", jStep.get("lives").asInt, tr.state.lives)
                    assertEquals("Paused mismatch b=$r1Boards step=$i", jStep.get("paused").asBoolean, tr.state.paused)
                    assertEquals("Live array mismatch b=$r1Boards step=$i", jStep.getAsJsonArray("live").map { it.asBoolean }, tr.state.live)
                    assertEquals("History len mismatch b=$r1Boards step=$i", jStep.get("historyLen").asInt, tr.state.history.size)
                    assertEquals("Hint mismatch b=$r1Boards step=$i", jStep.get("hint").asInt, ktBoard.hint(tr.state))
                    r1Commands++
                }
            }

            // 2. Differential Rules 2 parity across Locks, Links, Rotating, Reversible, Portals, Gates, Masks + Flow/Zen/Classic
            val r2Cases = listOf(
                MechanicsSpec(5, listOf(listOf(10, 11), listOf(12, 7), listOf(23, 24)), locks = listOf(1 to 2)),
                MechanicsSpec(5, listOf(listOf(10, 11), listOf(12, 7), listOf(23, 24)), links = listOf(listOf(0, 2))),
                MechanicsSpec(5, listOf(listOf(10, 11), listOf(12, 7), listOf(23, 24)), rotating = setOf(0), locks = listOf(1 to 0)),
                MechanicsSpec(5, listOf(listOf(11, 12), listOf(14, 9), listOf(20, 21)), reversible = setOf(0), locks = listOf(1 to 0)),
                MechanicsSpec(5, listOf(listOf(10, 11), listOf(23, 24)), portals = listOf(12 to 22), gates = listOf(20 to 1)),
                MechanicsSpec(6, listOf(listOf(6, 7), listOf(14, 8), listOf(26, 27), listOf(30, 31)), rotating = setOf(0), reversible = setOf(2), locks = listOf(1 to 0), gates = listOf(28 to 1)),
                MechanicsSpec(5, listOf(listOf(10, 11), listOf(12, 7), listOf(23, 24)), mask = setOf(10, 11, 12, 7, 23, 24)),
                MechanicsSpec(5, listOf(listOf(11, 12)), portals = listOf(13 to 10)) // Deadlocked portal loop
            )
            val r2Types = listOf("attempt", "rotate", "reverse", "undo", "pause", "resume", "restart")
            for ((idx, spec) in r2Cases.withIndex()) {
                for (mode in listOf("adventure", "zen", "flow")) {
                    val specJson = JsonObject().apply {
                        addProperty("rules", 2)
                        addProperty("n", spec.n)
                        add("paths", JsonArray().apply { spec.paths.forEach { p -> add(JsonArray().apply { p.forEach { add(it) } }) } })
                        add("locks", JsonArray().apply { spec.locks.forEach { (a, b) -> add(JsonArray().apply { add(a); add(b) }) } })
                        add("links", JsonArray().apply { spec.links.forEach { g -> add(JsonArray().apply { g.forEach { add(it) } }) } })
                        add("rotating", JsonArray().apply { spec.rotating.forEach { add(it) } })
                        add("reversible", JsonArray().apply { spec.reversible.forEach { add(it) } })
                        add("portals", JsonArray().apply { spec.portals.forEach { (a, b) -> add(JsonArray().apply { add(a); add(b) }) } })
                        add("gates", JsonArray().apply { spec.gates.forEach { (c, k) -> add(JsonArray().apply { add(c); add(k) }) } })
                        if (spec.mask != null) add("mask", JsonArray().apply { spec.mask!!.forEach { add(it) } })
                    }
                    val cmdList = JsonArray()
                    for (step in 1..20) {
                        val c = JsonObject()
                        c.addProperty("seq", if (rng.nextInt(12) == 0) 999L else step.toLong())
                        c.addProperty("type", if (step == 12) "pause" else if (step == 13) "resume" else r2Types[rng.nextInt(r2Types.size)])
                        c.addProperty("id", rng.nextInt(spec.paths.size))
                        cmdList.add(c)
                    }
                    val jsRes = callJs(JsonObject().apply {
                        addProperty("op", "r2_session")
                        add("spec", specJson)
                        addProperty("mode", mode)
                        add("commands", cmdList)
                    })
                    r2Boards++
                    val ktPuzzle = MechanicsPuzzle(spec)
                    assertEquals("Rules2 A* status parity case=$idx", jsRes.get("solveStatus").asString, ktPuzzle.solveAStar().status)
                    val ktSess = MechanicsSession(ktPuzzle, mode == "zen" || mode == "flow")
                    val jsSteps = jsRes.getAsJsonArray("steps")
                    for (i in 0 until cmdList.size()) {
                        val cmdJson = cmdList[i].asJsonObject
                        val tr = ktSess.dispatch(cmdJson.get("seq").asLong, cmdJson.get("type").asString, cmdJson.get("id").asInt)
                        val jStep = jsSteps[i].asJsonObject
                        assertEquals("R2 event mismatch case=$idx mode=$mode i=$i", jStep.get("event").asString, tr.event)
                        assertEquals("R2 serial mismatch case=$idx mode=$mode i=$i", jStep.get("serial").asLong, tr.serial)
                        assertEquals("R2 lives mismatch case=$idx mode=$mode i=$i", jStep.get("lives").asInt, tr.lives)
                        assertEquals("R2 paused mismatch case=$idx mode=$mode i=$i", jStep.get("paused").asBoolean, tr.paused)
                        assertEquals("R2 turns mismatch case=$idx mode=$mode i=$i", jStep.getAsJsonArray("turns").map { it.asInt }, tr.state.turns.toList())
                        assertEquals("R2 reversed mismatch case=$idx mode=$mode i=$i", jStep.getAsJsonArray("reversed").map { it.asBoolean }, tr.state.reversed.toList())
                        assertEquals("R2 live mismatch case=$idx mode=$mode i=$i", (0 until spec.paths.size).map { b -> (tr.state.liveMask and (1L shl b)) != 0L }, jStep.getAsJsonArray("live").map { it.asBoolean })
                        assertEquals("R2 historyLen mismatch case=$idx mode=$mode i=$i", jStep.get("historyLen").asInt, ktSess.historySnapshot().size)
                        val ktHint = ktSess.hintAction()
                        val jsHint = jStep.getAsJsonObject("hint")
                        if (ktHint == null) {
                            assertTrue("R2 hint null mismatch", jsHint == null || jsHint.get("id").asInt == -1)
                        } else {
                            assertEquals("R2 hint id mismatch", jsHint.get("id").asInt, ktHint.id)
                            assertEquals("R2 hint type mismatch", jsHint.get("type").asString, ktHint.type)
                        }
                        r2Commands++
                    }
                }
            }

            // 3. Invalid payload rejection parity
            val badBoards = listOf(
                Pair(1, listOf(listOf(0, 1))),
                Pair(49, listOf(listOf(0, 1))),
                Pair(5, listOf(listOf(0, 1), listOf(1, 2))),
                Pair(5, listOf(listOf(0, 2))) // Diagonal jump
            )
            for ((sz, ps) in badBoards) {
                val res = callJs(JsonObject().apply {
                    addProperty("op", "validate_invalid")
                    addProperty("rules", 1)
                    addProperty("n", sz)
                    add("paths", JsonArray().apply { ps.forEach { p -> add(JsonArray().apply { p.forEach { add(it) } }) } })
                })
                assertTrue(res.get("rejected").asBoolean)
                var ktRejected = false
                try { Board(sz, ps) } catch (_: Exception) { ktRejected = true }
                assertTrue("Kotlin must reject invalid n=$sz paths=$ps", ktRejected)
            }

            assertTrue("Expected >=200 R1 boards and >=2000 R1 cmds", r1Boards >= 200 && r1Commands >= 3000)
            assertTrue("Expected >=24 R2 sessions", r2Boards >= 24 && r2Commands >= 400)
            println("CROSS_ENGINE_PARITY_PASS r1Boards=$r1Boards r1Commands=$r1Commands r2Boards=$r2Boards r2Commands=$r2Commands")
        } finally {
            writer.close()
            proc.waitFor()
            proc.destroy()
        }
    }
}
