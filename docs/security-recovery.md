# Private backup and restoration

The operator owns the recovery keys and authorizes every live restore. A Git checkout restores code only. Use the tested Wrangler command sequence in [zero-dollar operations](zero-dollar-operations.md) for export, encryption, decryption and isolated restore.

| Stage | Evidence required |
| --- | --- |
| Identify | Compare the production account, Worker, D1 binding and database ID to the reviewed production configuration. Record the deployed Worker version, Git commit, time, migration list, D1 recovery bookmark, aggregate table counts and foreign-key result. Stop on any mismatch. |
| Protect | Use an owner-only encrypted volume outside the checkout, sync clients and Downloads. Export on that volume. Encrypt the snapshot with a recoverable key held separately, record its checksum and creation time, and limit access. A snapshot includes session credentials and private writing. Keep every plaintext intermediate and reconstructed database on the encrypted volume. |
| Rehearse | Decrypt a copy, verify its checksum, and import into a fresh disposable local D1 directory. The dump contains its schema. Compare table counts including profiles, entries, moments, sessions, imports, social records, playback and Resonance. Require an empty foreign-key check. Match the migration ledger. Use synthetic fixtures for behavioral checks. |
| Apply changes | Rehearse pending migrations on the restored copy. For 0013 confirm old users begin at generation zero, row counts are stable, a reset empties the profile and a stale request receives 409. Capture expected schema and application behavior. Obtain approval before production migration. |
| Recover live | Pause affected writes, preserve current state, inventory writes since the proposed restore point and reconcile subsequent deletions, blocks, unpublishing and consent withdrawals before reopening access. Revoke restored sessions. Use a forward repair where possible. Verify both anonymous and signed-in views. |
| Dispose | Rotate manual snapshots after seven days under the existing operations policy. Record destruction of temporary decrypted files, restore directories and surplus encrypted copies, subject to an approved incident hold. Inventory lost or inaccessible backup keys as incidents. |

D1 Free Time Travel has a seven-day recovery window. Deleting a live account cannot selectively erase an earlier recovery point. A separately downloaded export remains in the recipient's control. An actual production backup, key recovery and restoration require an owner-supervised rehearsal. [Cloudflare D1 limits](https://developers.cloudflare.com/d1/platform/limits/)
