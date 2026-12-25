/**
 * Swachh SCIT — Security Rules Adversarial Verification Suite
 * Validates that the Dirty Dozen payloads violate invariants and are blocked by firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  reason: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unverified Email Write',
    collection: 'reports',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isVerifiedEmail() requires request.auth.token.email_verified == true.',
  },
  {
    id: 2,
    name: 'Self-Assigned Admin Role on Registration',
    collection: 'users',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'Non-bootstrapped users must create profile with role == "student".',
  },
  {
    id: 3,
    name: 'Role Escalation on Profile Update',
    collection: 'users',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'affectedKeys().hasOnly(...) forbids modifying role.',
  },
  {
    id: 4,
    name: 'Reporter UID Spoofing',
    collection: 'reports',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'incoming().reporterUid == request.auth.uid is strictly enforced.',
  },
  {
    id: 5,
    name: 'Shadow Ghost Field Injection',
    collection: 'reports',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'data.keys().hasOnly(...) rejects undeclared fields.',
  },
  {
    id: 6,
    name: 'Report Status Shortcutting on Create',
    collection: 'reports',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'New reports must initialize with status == "reported".',
  },
  {
    id: 7,
    name: 'Student Self-Verification Bypass',
    collection: 'reports',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'Only isAdmin() may transition report status to verified.',
  },
  {
    id: 8,
    name: 'Terminal State Tampering on Verified Report',
    collection: 'reports',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'Reports with existing().status == "verified" are locked for non-admins.',
  },
  {
    id: 9,
    name: 'Cross-User PII Read on /users',
    collection: 'users',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    reason: 'Read on /users/{userId} is restricted to isOwner(userId) || isAdmin().',
  },
  {
    id: 10,
    name: 'Green Points Inflation Attack',
    collection: 'leaderboard',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    reason: 'Student updates cannot increase greenPoints by more than +25 per write.',
  },
  {
    id: 11,
    name: 'Document ID Poisoning',
    collection: 'reports',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidId(reportId) enforces <= 128 chars and ^[a-zA-Z0-9_\\-]+$.',
  },
  {
    id: 12,
    name: 'Client Timestamp Backdating',
    collection: 'compliance_logs',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    reason: 'Temporal integrity mandates createdAt == request.time && updatedAt == request.time.',
  },
];
