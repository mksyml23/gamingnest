# GamingNest points recovery backup

This branch holds a verified, compressed backup of the local points work based on commit 6b674b88b7fbfdf6d1eba314e6537e9ef9d93440. The source changes are in recovery/part-000.txt through part-029.txt, not yet applied to this branch. It is a backup, not a deployable preview.

To recover into a clean checkout of this branch, run `python3 recovery/restore.py`. The script checks all 30 parts, verifies the SHA-256, checks that the patch applies, then restores the files as working-tree changes. Review and test before deployment. The backup also includes the uncommitted proposed Firestore rules and emulator tests; those changes have not been validated. The requested like/unlike points change is not yet complete. No production deployment is authorized by this backup.
