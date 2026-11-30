#!/usr/bin/env python3
"""Make Idle Game Dev quest rewards durable and idempotent in preview builds."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "soepgames/games/idlegamedev.html"
MARKER = "// GN_IDLE_QUEST_REWARD_DEDUPE_V1"


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise RuntimeError(f"Expected exactly one anchor for {label}; found {count}")
    return text.replace(old, new, 1)


text = PAGE.read_text(encoding="utf-8")
marker_count = text.count(MARKER)
if marker_count == 1:
    print("Idle Game Dev quest reward dedupe already applied.")
    raise SystemExit(0)
if marker_count:
    raise RuntimeError(f"Expected no or one quest reward marker; found {marker_count}")

text = replace_once(
    text,
    '  const [quests, setQuests] = reactExports.useState([]);',
    '  const [quests, setQuests] = reactExports.useState([]);\n'
    '  const claimedQuestRewardsRef = reactExports.useRef([]);',
    "initialize durable quest claim ledger",
)
text = replace_once(
    text,
    '          setQuests(data.quests ?? []);',
    '          const savedQuests = data.quests ?? [];\n'
    '          const savedClaims = Array.isArray(data.claimedQuestRewards) ? data.claimedQuestRewards : [];\n'
    '          claimedQuestRewardsRef.current = [...new Set([...savedClaims, ...savedQuests.filter((q) => q.completed).map((q) => q.id)])];\n'
    '          setQuests(savedQuests.map((q) => claimedQuestRewardsRef.current.includes(q.id) ? { ...q, completed: true } : q));',
    "restore claimed quest ledger and migrate completed saves",
)
text = replace_once(
    text,
    '    upgrades, research, gameFeatures, releasedGames, quests, tutorialState, studioName, gameName, competitors\n',
    '    claimedQuestRewards: claimedQuestRewardsRef.current,\n'
    '    upgrades, research, gameFeatures, releasedGames, quests, tutorialState, studioName, gameName, competitors\n',
    "include quest ledger in saves",
)
helper = '''  // GN_IDLE_QUEST_REWARD_DEDUPE_V1
  // Claim synchronously before React state updates so StrictMode replay and reloads are safe.
  const claimQuestRewardOnce = (q, current) => {
    if (!q || q.id == null || claimedQuestRewardsRef.current.includes(q.id)) return false;
    const nextClaims = [...claimedQuestRewardsRef.current, q.id];
    const previousState = stateRef.current || {};
    const nextMoney = Number(previousState.money ?? money) + Number(q.reward || 0);
    const previousQuests = Array.isArray(previousState.quests) ? previousState.quests : [];
    const nextQuests = previousQuests.map((item) => item.id === q.id ? { ...item, current, completed: true } : item);
    if (!nextQuests.some((item) => item.id === q.id)) nextQuests.push({ ...q, current, completed: true });
    const saveData = {
      ...previousState,
      money: nextMoney,
      quests: nextQuests,
      claimedQuestRewards: nextClaims,
      lastSave: Date.now()
    };
    try {
      localStorage.setItem("gamedev_empire_save", JSON.stringify(saveData));
    } catch (error) {
      console.error("Quest reward was not granted because the save could not be persisted.", error);
      return false;
    }
    // localStorage is the synchronous idempotency lock; mirror the same durable state to cloud.
    claimedQuestRewardsRef.current = nextClaims;
    stateRef.current = saveData;
    setMoney(nextMoney);
    if (window.saveGameData) {
      try {
        const pendingSave = window.saveGameData("idlegamedev", saveData);
        if (pendingSave && typeof pendingSave.catch === "function") {
          pendingSave.catch((error) => console.error("Quest reward cloud save failed; local save is safe.", error));
        }
      } catch (error) {
        console.error("Quest reward cloud save failed; local save is safe.", error);
      }
    }
    addNotification(`Quest Completed: ${q.title}! (+${formatMoney(q.reward)})`);
    return true;
  };
'''
text = replace_once(
    text,
    '  reactExports.useEffect(() => {\n    setQuests((prev) => prev.map((q) => {\n      if (q.completed) return q;',
    helper + '  reactExports.useEffect(() => {\n    setQuests((prev) => prev.map((q) => {\n'
    '      if (q.completed || claimedQuestRewardsRef.current.includes(q.id)) {\n'
    '        return q.completed ? q : { ...q, completed: true };\n'
    '      }',
    "deduplicate quest evaluation",
)
text = replace_once(
    text,
    '      if (current >= q.target) {\n'
    '        setMoney((m) => m + q.reward);\n'
    '        addNotification(`Quest Completed: ${q.title}! (+${formatMoney(q.reward)})`);\n'
    '        return { ...q, current, completed: true };\n'
    '      }',
    '      if (current >= q.target) {\n'
    '        const claimed = claimQuestRewardOnce(q, current);\n'
    '        return { ...q, current, completed: claimed || claimedQuestRewardsRef.current.includes(q.id) };\n'
    '      }',
    "replace side-effecting state updater reward",
)
# The two reset/new-studio clean saves must begin with a fresh ledger; archive happens first.
clean_anchor = 'releasedGames: [], quests: [], tutorialState: "welcome", gameName: "", studioName:'
if text.count(clean_anchor) != 2:
    raise RuntimeError(f"Expected both clean-save anchors; found {text.count(clean_anchor)}")
text = text.replace(clean_anchor, 'releasedGames: [], quests: [], claimedQuestRewards: [], tutorialState: "welcome", gameName: "", studioName:')
reset_anchor = '    localStorage.setItem("gamedev_empire_save", JSON.stringify(cleanSave));'
if text.count(reset_anchor) != 2:
    raise RuntimeError(f"Expected both new-studio save writes; found {text.count(reset_anchor)}")
text = text.replace(reset_anchor, '    claimedQuestRewardsRef.current = [];\n' + reset_anchor)
PAGE.write_text(text, encoding="utf-8")
print("Applied durable, once-only Idle Game Dev quest rewards and reset-safe claim ledger.")
