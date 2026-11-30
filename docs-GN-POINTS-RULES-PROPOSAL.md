# GamingNest points / Parcour Firestore rules proposal (NOT DEPLOYED)

No Firestore rules source was present in this repository, so this is a proposal only. Do not replace the project's live rules with this fragment; merge it into the existing rules only after review. The web client can forge any score or reward payload; these rules establish ownership and data shape, **not game-play authenticity**. A trusted Cloud Function/verifier is required before points have economic/security value.

```firestore
match /users/{uid}/gamePoints/{entryId} {
  allow read: if request.auth != null && request.auth.uid == uid;
  allow create: if request.auth != null && request.auth.uid == uid
    && entryId.matches('event_[A-Za-z0-9_-]{1,140}')
    && request.resource.data.keys().hasOnly(['game','event','points','createdAt'])
    && request.resource.data.game is string
    && request.resource.data.event is string
    && request.resource.data.points is int
    && request.resource.data.points > 0
    && request.resource.data.points <= 50;
  allow update, delete: if false;
}
match /users/{uid}/gamePoints/summary {
  allow read: if request.auth != null && request.auth.uid == uid;
  // Client transaction requires owner write; totals are not trustworthy until server-only writes replace this.
  allow create, update: if request.auth != null && request.auth.uid == uid
    && request.resource.data.totalPoints is int
    && request.resource.data.totalPoints >= 0;
  allow delete: if false;
}
match /parcourLeaderboard/{entryId} {
  allow read: if true;
  allow create: if request.auth != null
    && request.resource.data.uid == request.auth.uid
    && entryId.matches('^' + request.auth.uid + '_w[1-9][0-9]{0,2}$')
    && request.resource.data.keys().hasOnly(['uid','name','world','worldIndex','timeSeconds','time','difficulty','updatedAt'])
    && request.resource.data.name is string && request.resource.data.name.size() <= 24
    && request.resource.data.worldIndex is int && request.resource.data.worldIndex >= 1 && request.resource.data.worldIndex <= 100
    && request.resource.data.timeSeconds is number && request.resource.data.timeSeconds > 0 && request.resource.data.timeSeconds <= 86400;
  allow update: if request.auth != null
    && entryId.matches('^' + request.auth.uid + '_w[1-9][0-9]{0,2}$')
    && resource.data.uid == request.auth.uid
    && request.resource.data.uid == request.auth.uid
    && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['name','time','timeSeconds','difficulty','updatedAt'])
    && request.resource.data.timeSeconds < resource.data.timeSeconds;
  allow delete: if false;
}
```

The client board query sorts by `timeSeconds` and limits to 200 records, then filters the selected world locally. The leaderboard is public by design, and displays a short username; confirm that product/privacy choice before deployment. Existing `/users/{uid}` game-save rules must be preserved; this proposal does not authorize or alter game saves.

**Scoring notes:** Event deduplication is account-scoped and one-time per stable event key (one first-start, one completion/best award per Parcour world, one per Neon award/kernel, quest/legacy item, Space Jumper milestone, or €1,000 net-worth threshold). MarketFlip profit is measured from saved cash + savings − loan + current portfolio/property/business values, less €10,000 starting capital. Space Jumper milestones currently use its existing saved high-score field as the milestone counter; game source does not persist a separate level-completion record. Verify that mapping against the workbook/design before production.
