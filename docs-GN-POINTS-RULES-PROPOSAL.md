# GamingNest account points backend (preview-only)

This branch is based on preview PR #32. It adds callable Functions source and changes the browser client to submit award claims and Parcour best times through authenticated callable endpoints. **No functions were deployed, no Firebase settings or rules were changed, and no merge/live deploy was performed.** The repository has no `firebase.json` or Firestore rules file; current deployed rules/project billing were not available for verification. Existing `/users/{uid}/games/{gameId}` saves are unchanged.

## What the server enforces

- Firebase Authentication is required. The UID is read only from the verified callable auth context; caller-supplied UID, display name, and point value are ignored.
- The server allowlists event shapes and point values. Event document keys are deterministic SHA-256 hashes; the ledger entry, account summary, public points row, and per-day counter update atomically in a Firestore transaction.
- Repeated event submissions do not award twice. A configurable per-account UTC-day cap (`GN_POINTS_DAILY_AWARD_LIMIT`, default 100, accepted range 1–1000) bounds accidental or basic automated over-submission.
- Public Parcour submissions must have world 1–100, time 1–86400 seconds, and a short safe difficulty string. The server stores only the best submitted time per authenticated account/world, private under that account plus a public minimal row; client-supplied names and IDs are ignored.
- Points and Parcour writes are no longer made directly by the browser. The browser uses `claimGamePoint` and `submitParcourScore` in `europe-west1` and fails closed if the endpoints are unavailable.

## Important: this is not gameplay verification

Browser gameplay events, saved progression, and reported Parcour times are still client-reported. A player can call the callable endpoint directly with any allowed event, fabricate progress, or submit an implausibly fast but in-range time. Authentication, transaction idempotency, an event allowlist, and a daily cap do not prove that a game was played. The backend centralizes writes and reduces casual tampering; it does **not** provide anti-cheat or fair competitive rankings. Do not use points or times for prizes, purchases, access, or consequential competition. A real verifier needs authoritative game logic or server-verifiable gameplay evidence, which is outside this patch.

Parcour\x27s one-time world-completion point event is awardable once per account/world. `best:<world>:<time>` events earn no points, avoiding minting points from invented unique times. Other game events remain claims and can be fabricated; the daily cap only limits volume.

## Rules required before enabling the preview backend

There is no rules source in this repository, so this is an **additive fragment only**, not a complete rules file. Merge it into the actual deployed rules after reviewing the full rules for overlapping wildcard matches. Firestore allows a request if *any* matching rule grants it, so an existing permissive catch-all can defeat a `false` here. Preserve the existing game-save match and test the merged rules before deployment. The Admin SDK used by Functions bypasses these client rules.

```firestore
match /users/{uid}/gamePoints/{entryId} {
  allow get, list: if request.auth != null && request.auth.uid == uid;
  allow create, update, delete: if false;
}
match /users/{uid}/gamePointsControl/{bucket} {
  allow read, write: if false;
}
match /users/{uid}/parcourScores/{world} {
  allow get, list: if request.auth != null && request.auth.uid == uid;
  allow create, update, delete: if false;
}
match /pointsLeaderboard/{uid} {
  allow read: if true;
  allow write: if false;
}
match /parcourLeaderboard/{entryId} {
  allow read: if true;
  allow write: if false;
}
```

The public collections expose public display names, aggregate points, and best times. Rows do not include email addresses. The document IDs are account-specific; review whether that level of public pseudonymous identifier exposure is acceptable before use.

## Setup / deployment prerequisites (not run)

1. Confirm the intended Firebase project and obtain its existing Firestore rules; do not replace them with this fragment. Review overlap and retain all existing save/account rules.
2. Confirm project billing/Functions eligibility and authorized Firebase deployment access. Cloud Functions deployment may require the Blaze billing plan even though this code is bounded to a few instances; verify current project eligibility, budget alerts, and quotas before enabling it.
3. Install `functions/` dependencies and run its unit tests. Configure/deploy only these two callable functions to `europe-west1` after staging rules are reviewed; do not deploy from this branch without explicit approval.
4. Optionally set `GN_POINTS_DAILY_AWARD_LIMIT` (1–1000) and `GN_REQUIRE_APP_CHECK=true` in the Functions runtime. App Check is an abuse signal, not proof of gameplay, and requires its web provider to be configured in the client/project first.
5. Run Firestore Rules and callable integration tests against a dedicated local emulator project. No emulator config/rules source or Firebase CLI was present in this repository; no real project or user data should be used for this step.

Existing saves are not read, migrated, deleted, or rewritten by this backend. No credentials, private keys, or real user data are included in the patch.