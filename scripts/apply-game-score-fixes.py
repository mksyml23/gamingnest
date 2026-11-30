from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def replace_once(text: str, old: str, new: str, label: str) -> str:
    if new in text:
        return text  # Already patched; safe to rerun during a build.
    count = text.count(old)
    if count == 1:
        return text.replace(old, new, 1)
    raise RuntimeError(f"Expected exactly one {label} anchor; found {count}")


def replace_region(text: str, start: str, end: str, new: str, label: str) -> str:
    starts = text.count(start)
    if starts == 0 and new in text:
        return text
    if starts != 1:
        raise RuntimeError(f"Expected exactly one start anchor for {label}; found {starts}")
    begin = text.index(start)
    finish = text.find(end, begin + len(start))
    if finish < 0:
        raise RuntimeError(f"Could not find end anchor for {label}")
    return text[:begin] + new + text[finish:]


def patch_parcour(path: Path) -> None:
    raw = path.read_bytes().decode("utf-8")
    newline = "\r\n" if "\r\n" in raw else "\n"
    text = raw.replace("\r\n", "\n")
    start = "        const LeaderboardService = {"
    end = "        // ==========================================\n        // GAME ENGINE"
    service = '''        const LeaderboardService = {
            readLocalScores() {
                try {
                    const cached = localStorage.getItem('parkour_leaderboard_cache');
                    const parsed = cached ? JSON.parse(cached) : [];
                    return Array.isArray(parsed) ? parsed : [];
                } catch (error) {
                    console.error("Could not read local parkour scores:", error);
                    return [];
                }
            },

            async getScores(worldFilter = null) {
                const query = worldFilter ? `?world=${encodeURIComponent(worldFilter)}` : '';
                let remoteScores = [];
                try {
                    const res = await fetch(`/api/leaderboard${query}`);
                    if (!res.ok) throw new Error(`Leaderboard request failed (${res.status})`);
                    const data = await res.json();
                    remoteScores = Array.isArray(data.leaderboard) ? data.leaderboard : [];
                } catch (error) {
                    console.error("Error fetching global leaderboard:", error);
                }

                const localScores = this.readLocalScores();
                const seen = new Set();
                return [...remoteScores, ...localScores].filter(score => {
                    if (worldFilter && score.world !== worldFilter) return false;
                    const key = `${score.name}|${score.time}|${score.world}`;
                    if (seen.has(key)) return false;
                    seen.add(key);
                    return true;
                }).sort((a, b) => Number(a.time) - Number(b.time));
            },

            async uploadScore(name, time, difficulty, worldIndex) {
                let localSaved = false;
                try {
                    const cached = this.readLocalScores();
                    const alreadySaved = cached.some(score =>
                        score.name === name && Number(score.time) === Number(time) && score.world === worldIndex
                    );
                    if (!alreadySaved) {
                        cached.unshift({ name, time, difficulty, world: worldIndex, savedLocally: true, savedAt: Date.now() });
                    }
                    localStorage.setItem('parkour_leaderboard_cache', JSON.stringify(cached.slice(0, 100)));
                    localSaved = true;
                } catch (error) {
                    console.error("Error saving local parkour score:", error);
                }

                let uploaded = false;
                try {
                    const res = await fetch('/api/leaderboard', {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ name, time, difficulty, world: worldIndex })
                    });
                    if (!res.ok) throw new Error(`Leaderboard upload failed (${res.status})`);
                    const data = await res.json();
                    uploaded = Boolean(data.success);
                } catch (error) {
                    console.error("Error uploading global score:", error);
                }
                return { uploaded, localSaved };
            }
        };

'''
    text = replace_region(text, start, end, service, "Parcour leaderboard service")
    text = replace_once(
        text,
        "            const [done, setDone] = useState(false);",
        "            const [done, setDone] = useState(false);\n            const [submitResult, setSubmitResult] = useState(null);",
        "Parcour submit-result state",
    )
    text = replace_once(
        text,
        '''                setSubmitting(true); 
                await LeaderboardService.uploadScore(name, time, "Normal", `World ${world}`); 
                setDone(true);''',
        '''                setSubmitting(true);
                const result = await LeaderboardService.uploadScore(name.trim(), time, "Normal", `World ${world}`);
                setSubmitResult(result);
                setDone(true);
                setSubmitting(false);''',
        "Parcour score submission flow",
    )
    text = replace_once(
        text,
        '''                            <div className="mb-8 text-green-400 font-bold flex items-center justify-center gap-2 bg-green-900/20 py-4 rounded-xl border border-green-500/30">
                                <${Icons.Check}/> SECURE UPLOAD COMPLETE
                            </div>''',
        '''                            <div className="mb-8 text-sm text-amber-300 font-bold flex items-center justify-center gap-2 bg-amber-900/20 py-4 px-3 rounded-xl border border-amber-500/30">
                                <${Icons.Check}/>
                                ${submitResult?.uploaded ? 'GLOBAL SCORE SUBMITTED' : submitResult?.localSaved ? 'SAVED ON THIS DEVICE — GLOBAL LEADERBOARD UNAVAILABLE' : 'SCORE COULD NOT BE SAVED'}
                            </div>''',
        "Parcour honest submission status",
    )
    path.write_bytes(text.replace("\n", newline).encode("utf-8"))


def patch_space_jumper(path: Path) -> None:
    raw = path.read_bytes().decode("utf-8")
    newline = "\r\n" if "\r\n" in raw else "\n"
    text = raw.replace("\r\n", "\n")
    text = replace_once(
        text,
        '''className:"text-7xl font-black text-white drop-shadow-[0_4px_12px_rgba(0,0,0,0.5)]",children:d},d),it.jsx("div",{className:"flex gap-4",children:it.jsxs(Rp,{children:''',
        '''className:"text-7xl font-black text-white drop-shadow-[0_4px_12px_rgba(0,0,0,0.5)]",children:d},d),it.jsx("div",{className:"text-sm font-bold uppercase tracking-widest text-yellow-300 drop-shadow-lg",children:["PERSONAL BEST ",m," LY"]}),it.jsx("div",{className:"flex gap-4",children:it.jsxs(Rp,{children:''',
        "Space Jumper in-run personal-best HUD",
    )
    path.write_bytes(text.replace("\n", newline).encode("utf-8"))


patch_parcour(ROOT / "soepgames/games/parcour.html")
patch_space_jumper(ROOT / "soepgames/games/spacejumper.html")
print("Applied Parcour local/global score handling and Space Jumper in-run personal-best HUD.")
