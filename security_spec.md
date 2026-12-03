# Security Specification & Payload-First TDD

## 1. Data Invariants

1. **Tenant Isolation**: Every school-scoped record (`/schools/{schoolId}/<collection>/{docId}`) must reference an existing parent `/schools/{schoolId}` document and carry `schoolId == schoolId` plus `tenantOwnerUid` matching the parent school's `ownerUid`.
2. **Identity Integrity**: Users cannot self-assign elevated roles (`Super Admin`, `School Administrator`, `Principal`, etc.) on `/users/{userId}` creation unless they are a verified Bootstrap/Super Admin; standard self-registration defaults to `Student` or `Parent` or pending verification, and `role` cannot be modified by non-admins.
3. **PII Isolation**: Contact details (`email`, `phone`, `address`) live in `/users/{userId}/private/{docId}` and are strictly readable and writable only by the profile owner or Bootstrap Admin.
4. **Immutable Audit & Ownership**: `createdAt`, `schoolId`, and `tenantOwnerUid` are immutable after document creation. `auditLogs` are append-only (`create` only; `update` and `delete` permanently denied).
5. **Terminal State Locking**: Finalized `admissions` (`Enrolled`, `Rejected`), `leaveRequests` (`Approved`, `Rejected`), and `feePayments` (`Paid`) cannot be mutated by non-admin actors once in a terminal state.
6. **Temporal Integrity**: `createdAt` on create and `updatedAt` on update must match `request.time` (enforced via Firestore `serverTimestamp()`).

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unauthenticated Write**: `create /schools/sch_1/students/stu_1` with `auth = null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: `create /schools/sch_1` with `auth.token.email = "u8901820@gmail.com"` and `email_verified = false` -> `PERMISSION_DENIED`.
3. **Self-Assigned Super Admin**: `create /users/attacker_uid` with `{ uid: "attacker_uid", role: "Super Admin", ... }` by a non-admin -> `PERMISSION_DENIED`.
4. **Privilege Escalation Update**: `update /users/user_1` changing `role` from `"Student"` to `"Accountant"` by `user_1` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection**: `create /schools/sch_1/students/stu_9` including an unexpected `"isVerified": true` ghost field -> `PERMISSION_DENIED`.
6. **ID Poisoning**: `create /schools/sch_1/students/invalid..id$$` or a 500-char ID -> `PERMISSION_DENIED`.
7. **Resource Exhaustion (1MB String)**: `create /schools/sch_1/homework/hw_1` with a 50,000-char `title` -> `PERMISSION_DENIED`.
8. **Orphaned Tenant Record**: `create /schools/nonexistent/students/stu_1` where parent school does not exist -> `PERMISSION_DENIED`.
9. **Cross-Tenant List Scraping**: `list /schools/sch_2/students` as owner of `sch_1` without matching `tenantOwnerUid` -> `PERMISSION_DENIED`.
10. **PII Snooping**: `get /users/victim_uid/private/info` by another authenticated non-admin user -> `PERMISSION_DENIED`.
11. **Audit Log Tampering**: `update` or `delete` on `/schools/sch_1/auditLogs/log_1` even by admin -> `PERMISSION_DENIED`.
12. **Terminal State Bypass**: `update /schools/sch_1/feePayments/pay_1` changing `amountPaid` after `status == "Paid"` by non-admin -> `PERMISSION_DENIED`.
