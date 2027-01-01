from pathlib import Path

page = Path("soepgames/games/justclick.html")
source = page.read_text(encoding="utf-8")

old = """function checkRankRewards(providedBoards = boards) {
    const myName = state.playerName;
    if (!myName) return false;
    updateJustClickRankPointEstimate(providedBoards);
"""
new = """function checkRankRewards(providedBoards = boards) {
    updateJustClickRankPointEstimate(providedBoards);
    const myName = state.playerName;
    if (!myName) return false;
"""

if source.count(old) == 1:
    source = source.replace(old, new, 1)
elif source.count(new) != 1:
    raise SystemExit("Expected exactly one safe Just Click rank-estimate hook anchor")

check_start = source.index("function checkRankRewards(providedBoards = boards)")
estimate_call = "updateJustClickRankPointEstimate(providedBoards);"
name_guard = "if (!myName) return false;"
if source.count("checkRankRewards(remoteBoards);") != 1:
    raise SystemExit("Expected one remote rank-refresh call")
if source.count(estimate_call) != 1:
    raise SystemExit("Expected one estimator call in rank check")
if not (source.index(estimate_call, check_start) < source.index(name_guard, check_start)):
    raise SystemExit("Rank estimate still runs behind the name guard")

estimate_start = source.index("async function updateJustClickRankPointEstimate(providedBoards)")
estimate_end = source.find("\nfunction checkRankRewards", estimate_start)
if estimate_end == -1:
    raise SystemExit("Could not locate Just Click display-only estimate function")
estimate = source[estimate_start:estimate_end]
if "do not send these ranks to GamingNestPoints or persist them as points." not in estimate:
    raise SystemExit("Just Click estimator is no longer explicitly display-only")

page.write_text(source, encoding="utf-8")
print("Just Click rank estimate now refreshes without a name; points remain uncredited.")
