package studio.arrowpuzzle.engine

import com.google.gson.JsonParser
import org.junit.Assert.*
import org.junit.Test

class SeedParityTest {
    @Test fun replayGeneratedBoardsThroughAndroidRules() {
        val generator = ProcessBuilder("node","tools/witness-stream.cjs")
            .redirectError(ProcessBuilder.Redirect.INHERIT).start()
        var seeds = 0
        var solved = 0
        try {
            generator.inputStream.bufferedReader().useLines { lines ->
                for (line in lines) {
                    val row = JsonParser.parseString(line).asJsonArray
                    assertEquals(++seeds,row[0].asInt)
                    if (row.size() == 1) continue
                    val paths = row[2].asJsonArray.map { p -> p.asJsonArray.map { it.asInt } }
                    val board = Board(row[1].asInt,paths)
                    val witness = row[3].asJsonArray.map { it.asInt }
                    assertEquals("Seed "+seeds,witness,board.solution())
                    val game = Session(board)
                    for (id in witness) {
                        assertEquals("removed",game.dispatch(Command(game.state.serial+1,"attempt",id)).event)
                    }
                    assertFalse(game.state.live.any { it })
                    solved++
                }
            }
            assertEquals(0,generator.waitFor())
            assertEquals(100000,seeds)
            assertEquals(99999,solved)
        } finally {
            generator.destroy()
        }
    }
}
