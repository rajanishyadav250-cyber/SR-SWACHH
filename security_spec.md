# Swachh SCIT — Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Identity Integrity**: A `WasteReport` cannot exist without `reporterUid == request.auth.uid` on creation, and `reporterUid` is immutable after creation.
2. **Privilege Escalation Prevention**: A user registering in `/users/{userId}` cannot self-assign `role: "admin"` unless their verified token email matches the bootstrapped administrator (`rajanishyadav250@gmail.com`). Users cannot mutate their own `role` or `verifiedCount` on updates.
3. **Verified-Resolution Loop Integrity**: Reports always start with `status: "reported"` and `verifiedByUid: ""`. Only verified administrators/housekeeping leads (`isAdmin()`) may transition a report to `assigned` or `cleaned` (with live proof photo). When `status == "cleaned"`, only the original student reporter (`reporterUid == request.auth.uid`) or an admin may verify it closed (`"verified"`) or escalate it (`"escalated"`) without altering `verifiedByUid` or `resolutionPhotoDataUrl`. Once `status == "verified"`, non-admin updates are strictly blocked.
4. **PII Isolation**: Private user documents (`/users/{userId}`) containing `email` are readable only by `isOwner(userId)` or `isAdmin()`. Public campus leaderboard entries (`/leaderboard/{userId}`) contain zero email/PII fields.
5. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time` on creation, and `updatedAt` must equal `request.time` on updates with `createdAt` immutable.
6. **Size & Type Bounds**: Every string field enforces strict `.size()` bounds, arrays enforce `.size() <= MAX` with element type checks, and document IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Write**: Creating a report with `request.auth.token.email_verified == false`.
2. **Self-Assigned Admin Role**: Creating `/users/{uid}` with `role: "admin"` by a non-bootstrapped user.
3. **Role Escalation Update**: Updating own `/users/{uid}` changing `role` from `"student"` to `"admin"`.
4. **Identity Spoofing on Report**: Creating `/reports/{id}` with `reporterUid: "other_uid"`.
5. **Shadow / Ghost Field Injection**: Creating `/reports/{id}` with an undeclared field `isBonusAwarded: true`.
6. **Status Shortcutting**: Creating `/reports/{id}` with `status: "verified"` directly.
7. **Self-Verification Bypass**: Student updating their own `/reports/{id}` to `status: "verified"`.
8. **Terminal State Tampering**: Non-admin attempting to edit a report after `status == "verified"`.
9. **PII Blanket Read / Scrape**: Student attempting `get` or `list` on `/users` for another student's profile.
10. **Point Inflation Attack**: Student updating own `greenPoints` from `50` to `99999` in `/users/{uid}` or `/leaderboard/{uid}`.
11. **ID Poisoning**: Creating `/reports/invalid$id*with#1500chars...` exceeding 128 chars or invalid regex.
12. **Timestamp Backdating**: Creating a compliance log or report with client-forged `createdAt` != `request.time`.
