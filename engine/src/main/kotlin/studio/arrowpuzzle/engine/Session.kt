package studio.arrowpuzzle.engine

data class Attempt(val id: Int, val lives: Int)

data class State(
    val live: List<Boolean>,
    val lives: Int = 3,
    val paused: Boolean = false,
    val serial: Long = 0,
    val history: List<Attempt> = emptyList()
) {
    val playing get() = lives > 0 && !paused && live.any { it }
    val won get() = live.none { it }
    val lost get() = lives <= 0 && live.any { it }
}

data class Command(val seq: Long, val type: String, val id: Int = -1)
data class Transition(val state: State, val event: String, val blocker: Int = -1)

class Session @JvmOverloads constructor(
    val board: Board,
    private val unlimited: Boolean = false,
    private val initialLives: Int = 3
) {
    init {
        require(initialLives in 1..9) { "Initial lives must be between 1 and 9" }
    }

    var state = initial()
        private set

    private fun initial() = State(List(board.count) { true }, lives = initialLives)

    fun dispatch(command: Command): Transition {
        val old = state
        val ignored = Transition(old, "ignored")
        if (command.seq != old.serial + 1 || command.seq <= 0) return ignored
        var blocker = -1
        var event = command.type
        val id = command.id
        val next = when (command.type) {
            "restart" -> {
                event = "restarted"
                initial()
            }
            "pause" -> {
                if (!old.playing) return ignored
                event = "paused"
                old.copy(paused = true)
            }
            "resume" -> {
                if (!old.paused) return ignored
                event = "resumed"
                old.copy(paused = false)
            }
            "undo" -> {
                val last = old.history.lastOrNull() ?: return ignored
                if (old.paused) return ignored
                event = "undone"
                old.copy(
                    live = old.live.toMutableList().also { it[last.id] = true },
                    lives = last.lives,
                    history = old.history.dropLast(1)
                )
            }
            "attempt" -> {
                if (!old.playing || id !in old.live.indices || !old.live[id]) return ignored
                blocker = board.blocker(id, old.live)
                if (blocker == -1) {
                    event = "removed"
                    old.copy(
                        live = old.live.toMutableList().also { it[id] = false },
                        history = old.history + Attempt(id, old.lives)
                    )
                } else {
                    event = "blocked"
                    if (unlimited) {
                        old
                    } else {
                        old.copy(
                            lives = (old.lives - 1).coerceAtLeast(0),
                            history = old.history + Attempt(id, old.lives)
                        )
                    }
                }
            }
            else -> return ignored
        }
        state = next.copy(serial = command.seq)
        return Transition(state, event, blocker)
    }

    fun checkTransitionInvariants(before: State, cmd: Command, result: Transition): List<String> {
        val errors = board.checkInvariants(result.state).toMutableList()
        if (result.event == "ignored") {
            if (result.state != before) errors.add("Ignored command mutated state")
            return errors
        }
        if (result.state.serial != before.serial + 1) {
            errors.add("Accepted command did not advance serial monotonically")
        }
        if (result.event == "removed") {
            if (before.live.getOrNull(cmd.id) != true || result.state.live.getOrNull(cmd.id) != false) {
                errors.add("Removed event did not clear live flag for ${cmd.id}")
            }
            for (i in before.live.indices) {
                if (i != cmd.id && result.state.live[i] != before.live[i]) {
                    errors.add("Removed event mutated unrelated arrow $i")
                }
            }
            // Monotonic removal: removing an arrow must never create a new static blocker on any surviving arrow.
            for (i in result.state.live.indices) {
                if (!result.state.live[i]) continue
                val beforeSet = board.blockersOf(i).filter { before.live[it] }.toSet()
                val afterSet = board.blockersOf(i).filter { result.state.live[it] }
                if (!beforeSet.containsAll(afterSet)) {
                    errors.add("Monotonicity violated on arrow $i after removing ${cmd.id}")
                }
            }
        }
        if (unlimited && result.state.lives != before.lives) {
            errors.add("Unlimited session altered lives")
        }
        if (result.event == "undone") {
            val expected = before.history.lastOrNull()
            if (expected == null || result.state.lives != expected.lives || !result.state.live[expected.id]) {
                errors.add("Undo failed to restore last committed attempt")
            }
        }
        return errors
    }
}
