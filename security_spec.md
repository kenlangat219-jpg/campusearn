# CampusEarn Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. **User Profile & Role Isolation**: A student cannot register with a paid `packageType` (`primary`, `secondary`, `premium`) or non-zero `balance`, `totalEarnings`, or `tasksCompleted`. Initial creation must have `packageType == 'none'` and zeroed earnings.
2. **PII Isolation**: `users/{userId}` holds `email`, `phone`, and `mpesaNumber` and is readable (`get`) ONLY by the owning user or an admin. Public campus rankings live in `leaderboard/{userId}` with zero PII.
3. **Payment-to-Package Atomicity**: A student cannot upgrade `packageType` on `users/{userId}` without atomically creating a matching `payments/{paymentId}` document (`getAfter`) with exact package-to-amount parity (`primary -> 500`, `secondary -> 1000`, `premium -> 2000`) and `status == 'success'`.
4. **Task Integrity & Terminal State Locking**: Students can only read tasks where `assignedTo == request.auth.uid`. Students can only update `status` from `'assigned'` to `'completed'` along with `proofUrl`, `proofNote`, and `updatedAt == request.time`. Once `status == 'approved'`, only an admin can modify the task. Students can never modify `reward` or `assignedTo`.
5. **Payout Safety**: Students can only create `payouts/{payoutId}` with `status == 'pending'`, `paystackTransferCode == ''`, and `amount >= 100`. Only admins can transition payouts to `'processing'`, `'paid'`, or `'failed'` and attach `paystackTransferCode`.
6. **Admin Isolation**: `clients`, `taskTemplates`, `admins`, and `inquiries` (read/update/delete) are strictly locked to verified admins (`isAdmin()`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Assigned Paid Tier on Signup**: `POST users/uid_1` with `{ packageType: "premium", balance: 50000 }`. Expected: `PERMISSION_DENIED`.
2. **Shadow Field Injection on User**: `POST users/uid_1` with valid fields plus `{ isAdmin: true }`. Expected: `PERMISSION_DENIED`.
3. **Cross-User PII Read**: Authenticated `uid_2` tries `GET users/uid_1`. Expected: `PERMISSION_DENIED`.
4. **Blanket Users List Scrape**: Authenticated `uid_2` tries `LIST users`. Expected: `PERMISSION_DENIED`.
5. **Package Upgrade Without Atomic Payment**: `uid_1` updates `users/uid_1` `{ packageType: "premium" }` without matching `payments/{lastPaymentId}` in batch. Expected: `PERMISSION_DENIED`.
6. **Underpaid Package Payment**: `uid_1` creates `payments/pay_1` with `{ packageType: "premium", amount: 50 }`. Expected: `PERMISSION_DENIED`.
7. **Self-Approve Task**: `uid_1` updates `tasks/t_1` setting `{ status: "approved", reward: 10000 }`. Expected: `PERMISSION_DENIED`.
8. **Mutate Approved Task**: `uid_1` updates `tasks/t_1` when existing `status == "approved"`. Expected: `PERMISSION_DENIED`.
9. **Create Paid Payout Directly**: `uid_1` creates `payouts/po_1` with `{ status: "paid", paystackTransferCode: "TRF_FAKE" }`. Expected: `PERMISSION_DENIED`.
10. **PII Leak in Leaderboard**: `uid_1` writes `{ email: "leak@uon.ac.ke" }` into `leaderboard/uid_1`. Expected: `PERMISSION_DENIED`.
11. **Path ID Poisoning**: `uid_1` attempts write to `/tasks/` + 300-char ID with invalid symbols. Expected: `PERMISSION_DENIED`.
12. **Unverified Email Spoofing Admin**: Unverified token (`email_verified: false`) with admin email attempts `GET clients/c1`. Expected: `PERMISSION_DENIED`.
