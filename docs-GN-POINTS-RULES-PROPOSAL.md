# GamingNest points and leaderboard rules proposal (NOT DEPLOYED)

Repository audit: there is no Firestore rules file in this repository. Do not replace the live rules with this fragment; merge/review against the actual deployed rules first. Existing `/users/{uid}/games/{gameId}` save behavior must remain untouched. This proposal is not proof that current Firebase rules permit these writes.

## Required production security boundary

The browser currently reports game events and scores, so every client-supplied reward and Parcour time is forgeable. Owner checks, event deduplication, type checks, and bounded fields do **not** establish gameplay authenticity. For production, clients should have read-only access to the public leaderboard and no write access to points ledger/summary/leaderboard. A trusted Cloud Function or server must validate event eligibility and atomically write:

- `users/{uid}/gamePoints/{eventId}` (immutable, deduplication record)
- `users/{uid}/gamePoints/summary` (aggregate)
- `pointsLeaderboard/{uid}` (public, minimal display name + aggregate)
- `parcourLeaderboard/{uid}_w{world}` (best accepted online score)

The client preview code is not anti-cheat. Until a trusted verifier exists, do not advertise points as tamper-proof or use them for value, prizes, access, or competitive results.

## Additive rules sketch

Merge these match blocks into the existing rules file after checking for overlapping wildcard matches. The write-deny blocks intentionally require the trusted service/Admin SDK (which bypasses client rules); they mean this browser-only preview will not persist points under a strict deployment until the backend exists.

```firestore
match /users/{uid}/gamePoints/{entryId} {
  allow read: if request.auth != null && request.auth.uid == uid;
  allow write: if false; // trusted verifier only
}
match /pointsLeaderboard/{uid} {
  allow read: if true;
  allow write: if false; // trusted verifier only
}
match /parcourLeaderboard/{entryId} {
  allow read: if true;
  allow write: if false; // validate score server-side; client times are forgeable
}
```

If a temporary client-write experiment is separately approved, use owner-only create/update, immutable event IDs, strict field whitelists and ranges, never trust the aggregate, and label leaderboard data unverified. Even those checks do not prevent a signed-in player from directly submitting fabricated events or faster times. No rules were changed or deployed for this preview.

## Preview data

The points leaderboard intentionally exposes account display name (or email prefix fallback) and total points publicly. Confirm that privacy choice before production. Existing save documents and paths are not migrated or rewritten.

Space Jumper currently persists a high-score counter (`astroBirdHighScore`), not discrete level-completion records. The preview maps the workbook's 3/5/10/15/20/25/50/100 thresholds to that saved counter; these are score milestones, not verified level completions. That mapping must be confirmed before production. The local event hook awards only newly crossed thresholds, and client-supplied progress remains forgeable.
