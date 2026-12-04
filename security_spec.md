# AgriAdvisor Firestore Security Specification

## 1. Data Invariants
- Every `Farm` has a valid `ownerUid` matching `^[a-zA-Z0-9_-]+$`.
- Farmers can only read, list, and acknowledge/update their own `farms`, `sensors`, `sensorReadings`, `recommendations`, and `alerts` (`ownerUid == request.auth.uid`).
- Farmers cannot self-assign `role: 'admin'` on `users/{userId}` creation or escalate their `role` on update.
- PII (`email`, `phone`) is isolated under `/users/{userId}/private/contact`, readable only by the owner or an admin.
- Every `Sensor`, `SensorReading`, `Recommendation`, and `Alert` references an existing `Farm` verified via `exists()` on creation.
- Timestamps (`createdAt`, `updatedAt`, `recordedAt`) must equal `request.time` on creation/update and `createdAt` is immutable.
- All list queries evaluate `resource.data.ownerUid == request.auth.uid` (or `isAdmin()`), never delegating access control to the client.

## 2. Adversarial Test Matrix ("Dirty Dozen" Payloads)
1. **Self-Admin Escalation on Signup**: Farmer creates `/users/{uid}` with `role: "admin"` -> DENIED.
2. **Role Mutation on Profile Update**: Farmer updates `/users/{uid}` changing `role` to `"admin"` -> DENIED.
3. **Shadow Ghost Field**: Farmer creates farm with unexpected `isVerified: true` field -> DENIED by `hasOnly()`.
4. **Cross-Tenant Farm Read**: Farmer A reads Farmer B's `/farms/{farmB}` -> DENIED.
5. **Cross-Tenant List Scrape**: Farmer A runs `list` on `/sensorReadings` without `where('ownerUid', '==', uid)` -> DENIED.
6. **Unverified Email Spoof**: User with `email_verified: false` claims admin email -> DENIED.
7. **Orphaned Sensor Injection**: Farmer creates `/sensors/{id}` with nonexistent `farmId` -> DENIED by `exists()`.
8. **ID Poisoning**: Creating `/farms/<2KB-string>` -> DENIED by `isValidId()`.
9. **Array Overflow**: Creating `/recommendations/{id}` with 20 `actionSteps` -> DENIED by `.size() <= 6`.
10. **PII Leak**: Farmer A reads `/users/{farmerB}/private/contact` -> DENIED.
11. **Terminal Alert Re-open**: Farmer tries to update resolved alert or alter `severity` -> DENIED by `affectedKeys().hasOnly(['resolved', 'updatedAt'])` and `existing().resolved == false`.
12. **Client Timestamp Forgery**: Creating a reading with backdated `recordedAt` != `request.time` -> DENIED.
