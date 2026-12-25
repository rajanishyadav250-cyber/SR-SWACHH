import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
  reportFirestoreListenerError,
} from '../firebase.ts';
import {
  CAMPUS_ZONES,
  CATEGORY_META,
  computeBadges,
  REPORT_CLEANUP_SLA_MINUTES,
  type AdminRoleRecord,
  type BinStation,
  type BinStatus,
  type CampusNotification,
  type CaptureMeta,
  type ComplianceLog,
  type LeaderboardEntry,
  type NotificationTargetRole,
  type NotificationType,
  type OwcStatus,
  type ReportSeverity,
  type ReportStatus,
  type ResidenceType,
  type RewardCatalogItem,
  type RewardRedemption,
  type UserProfile,
  type WasteCategory,
  type WasteReport,
} from '../types.ts';
import {
  evaluateScitGeofence,
  SCIT_GEOFENCE_RADIUS_METERS,
} from '../utils/geoUtils.ts';

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
}

import { auth } from '../firebase.ts';

const LEGACY_CAMPUS_STORAGE_KEY = 'sr_swachh_campus_auth';
const LEGACY_STAFF_STORAGE_KEY = 'scit_staff_auth';

export interface StoredCampusAuth {
  token: string;
  profile: Omit<UserProfile, 'createdAt' | 'updatedAt'> & {
    roleType?: string;
    createdAtMs?: number;
    updatedAtMs?: number;
  };
}

let inMemoryCampusAuth: { token: string; profile: UserProfile } | null = null;
let inMemoryStaffToken: string | null = null;

// Purge any legacy client-storage tokens so session credentials remain strictly in JS memory
if (typeof window !== 'undefined') {
  try {
    localStorage.removeItem(LEGACY_CAMPUS_STORAGE_KEY);
    sessionStorage.removeItem(LEGACY_STAFF_STORAGE_KEY);
    sessionStorage.removeItem('scit_portal_mode');
  } catch {
    // Ignore storage failures
  }
}

export function hydrateDtoProfile(
  dto: StoredCampusAuth['profile']
): UserProfile {
  return {
    ...dto,
    createdAt: Timestamp.fromMillis(dto.createdAtMs || Date.now()),
    updatedAt: Timestamp.fromMillis(dto.updatedAtMs || Date.now()),
  };
}

export function readStoredCampusAuth(): { token: string; profile: UserProfile } | null {
  return inMemoryCampusAuth;
}

export function saveStoredCampusAuth(
  token: string | null,
  profile?: StoredCampusAuth['profile'] | UserProfile | null
): void {
  if (!token || !profile) {
    inMemoryCampusAuth = null;
    return;
  }
  const hydrated: UserProfile =
    'createdAtMs' in profile && typeof profile.createdAtMs === 'number'
      ? hydrateDtoProfile(profile)
      : {
          ...(profile as UserProfile),
          createdAt:
            (profile as UserProfile).createdAt || Timestamp.fromMillis(Date.now()),
          updatedAt:
            (profile as UserProfile).updatedAt || Timestamp.fromMillis(Date.now()),
        };
  inMemoryCampusAuth = { token, profile: hydrated };
}

export function setActiveStaffToken(token: string | null): void {
  inMemoryStaffToken = token;
}

export function getActiveStaffToken(): string | null {
  return inMemoryStaffToken;
}

export async function getAuthFetchHeaders(
  includeJsonContentType = false
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  let bearer = inMemoryCampusAuth?.token || inMemoryStaffToken || '';
  if (!bearer && auth.currentUser && !auth.currentUser.isAnonymous) {
    try {
      bearer = await auth.currentUser.getIdToken();
    } catch {
      bearer = '';
    }
  }
  if (bearer) {
    headers.Authorization = `Bearer ${bearer}`;
  }
  if (inMemoryStaffToken) {
    headers['x-staff-token'] = inMemoryStaffToken;
  }
  return headers;
}

function notifyServerDbMutated(updatedProfile?: StoredCampusAuth['profile'] | null): void {
  if (typeof window === 'undefined') return;
  if (updatedProfile && inMemoryCampusAuth) {
    saveStoredCampusAuth(inMemoryCampusAuth.token, updatedProfile);
  }
  window.dispatchEvent(new Event('sr-swachh-db-updated'));
}

async function postCampusAction(
  action: string,
  payload: Record<string, unknown>
): Promise<{ voucherCode?: string }> {
  const headers = await getAuthFetchHeaders(true);
  if (!headers.Authorization) {
    throw new Error('Campus session expired. Please sign in again.');
  }
  const res = await fetch('/api/campus/action', {
    method: 'POST',
    headers,
    body: JSON.stringify({ action, payload }),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    error?: string;
    voucherCode?: string;
    profile?: StoredCampusAuth['profile'];
  };
  if (!res.ok) {
    throw new Error(data.error || 'Action failed.');
  }
  notifyServerDbMutated(data.profile || null);
  return { voucherCode: data.voucherCode };
}

async function postStaffAction(
  action: string,
  payload: Record<string, unknown>
): Promise<void> {
  const staffToken = getActiveStaffToken();
  if (!staffToken) {
    throw new Error('Staff / Admin password session required.');
  }
  const res = await fetch('/api/staff/action', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${staffToken}`,
    },
    body: JSON.stringify({ action, payload }),
  });
  const data = (await res.json()) as { ok?: boolean; error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Staff action failed.');
  }
  notifyServerDbMutated(null);
}

export async function registerStudentWithId(input: {
  studentId: string;
  displayName: string;
  department: string;
  yearOfStudy: string;
  collegeEmail?: string;
  password: string;
}): Promise<{ token: string; profile: UserProfile }> {
  const res = await fetch('/api/campus/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as {
    token?: string;
    profile?: StoredCampusAuth['profile'];
    error?: string;
  };
  if (!res.ok || !data.token || !data.profile) {
    throw new Error(data.error || 'Unable to register Student ID.');
  }
  const profile = hydrateDtoProfile(data.profile);
  saveStoredCampusAuth(data.token, profile);
  return { token: data.token, profile };
}

export async function loginStudentWithId(input: {
  studentId: string;
  password: string;
}): Promise<{ token: string; profile: UserProfile }> {
  const res = await fetch('/api/campus/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as {
    token?: string;
    profile?: StoredCampusAuth['profile'];
    error?: string;
  };
  if (!res.ok || !data.token || !data.profile) {
    throw new Error(data.error || 'Invalid College Student ID or password.');
  }
  const profile = hydrateDtoProfile(data.profile);
  saveStoredCampusAuth(data.token, profile);
  return { token: data.token, profile };
}

export async function exchangeGoogleSessionWithServer(input: {
  idToken: string;
}): Promise<{ token: string; profile: UserProfile; isBootstrappedAdmin: boolean }> {
  const res = await fetch('/api/auth/google', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as {
    token?: string;
    profile?: StoredCampusAuth['profile'];
    isBootstrappedAdmin?: boolean;
    error?: string;
    code?: string;
  };
  if (!res.ok || !data.token || !data.profile) {
    const err = new Error(data.error || 'Google authentication verification failed.') as Error & {
      code?: string;
    };
    err.code = data.code;
    throw err;
  }
  const profile = hydrateDtoProfile(data.profile);
  saveStoredCampusAuth(data.token, profile);
  return {
    token: data.token,
    profile,
    isBootstrappedAdmin: Boolean(data.isBootstrappedAdmin),
  };
}

export async function linkGoogleAccountWithServer(input: {
  campusToken: string;
  idToken: string;
}): Promise<{
  token: string;
  profile: UserProfile;
  googleEmail: string;
  isBootstrappedAdmin: boolean;
}> {
  const res = await fetch('/api/campus/link-google', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${input.campusToken}`,
    },
    body: JSON.stringify({ idToken: input.idToken }),
  });
  const data = (await res.json()) as {
    token?: string;
    profile?: StoredCampusAuth['profile'];
    googleEmail?: string;
    isBootstrappedAdmin?: boolean;
    error?: string;
  };
  if (!res.ok || !data.token || !data.profile) {
    throw new Error(data.error || 'Unable to connect Google account.');
  }
  const profile = hydrateDtoProfile(data.profile);
  saveStoredCampusAuth(data.token, profile);
  notifyServerDbMutated(data.profile);
  return {
    token: data.token,
    profile,
    googleEmail: data.googleEmail || profile.googleEmail || profile.email,
    isBootstrappedAdmin: Boolean(data.isBootstrappedAdmin),
  };
}

export async function unlinkGoogleAccountFromServer(
  campusToken: string
): Promise<UserProfile> {
  const res = await fetch('/api/campus/unlink-google', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${campusToken}`,
    },
  });
  const data = (await res.json()) as {
    ok?: boolean;
    profile?: StoredCampusAuth['profile'];
    error?: string;
  };
  if (!res.ok || !data.profile) {
    throw new Error(data.error || 'Unable to disconnect Google account.');
  }
  const profile = hydrateDtoProfile(data.profile);
  saveStoredCampusAuth(campusToken, profile);
  notifyServerDbMutated(data.profile);
  return profile;
}

export async function submitDirectQrReportToServer(input: {
  zone: string;
  blockFloor: string;
  isEmergency: boolean;
  captureMeta: CaptureMeta;
  title: string;
  description: string;
  wasteCategory: WasteCategory;
  severity: ReportSeverity;
  lat: number;
  lng: number;
  photoDataUrl: string;
  aiAnalysis: string;
  reporterName?: string;
  reporterRole?: string;
}): Promise<{ reportId: string; reporterName: string }> {
  const headers = await getAuthFetchHeaders(true);
  if (!headers.Authorization) {
    throw new Error('Sign in as a Student or Staff member to submit a report.');
  }
  const res = await fetch('/api/public/qr-report', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    reportId?: string;
    reporterName?: string;
    updatedProfile?: StoredCampusAuth['profile'] | null;
    error?: string;
  };
  if (!res.ok || !data.reportId) {
    throw new Error(data.error || 'Failed to submit campus report.');
  }
  notifyServerDbMutated(data.updatedProfile || null);
  return {
    reportId: data.reportId,
    reporterName: data.reporterName || 'SCITR Member',
  };
}

export const MAX_MEDIA_UPLOAD_BYTES = 20 * 1024 * 1024;
const FIRESTORE_INLINE_PHOTO_LIMIT = 450_000;

export async function uploadPhotoIfLarge(dataUrl: string): Promise<string> {
  const trimmed = (dataUrl || '').trim();
  if (!trimmed) return '';
  if (/^\/api\/media\/[a-f0-9-]+\.(jpg|png|webp|gif)$/.test(trimmed)) {
    return trimmed;
  }
  if (!trimmed.startsWith('data:image/')) {
    return '';
  }
  if (trimmed.length <= FIRESTORE_INLINE_PHOTO_LIMIT) {
    return trimmed;
  }
  const headers = await getAuthFetchHeaders(true);
  if (!headers.Authorization) {
    throw new Error('Sign in as a Student or Staff member to upload large images.');
  }
  const res = await fetch('/api/media/upload', {
    method: 'POST',
    headers,
    body: JSON.stringify({ dataUrl: trimmed }),
  });
  const data = (await res.json()) as { url?: string; error?: string };
  if (!res.ok || !data.url) {
    throw new Error(data.error || 'Failed to upload image (max 20MB).');
  }
  return data.url;
}

function hydrateSnapshotDto(data: {
  reports?: (Omit<WasteReport, 'createdAt' | 'updatedAt'> & {
    createdAtMs?: number;
    updatedAtMs?: number;
  })[];
  bins?: (Omit<BinStation, 'lastEmptiedAt' | 'updatedAt'> & {
    lastEmptiedMs?: number;
    updatedAtMs?: number;
  })[];
  logs?: (Omit<ComplianceLog, 'createdAt' | 'updatedAt'> & {
    createdAtMs?: number;
    updatedAtMs?: number;
  })[];
  leaderboard?: (Omit<LeaderboardEntry, 'updatedAt'> & {
    updatedAtMs?: number;
  })[];
  notifications?: (Omit<CampusNotification, 'createdAt' | 'updatedAt'> & {
    createdAtMs?: number;
    updatedAtMs?: number;
  })[];
  staffNotifications?: (Omit<CampusNotification, 'createdAt' | 'updatedAt'> & {
    createdAtMs?: number;
    updatedAtMs?: number;
  })[];
  myRewards?: (Omit<RewardRedemption, 'createdAt' | 'updatedAt'> & {
    createdAtMs?: number;
    updatedAtMs?: number;
  })[];
  userProfile?: StoredCampusAuth['profile'] | null;
}) {
  return {
    reports: (data.reports || []).map((r) => ({
      ...r,
      createdAt: Timestamp.fromMillis(r.createdAtMs || Date.now()),
      updatedAt: Timestamp.fromMillis(r.updatedAtMs || Date.now()),
    })),
    bins: (data.bins || []).map((b) => ({
      ...b,
      lastEmptiedAt: Timestamp.fromMillis(b.lastEmptiedMs || Date.now()),
      updatedAt: Timestamp.fromMillis(b.updatedAtMs || Date.now()),
    })),
    logs: (data.logs || []).map((l) => ({
      ...l,
      createdAt: Timestamp.fromMillis(l.createdAtMs || Date.now()),
      updatedAt: Timestamp.fromMillis(l.updatedAtMs || Date.now()),
    })),
    leaderboard: (data.leaderboard || []).map((e) => ({
      ...e,
      updatedAt: Timestamp.fromMillis(e.updatedAtMs || Date.now()),
    })),
    notifications: (data.notifications || []).map((n) => ({
      ...n,
      createdAt: Timestamp.fromMillis(n.createdAtMs || Date.now()),
      updatedAt: Timestamp.fromMillis(n.updatedAtMs || Date.now()),
    })),
    staffNotifications: (data.staffNotifications || []).map((n) => ({
      ...n,
      createdAt: Timestamp.fromMillis(n.createdAtMs || Date.now()),
      updatedAt: Timestamp.fromMillis(n.updatedAtMs || Date.now()),
    })),
    myRewards: (data.myRewards || []).map((rw) => ({
      ...rw,
      createdAt: Timestamp.fromMillis(rw.createdAtMs || Date.now()),
      updatedAt: Timestamp.fromMillis(rw.updatedAtMs || Date.now()),
    })),
    userProfile: data.userProfile
      ? ({
          ...data.userProfile,
          createdAt: Timestamp.fromMillis(data.userProfile.createdAtMs || Date.now()),
          updatedAt: Timestamp.fromMillis(data.userProfile.updatedAtMs || Date.now()),
        } as UserProfile)
      : null,
  };
}

export async function fetchWorkspaceSnapshotFromServer(
  campusToken?: string | null,
  staffToken?: string | null
) {
  let primary = campusToken || staffToken || '';
  if (!primary && auth.currentUser && !auth.currentUser.isAnonymous) {
    try {
      primary = await auth.currentUser.getIdToken();
    } catch {
      primary = '';
    }
  }
  if (!primary) {
    throw new Error('No active student or staff session.');
  }
  const headers: Record<string, string> = {
    Authorization: `Bearer ${primary}`,
  };
  if (staffToken) {
    headers['x-staff-token'] = staffToken;
  }
  const res = await fetch('/api/db/workspace-snapshot', {
    headers,
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error('Unable to load workspace data from server database.');
  }
  const data = await res.json();
  return hydrateSnapshotDto(data);
}

export async function fetchPublicCampusFeedFromServer() {
  const headers = await getAuthFetchHeaders(false);
  if (!headers.Authorization) {
    throw new Error('Sign in required to load campus feed.');
  }
  const res = await fetch('/api/public/campus-feed', { headers, cache: 'no-store' });
  if (!res.ok) {
    throw new Error('Unable to load shared campus feed.');
  }
  const data = await res.json();
  return hydrateSnapshotDto(data);
}

function mirrorToServerDb(
  entity:
    | 'report'
    | 'bin'
    | 'compliance_log'
    | 'notification'
    | 'notification_read'
    | 'leaderboard'
    | 'reward',
  payload: Record<string, unknown>
): void {
  if (typeof fetch !== 'function') return;
  void getAuthFetchHeaders(true)
    .then((headers) => {
      if (!headers.Authorization) return;
      return fetch('/api/db/sync', {
        method: 'POST',
        headers,
        body: JSON.stringify({ entity, payload }),
      });
    })
    .catch(() => {
      // Non-fatal: Firestore remains primary and SQLite sync retries on next action
    });
}

export async function fetchAuthoritySnapshotFromServer(token: string): Promise<{
  reports: WasteReport[];
  bins: BinStation[];
  logs: ComplianceLog[];
  leaderboard: LeaderboardEntry[];
  notifications: CampusNotification[];
}> {
  const res = await fetch('/api/db/authority-snapshot', {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error('Unable to load persisted campus snapshot.');
  }
  const data = await res.json();
  const hydrated = hydrateSnapshotDto(data);
  return {
    reports: hydrated.reports,
    bins: hydrated.bins,
    logs: hydrated.logs,
    leaderboard: hydrated.leaderboard,
    notifications: hydrated.notifications,
  };
}

export function normalizeScitStudentId(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isValidScitStudentId(studentId: string): boolean {
  const clean = normalizeScitStudentId(studentId);
  return (
    clean.length >= 4 &&
    clean.length <= 20 &&
    /^[A-Z0-9]+$/.test(clean) &&
    /\d/.test(clean)
  );
}

export function isValidStudentIdOrEmail(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.includes('@')) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
  }
  return isValidScitStudentId(trimmed);
}

export function studentIdToCampusEmail(studentId: string): string {
  const clean = normalizeScitStudentId(studentId).toLowerCase();
  return `${clean}@student.scit.edu`;
}

export async function ensureUserProfile(
  user: User,
  registrationMeta?: {
    studentId?: string;
    displayName?: string;
    department?: string;
    yearOfStudy?: string;
    section?: string;
    residenceType?: ResidenceType;
  }
): Promise<UserProfile> {
  const userPath = `users/${user.uid}`;
  const leaderboardPath = `leaderboard/${user.uid}`;
  const isBootstrapped =
    user.emailVerified && user.email === BOOTSTRAPPED_ADMIN_EMAIL;

  let isAdminDoc = false;
  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    isAdminDoc = adminSnap.exists();
  } catch {
    isAdminDoc = false;
  }

  let existingProfile: UserProfile | null = null;
  try {
    const userSnap = await getDoc(doc(db, 'users', user.uid));
    if (userSnap.exists()) {
      existingProfile = userSnap.data() as UserProfile;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  const emailLocalPart = user.email?.split('@')[0] || '';
  const inferredStudentId = user.email?.endsWith('@student.scit.edu')
    ? normalizeScitStudentId(emailLocalPart)
    : '';
  const initialStudentId = normalizeScitStudentId(
    registrationMeta?.studentId || inferredStudentId || ''
  ).slice(0, 32);

  const displayName = (
    registrationMeta?.displayName ||
    user.displayName ||
    (initialStudentId ? `SCIT ${initialStudentId}` : emailLocalPart) ||
    'SCIT Member'
  ).slice(0, 80);
  const email = (user.email || 'member@scit.edu').slice(0, 120);
  const department = (registrationMeta?.department || 'B.Tech CSE').slice(0, 60);
  const yearOfStudy = (registrationMeta?.yearOfStudy || '1st Year').slice(0, 32);
  const section = (registrationMeta?.section || '').slice(0, 24);
  const residenceType: ResidenceType =
    registrationMeta?.residenceType || 'Day Scholar';

  if (!existingProfile) {
    const newProfilePayload = {
      uid: user.uid,
      displayName,
      email,
      studentId: initialStudentId,
      department,
      yearOfStudy,
      section,
      phone: '',
      residenceType,
      campusBlock: CAMPUS_ZONES[0].name,
      role: isBootstrapped || isAdminDoc ? 'admin' : 'student',
      greenPoints: 0,
      reportsCount: 0,
      verifiedCount: 0,
      completedModules: [] as string[],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'users', user.uid), newProfilePayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }

    try {
      const lbSnap = await getDoc(doc(db, 'leaderboard', user.uid));
      if (!lbSnap.exists()) {
        const lbEntry = {
          uid: user.uid,
          displayName,
          studentId: initialStudentId,
          department,
          greenPoints: 0,
          reportsCount: 0,
          verifiedCount: 0,
          badges: [],
        };
        await setDoc(doc(db, 'leaderboard', user.uid), {
          ...lbEntry,
          updatedAt: serverTimestamp(),
        });
        mirrorToServerDb('leaderboard', lbEntry);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, leaderboardPath);
    }

    const freshSnap = await getDoc(doc(db, 'users', user.uid));
    return freshSnap.data() as UserProfile;
  }

  // Sync displayName, studentId, department, or bootstrapped admin role if supplied/needed
  const explicitName = registrationMeta?.displayName
    ? registrationMeta.displayName.trim().slice(0, 80)
    : '';
  const explicitStudentId = registrationMeta?.studentId
    ? normalizeScitStudentId(registrationMeta.studentId).slice(0, 32)
    : '';
  const explicitDept = registrationMeta?.department
    ? registrationMeta.department.trim().slice(0, 60)
    : '';
  const nextDisplayName =
    explicitName.length >= 2 ? explicitName : existingProfile.displayName;
  const nextStudentId =
    explicitStudentId || existingProfile.studentId || initialStudentId || '';
  const nextDepartment = explicitDept || existingProfile.department;

  const needsProfileSync =
    nextDisplayName !== existingProfile.displayName ||
    typeof existingProfile.studentId !== 'string' ||
    nextStudentId !== existingProfile.studentId ||
    (explicitDept.length >= 2 && explicitDept !== existingProfile.department);
  const needsAdminUpgrade =
    (isBootstrapped || isAdminDoc) && existingProfile.role !== 'admin';

  if (needsProfileSync || needsAdminUpgrade) {
    try {
      const patch: Record<string, unknown> = {
        displayName: nextDisplayName,
        studentId: nextStudentId,
        department: nextDepartment,
        updatedAt: serverTimestamp(),
      };
      if (needsAdminUpgrade) {
        patch.role = 'admin';
      }
      await updateDoc(doc(db, 'users', user.uid), patch);
      existingProfile = {
        ...existingProfile,
        displayName: nextDisplayName,
        studentId: nextStudentId,
        department: nextDepartment,
        role: needsAdminUpgrade ? 'admin' : existingProfile.role,
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    }
  }

  // Ensure leaderboard entry exists and matches displayName / studentId / department
  try {
    const lbSnap = await getDoc(doc(db, 'leaderboard', user.uid));
    const safeStudentId = existingProfile.studentId || '';
    if (!lbSnap.exists()) {
      await setDoc(doc(db, 'leaderboard', user.uid), {
        uid: user.uid,
        displayName: existingProfile.displayName,
        studentId: safeStudentId,
        department: existingProfile.department,
        greenPoints: existingProfile.greenPoints,
        reportsCount: existingProfile.reportsCount,
        verifiedCount: existingProfile.verifiedCount,
        badges: computeBadges(existingProfile.greenPoints),
        updatedAt: serverTimestamp(),
      });
    } else if (
      lbSnap.data().displayName !== existingProfile.displayName ||
      typeof lbSnap.data().studentId !== 'string' ||
      lbSnap.data().studentId !== safeStudentId ||
      lbSnap.data().department !== existingProfile.department
    ) {
      await updateDoc(doc(db, 'leaderboard', user.uid), {
        displayName: existingProfile.displayName,
        studentId: safeStudentId,
        department: existingProfile.department,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-fatal if already handled
  }

  return existingProfile;
}

export async function seedCampusBaselineIfEmpty(profile: UserProfile): Promise<void> {
  if (profile.role !== 'admin') return;

  const binSeeds: {
    id: string;
    name: string;
    zone: string;
    lat: number;
    lng: number;
    categories: WasteCategory[];
    fillLevel: number;
    status: BinStatus;
  }[] = [
    {
      id: 'bin-academic-quad',
      name: 'Main Academic Block Quadrangle Station',
      zone: CAMPUS_ZONES[0].name,
      lat: CAMPUS_ZONES[0].lat,
      lng: CAMPUS_ZONES[0].lng,
      categories: ['wet', 'dry', 'sanitary', 'hazardous'],
      fillLevel: 0,
      status: 'normal',
    },
    {
      id: 'bin-hostel-a',
      name: 'Abdul Kalam Block Labs 4-Stream Bay',
      zone: CAMPUS_ZONES[1].name,
      lat: CAMPUS_ZONES[1].lat,
      lng: CAMPUS_ZONES[1].lng,
      categories: ['wet', 'dry', 'sanitary', 'hazardous'],
      fillLevel: 0,
      status: 'normal',
    },
    {
      id: 'bin-central-library',
      name: 'SCITR Central Library & Seminar Station',
      zone: CAMPUS_ZONES[2].name,
      lat: CAMPUS_ZONES[2].lat,
      lng: CAMPUS_ZONES[2].lng,
      categories: ['dry', 'sanitary'],
      fillLevel: 0,
      status: 'normal',
    },
    {
      id: 'bin-cafeteria-east',
      name: 'SCITR Central Canteen Wet & Dry Hub',
      zone: CAMPUS_ZONES[3].name,
      lat: CAMPUS_ZONES[3].lat,
      lng: CAMPUS_ZONES[3].lng,
      categories: ['wet', 'dry'],
      fillLevel: 0,
      status: 'normal',
    },
    {
      id: 'bin-hostel-b',
      name: 'Student Hostel & Mess Station',
      zone: CAMPUS_ZONES[4].name,
      lat: CAMPUS_ZONES[4].lat,
      lng: CAMPUS_ZONES[4].lng,
      categories: ['wet', 'dry', 'sanitary'],
      fillLevel: 0,
      status: 'normal',
    },
    {
      id: 'bin-sports-ground',
      name: 'Sports Grounds & Courts Bin Station',
      zone: CAMPUS_ZONES[5].name,
      lat: CAMPUS_ZONES[5].lat,
      lng: CAMPUS_ZONES[5].lng,
      categories: ['wet', 'dry'],
      fillLevel: 0,
      status: 'normal',
    },
    {
      id: 'bin-main-gate-bus',
      name: 'Main Gate & Bus Bay Station',
      zone: CAMPUS_ZONES[6].name,
      lat: CAMPUS_ZONES[6].lat,
      lng: CAMPUS_ZONES[6].lng,
      categories: ['wet', 'dry'],
      fillLevel: 0,
      status: 'normal',
    },
    {
      id: 'bin-owc-bay',
      name: 'RO Water & Composting Intake Bay',
      zone: CAMPUS_ZONES[7].name,
      lat: CAMPUS_ZONES[7].lat,
      lng: CAMPUS_ZONES[7].lng,
      categories: ['wet'],
      fillLevel: 0,
      status: 'normal',
    },
  ];

  try {
    const binsSnap = await getDocs(query(collection(db, 'bins'), limit(10))).catch(
      (err) => handleFirestoreError(err, OperationType.LIST, 'bins')
    );
    if (binsSnap.empty) {
      for (const b of binSeeds) {
        await setDoc(doc(db, 'bins', b.id), {
          ...b,
          lastEmptiedAt: Timestamp.now(),
          updatedAt: serverTimestamp(),
        });
        mirrorToServerDb('bin', b);
      }
    } else {
      // Relocate legacy coordinates and rename any legacy gym bin station to SCIT Central Library
      const existingById = new Map<string, BinStation>();
      binsSnap.docs.forEach((d) => {
        existingById.set(d.id, d.data() as BinStation);
      });
      const legacyGymBin = existingById.get('bin-sports-gym');
      if (legacyGymBin) {
        await deleteDoc(doc(db, 'bins', 'bin-sports-gym'));
      }
      for (const b of binSeeds) {
        const current = existingById.get(b.id);
        if (!current) {
          await setDoc(doc(db, 'bins', b.id), {
            ...b,
            lastEmptiedAt: Timestamp.now(),
            updatedAt: serverTimestamp(),
          });
          mirrorToServerDb('bin', b);
        } else if (
          Math.abs(current.lat - b.lat) > 0.00015 ||
          Math.abs(current.lng - b.lng) > 0.00015 ||
          current.zone !== b.zone ||
          current.name !== b.name
        ) {
          await updateDoc(doc(db, 'bins', b.id), {
            name: b.name,
            zone: b.zone,
            lat: b.lat,
            lng: b.lng,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'bins');
  }
}

export function subscribeUserProfile(
  uid: string,
  onChange: (profile: UserProfile | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      onChange(snap.exists() ? (snap.data() as UserProfile) : null);
    },
    (err) => reportFirestoreListenerError(err, OperationType.GET, path, onError)
  );
}

export function subscribeReports(
  onChange: (reports: WasteReport[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'reports';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      onChange(snap.docs.map((d) => d.data() as WasteReport));
    },
    (err) => reportFirestoreListenerError(err, OperationType.LIST, path, onError)
  );
}

export function subscribeBins(
  onChange: (bins: BinStation[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'bins';
  const q = query(collection(db, path), orderBy('name', 'asc'));
  return onSnapshot(
    q,
    (snap) => {
      onChange(snap.docs.map((d) => d.data() as BinStation));
    },
    (err) => reportFirestoreListenerError(err, OperationType.LIST, path, onError)
  );
}

export function subscribeComplianceLogs(
  onChange: (logs: ComplianceLog[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'compliance_logs';
  const q = query(collection(db, path), orderBy('dateStr', 'desc'), limit(365));
  return onSnapshot(
    q,
    (snap) => {
      onChange(snap.docs.map((d) => d.data() as ComplianceLog));
    },
    (err) => reportFirestoreListenerError(err, OperationType.LIST, path, onError)
  );
}

export function subscribeLeaderboard(
  onChange: (entries: LeaderboardEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'leaderboard';
  const q = query(collection(db, path), orderBy('greenPoints', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      onChange(snap.docs.map((d) => d.data() as LeaderboardEntry));
    },
    (err) => reportFirestoreListenerError(err, OperationType.LIST, path, onError)
  );
}

export function subscribeMyRewards(
  uid: string,
  onChange: (rewards: RewardRedemption[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'rewards';
  // Avoid requiring a composite Firestore index on (userUid, createdAt); sort client-side
  const q = query(collection(db, path), where('userUid', '==', uid), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as RewardRedemption)
        .sort((a, b) => {
          const tA = a.createdAt?.toMillis?.() ?? 0;
          const tB = b.createdAt?.toMillis?.() ?? 0;
          return tB - tA;
        })
        .slice(0, 100);
      onChange(items);
    },
    (err) => reportFirestoreListenerError(err, OperationType.LIST, path, onError)
  );
}

export function subscribeNotifications(
  targetRole: NotificationTargetRole,
  onChange: (notifications: CampusNotification[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'notifications';
  const q = query(
    collection(db, path),
    where('targetRole', '==', targetRole),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as CampusNotification)
        .sort((a, b) => {
          const tA = a.createdAt?.toMillis?.() ?? 0;
          const tB = b.createdAt?.toMillis?.() ?? 0;
          return tB - tA;
        });
      onChange(items);
    },
    (err) => reportFirestoreListenerError(err, OperationType.LIST, path, onError)
  );
}

async function createCampusNotification(input: {
  targetRole: NotificationTargetRole;
  type: NotificationType;
  reportId: string;
  zone: string;
  title: string;
  message: string;
  severity: ReportSeverity;
  actorUid: string;
  actorName: string;
}): Promise<void> {
  const notifId = sanitizeId(
    `notif-${input.targetRole}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  );
  try {
    const notifDoc = {
      id: notifId,
      targetRole: input.targetRole,
      type: input.type,
      reportId: sanitizeId(input.reportId),
      zone: input.zone.slice(0, 80),
      title: input.title.slice(0, 140),
      message: input.message.slice(0, 320),
      severity: input.severity,
      actorUid: sanitizeId(input.actorUid),
      actorName: (input.actorName || 'SCITR Member').slice(0, 80),
      read: false,
    };
    await setDoc(doc(db, 'notifications', notifId), {
      ...notifDoc,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    mirrorToServerDb('notification', notifDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notifications/${notifId}`);
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  const cleanId = sanitizeId(notifId);
  if (!cleanId) return;
  if (!auth.currentUser && getActiveStaffToken()) {
    await postStaffAction('mark_notification_read', { id: cleanId });
    return;
  }
  try {
    await updateDoc(doc(db, 'notifications', cleanId), {
      read: true,
      updatedAt: serverTimestamp(),
    });
    mirrorToServerDb('notification_read', { id: cleanId });
  } catch (err) {
    if (getActiveStaffToken()) {
      await postStaffAction('mark_notification_read', { id: cleanId });
      return;
    }
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${cleanId}`);
  }
}

export async function markAllNotificationsRead(
  items: CampusNotification[]
): Promise<void> {
  const unread = items.filter((n) => !n.read).slice(0, 25);
  if (unread.length === 0) return;
  if (!auth.currentUser && getActiveStaffToken()) {
    await postStaffAction('mark_all_notifications_read', {
      ids: unread.map((n) => n.id),
    });
    return;
  }
  await Promise.all(unread.map((n) => markNotificationRead(n.id)));
}

export function getReportElapsedMinutes(report: WasteReport): number {
  const createdMs = report.createdAt?.toMillis?.() ?? 0;
  if (!createdMs) return 0;
  return Math.max(0, Math.floor((Date.now() - createdMs) / 60000));
}

export function isReportOverdue(report: WasteReport): boolean {
  if (report.status !== 'reported' && report.status !== 'assigned') {
    return false;
  }
  const slaMinutes = REPORT_CLEANUP_SLA_MINUTES[report.severity] ?? 120;
  return getReportElapsedMinutes(report) >= slaMinutes;
}

export async function createWasteReport(input: {
  profile: UserProfile;
  zone: string;
  blockFloor: string;
  isEmergency: boolean;
  captureMeta: CaptureMeta;
  title: string;
  description: string;
  wasteCategory: WasteCategory;
  severity: ReportSeverity;
  lat: number;
  lng: number;
  photoDataUrl: string;
  aiAnalysis: string;
}): Promise<string> {
  if (!Number.isFinite(input.lat) || !Number.isFinite(input.lng)) {
    throw new Error(
      `Live GPS coordinates are compulsory. You must be within ${SCIT_GEOFENCE_RADIUS_METERS}m of SCIT college campus to submit a report.`
    );
  }
  const geofence = evaluateScitGeofence(input.lat, input.lng);
  if (!geofence.insideCampus) {
    throw new Error(
      `Compulsory college location check failed (${geofence.distanceMeters}m away). You must be within ${SCIT_GEOFENCE_RADIUS_METERS}m of SCIT college campus to report.`
    );
  }

  const enforcedMeta: CaptureMeta = {
    captureSource: input.captureMeta.captureSource,
    capturedAtIso: input.captureMeta.capturedAtIso,
    distanceMeters: geofence.distanceMeters,
    geofenceStatus: 'inside_campus',
  };

  if (input.profile.uid.startsWith('campus-') || !auth.currentUser) {
    const res = await submitDirectQrReportToServer({
      zone: input.zone,
      blockFloor: input.blockFloor,
      isEmergency: input.isEmergency,
      captureMeta: enforcedMeta,
      title: input.title,
      description: input.description,
      wasteCategory: input.wasteCategory,
      severity: input.severity,
      lat: input.lat,
      lng: input.lng,
      photoDataUrl: input.photoDataUrl,
      aiAnalysis: input.aiAnalysis,
      reporterName: input.profile.displayName,
      reporterRole: input.profile.department || 'SCITR Member',
    });
    return res.reportId;
  }

  const reportId = sanitizeId(`rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const reportPath = `reports/${reportId}`;

  const safePhotoRef = await uploadPhotoIfLarge(input.photoDataUrl);

  const payload = {
    id: reportId,
    reporterUid: input.profile.uid,
    reporterName: input.profile.displayName.slice(0, 80),
    zone: input.zone.slice(0, 80),
    blockFloor: input.blockFloor.trim().slice(0, 40),
    isEmergency: Boolean(input.isEmergency),
    captureMeta: {
      captureSource: enforcedMeta.captureSource,
      capturedAtIso: enforcedMeta.capturedAtIso.slice(0, 40),
      distanceMeters: enforcedMeta.distanceMeters,
      geofenceStatus: 'inside_campus' as const,
    },
    studentVerifyNote: '',
    title: input.title.trim().slice(0, 120),
    description: input.description.trim().slice(0, 2000),
    wasteCategory: input.wasteCategory,
    severity: input.isEmergency ? ('critical' as ReportSeverity) : input.severity,
    lat: Number(input.lat),
    lng: Number(input.lng),
    photoDataUrl: safePhotoRef,
    aiAnalysis: input.aiAnalysis.slice(0, 1200),
    status: 'reported' as ReportStatus,
    resolutionNote: '',
    resolutionPhotoDataUrl: '',
    verifiedByUid: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'reports', reportId), payload);
    mirrorToServerDb('report', {
      ...payload,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, reportPath);
  }

  // Send immediate real-time notification to Staff / Housekeeping
  try {
    const catLabel = (CATEGORY_META[input.wasteCategory] || CATEGORY_META.dry).label;
    await createCampusNotification({
      targetRole: 'staff',
      type: 'new_report',
      reportId,
      zone: input.zone,
      title: `New Student Report: ${input.title.trim()}`,
      message: `${input.profile.displayName} reported ${catLabel} at ${input.zone}${
        input.blockFloor ? ` (${input.blockFloor})` : ''
      }.`,
      severity: input.isEmergency ? 'critical' : input.severity,
      actorUid: input.profile.uid,
      actorName: input.profile.displayName,
    });
  } catch {
    // Non-fatal if notification write fails
  }

  // Award +10 Green Points immediately for submitting a verified geotagged report
  const nextPoints = input.profile.greenPoints + 10;
  try {
    await updateDoc(doc(db, 'users', input.profile.uid), {
      greenPoints: increment(10),
      reportsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'leaderboard', input.profile.uid), {
      greenPoints: increment(10),
      reportsCount: increment(1),
      badges: computeBadges(nextPoints),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${input.profile.uid}`);
  }

  return reportId;
}

export async function advanceReportStatus(input: {
  report: WasteReport;
  nextStatus: ReportStatus;
  resolutionNote: string;
  resolutionPhotoDataUrl: string;
  adminUid: string;
}): Promise<void> {
  if (input.adminUid.startsWith('staff-') || !auth.currentUser) {
    await postStaffAction('advance_report', {
      reportId: input.report.id,
      nextStatus: input.nextStatus,
      resolutionNote: input.resolutionNote.trim().slice(0, 1200),
      resolutionPhotoDataUrl: input.resolutionPhotoDataUrl,
    });
    return;
  }

  const safeResolutionPhoto = input.resolutionPhotoDataUrl
    ? await uploadPhotoIfLarge(input.resolutionPhotoDataUrl)
    : '';
  const reportPath = `reports/${input.report.id}`;
  const isVerifyingNow =
    input.nextStatus === 'verified' && input.report.status !== 'verified';

  try {
    const updatedFields = {
      status: input.nextStatus,
      resolutionNote: input.resolutionNote.trim().slice(0, 1200),
      resolutionPhotoDataUrl: safeResolutionPhoto,
      verifiedByUid:
        input.nextStatus === 'cleaned' || isVerifyingNow
          ? input.adminUid
          : input.report.verifiedByUid,
    };
    await updateDoc(doc(db, 'reports', input.report.id), {
      ...updatedFields,
      updatedAt: serverTimestamp(),
    });
    mirrorToServerDb('report', {
      ...input.report,
      ...updatedFields,
      createdAtMs: input.report.createdAt?.toMillis?.() || Date.now(),
      updatedAtMs: Date.now(),
    });
  } catch (err) {
    if (getActiveStaffToken()) {
      await postStaffAction('advance_report', {
        reportId: input.report.id,
        nextStatus: input.nextStatus,
        resolutionNote: input.resolutionNote.trim().slice(0, 1200),
        resolutionPhotoDataUrl: safeResolutionPhoto || input.resolutionPhotoDataUrl,
      });
      return;
    }
    handleFirestoreError(err, OperationType.UPDATE, reportPath);
  }

  if (isVerifyingNow) {
    try {
      const reporterLbSnap = await getDoc(
        doc(db, 'leaderboard', input.report.reporterUid)
      );
      const currentPoints = reporterLbSnap.exists()
        ? (reporterLbSnap.data() as LeaderboardEntry).greenPoints
        : 0;
      const nextPoints = currentPoints + 25;

      await updateDoc(doc(db, 'users', input.report.reporterUid), {
        greenPoints: increment(25),
        verifiedCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'leaderboard', input.report.reporterUid), {
        greenPoints: increment(25),
        verifiedCount: increment(1),
        badges: computeBadges(nextPoints),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `users/${input.report.reporterUid}`
      );
    }
  }
}

export async function submitStudentVerification(input: {
  report: WasteReport;
  profile: UserProfile;
  approved: boolean;
  note: string;
}): Promise<void> {
  if (input.profile.uid.startsWith('campus-') || !auth.currentUser) {
    await postCampusAction('student_verify', {
      reportId: input.report.id,
      approved: input.approved,
      note: input.note.trim().slice(0, 1000),
    });
    return;
  }

  const reportPath = `reports/${input.report.id}`;
  const nextStatus: ReportStatus = input.approved ? 'verified' : 'escalated';
  const cleanNote = (
    input.note.trim() ||
    (input.approved
      ? 'Student inspected Before/After photos and confirmed area is clean.'
      : 'Student inspected After photo and flagged area as still dirty. Escalated to Dean/Principal.')
  ).slice(0, 1000);

  try {
    await updateDoc(doc(db, 'reports', input.report.id), {
      status: nextStatus,
      studentVerifyNote: cleanNote,
      updatedAt: serverTimestamp(),
    });
    mirrorToServerDb('report', {
      ...input.report,
      status: nextStatus,
      studentVerifyNote: cleanNote,
      createdAtMs: input.report.createdAt?.toMillis?.() || Date.now(),
      updatedAtMs: Date.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, reportPath);
  }

  if (input.approved) {
    const nextPoints = input.profile.greenPoints + 25;
    try {
      await updateDoc(doc(db, 'users', input.profile.uid), {
        greenPoints: increment(25),
        verifiedCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'leaderboard', input.profile.uid), {
        greenPoints: increment(25),
        verifiedCount: increment(1),
        badges: computeBadges(nextPoints),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `users/${input.profile.uid}`
      );
    }
  } else {
    // Cleaning staff did not clean properly — send notification to Higher Authority
    try {
      await createCampusNotification({
        targetRole: 'authority',
        type: 'uncleaned_escalation',
        reportId: input.report.id,
        zone: input.report.zone,
        title: `Uncleaned Spot Escalated: ${input.report.title}`,
        message: `Cleaning staff did not clean ${input.report.zone} properly. Reported by ${input.profile.displayName}: "${cleanNote}"`,
        severity: 'critical',
        actorUid: input.profile.uid,
        actorName: input.profile.displayName,
      });
    } catch {
      // Non-fatal if notification write fails
    }
  }
}

export async function escalateUncleanedReportToAuthority(input: {
  report: WasteReport;
  profile: UserProfile;
  reason?: string;
}): Promise<void> {
  if (input.report.status === 'verified' || input.report.status === 'escalated') {
    return;
  }
  if (input.profile.uid.startsWith('campus-') || !auth.currentUser) {
    await postCampusAction('escalate', {
      reportId: input.report.id,
      reason: input.reason || '',
    });
    return;
  }

  const reportPath = `reports/${input.report.id}`;
  const cleanReason = (
    input.reason?.trim() ||
    `Cleaning staff has not cleaned ${input.report.zone}. Escalated to Higher Authority for immediate action.`
  ).slice(0, 1000);

  try {
    await updateDoc(doc(db, 'reports', input.report.id), {
      status: 'escalated' as ReportStatus,
      studentVerifyNote: cleanReason,
      updatedAt: serverTimestamp(),
    });
    mirrorToServerDb('report', {
      ...input.report,
      status: 'escalated',
      studentVerifyNote: cleanReason,
      createdAtMs: input.report.createdAt?.toMillis?.() || Date.now(),
      updatedAtMs: Date.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, reportPath);
  }

  try {
    await createCampusNotification({
      targetRole: 'authority',
      type: 'uncleaned_escalation',
      reportId: input.report.id,
      zone: input.report.zone,
      title: `Staff Did Not Clean: ${input.report.title}`,
      message: `${input.report.zone} remains uncleaned by staff. Escalated by ${input.profile.displayName}: "${cleanReason}"`,
      severity: 'critical',
      actorUid: input.profile.uid,
      actorName: input.profile.displayName,
    });
  } catch {
    // Non-fatal if notification write fails
  }
}

export async function awardScannerPoints(
  profile: UserProfile,
  points = 2
): Promise<void> {
  if (profile.uid === 'public-guest') {
    return;
  }
  if (profile.uid.startsWith('campus-') || !auth.currentUser) {
    await postCampusAction('scanner_points', { points });
    return;
  }
  const nextPoints = profile.greenPoints + points;
  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      greenPoints: increment(points),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'leaderboard', profile.uid), {
      greenPoints: increment(points),
      badges: computeBadges(nextPoints),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
  }
}

export async function updateBinStatus(input: {
  bin: BinStation;
  fillLevel: number;
  status: BinStatus;
  markEmptied?: boolean;
}): Promise<void> {
  const clampedFill = Math.min(100, Math.max(0, Math.round(input.fillLevel)));
  if (!auth.currentUser) {
    if (getActiveStaffToken()) {
      await postStaffAction('update_bin', {
        id: input.bin.id,
        fillLevel: clampedFill,
        status: input.status,
        markEmptied: Boolean(input.markEmptied),
      });
    } else if (readStoredCampusAuth()?.token) {
      await postCampusAction('update_bin', {
        id: input.bin.id,
        fillLevel: clampedFill,
        status: input.status,
        markEmptied: Boolean(input.markEmptied),
      });
    } else {
      if (input.status !== 'nearly_full' && input.status !== 'overflow') {
        throw new Error('Please sign in as Staff to mark a bin emptied.');
      }
      const headers = await getAuthFetchHeaders(true);
      const res = await fetch('/api/public/flag-bin', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          id: input.bin.id,
          fillLevel: clampedFill,
          status: input.status,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Unable to flag bin status.');
      }
      notifyServerDbMutated(null);
    }
    return;
  }

  const path = `bins/${input.bin.id}`;
  try {
    if (input.markEmptied) {
      await updateDoc(doc(db, 'bins', input.bin.id), {
        fillLevel: clampedFill,
        status: input.status,
        lastEmptiedAt: Timestamp.now(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'bins', input.bin.id), {
        fillLevel: clampedFill,
        status: input.status,
        updatedAt: serverTimestamp(),
      });
    }
    mirrorToServerDb('bin', {
      ...input.bin,
      fillLevel: clampedFill,
      status: input.status,
      markEmptied: Boolean(input.markEmptied),
    });
  } catch (err) {
    if (getActiveStaffToken()) {
      await postStaffAction('update_bin', {
        id: input.bin.id,
        fillLevel: clampedFill,
        status: input.status,
        markEmptied: Boolean(input.markEmptied),
      });
      return;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function upsertComplianceLog(input: {
  dateStr: string;
  wetKg: number;
  dryKg: number;
  sanitaryKg: number;
  hazardousKg: number;
  compostedOnSiteKg: number;
  compostYieldKg: number;
  owcStatus: OwcStatus;
  segregationRate: number;
  notes: string;
  verifiedForAudit: boolean;
  adminProfile: UserProfile;
}): Promise<void> {
  if (input.adminProfile.uid.startsWith('staff-') || !auth.currentUser) {
    await postStaffAction('upsert_log', {
      dateStr: input.dateStr,
      wetKg: Number(input.wetKg) || 0,
      dryKg: Number(input.dryKg) || 0,
      sanitaryKg: Number(input.sanitaryKg) || 0,
      hazardousKg: Number(input.hazardousKg) || 0,
      compostedOnSiteKg: Number(input.compostedOnSiteKg) || 0,
      compostYieldKg: Number(input.compostYieldKg) || 0,
      owcStatus: input.owcStatus,
      segregationRate: Math.min(100, Math.max(0, Number(input.segregationRate) || 0)),
      notes: input.notes.trim().slice(0, 1500),
      verifiedForAudit: input.verifiedForAudit,
    });
    return;
  }

  const logId = sanitizeId(input.dateStr);
  const path = `compliance_logs/${logId}`;
  try {
    const existing = await getDoc(doc(db, 'compliance_logs', logId));
    if (existing.exists()) {
      await updateDoc(doc(db, 'compliance_logs', logId), {
        wetKg: Number(input.wetKg),
        dryKg: Number(input.dryKg),
        sanitaryKg: Number(input.sanitaryKg),
        hazardousKg: Number(input.hazardousKg),
        compostedOnSiteKg: Number(input.compostedOnSiteKg),
        compostYieldKg: Number(input.compostYieldKg),
        owcStatus: input.owcStatus,
        segregationRate: Math.min(100, Math.max(0, Number(input.segregationRate))),
        loggedByUid: input.adminProfile.uid,
        loggedByName: input.adminProfile.displayName.slice(0, 80),
        notes: input.notes.trim().slice(0, 1500),
        verifiedForAudit: input.verifiedForAudit,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'compliance_logs', logId), {
        id: logId,
        dateStr: input.dateStr,
        wetKg: Number(input.wetKg),
        dryKg: Number(input.dryKg),
        sanitaryKg: Number(input.sanitaryKg),
        hazardousKg: Number(input.hazardousKg),
        compostedOnSiteKg: Number(input.compostedOnSiteKg),
        compostYieldKg: Number(input.compostYieldKg),
        owcStatus: input.owcStatus,
        segregationRate: Math.min(100, Math.max(0, Number(input.segregationRate))),
        loggedByUid: input.adminProfile.uid,
        loggedByName: input.adminProfile.displayName.slice(0, 80),
        notes: input.notes.trim().slice(0, 1500),
        verifiedForAudit: input.verifiedForAudit,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    mirrorToServerDb('compliance_log', {
      id: logId,
      dateStr: input.dateStr,
      wetKg: Number(input.wetKg),
      dryKg: Number(input.dryKg),
      sanitaryKg: Number(input.sanitaryKg),
      hazardousKg: Number(input.hazardousKg),
      compostedOnSiteKg: Number(input.compostedOnSiteKg),
      compostYieldKg: Number(input.compostYieldKg),
      owcStatus: input.owcStatus,
      segregationRate: Math.min(100, Math.max(0, Number(input.segregationRate))),
      loggedByUid: input.adminProfile.uid,
      loggedByName: input.adminProfile.displayName.slice(0, 80),
      notes: input.notes.trim().slice(0, 1500),
      verifiedForAudit: input.verifiedForAudit,
    });
  } catch (err) {
    if (getActiveStaffToken()) {
      await postStaffAction('upsert_log', {
        dateStr: input.dateStr,
        wetKg: Number(input.wetKg) || 0,
        dryKg: Number(input.dryKg) || 0,
        sanitaryKg: Number(input.sanitaryKg) || 0,
        hazardousKg: Number(input.hazardousKg) || 0,
        compostedOnSiteKg: Number(input.compostedOnSiteKg) || 0,
        compostYieldKg: Number(input.compostYieldKg) || 0,
        owcStatus: input.owcStatus,
        segregationRate: Math.min(100, Math.max(0, Number(input.segregationRate) || 0)),
        notes: input.notes.trim().slice(0, 1500),
        verifiedForAudit: input.verifiedForAudit,
      });
      return;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function completeAwarenessModule(
  profile: UserProfile,
  moduleId: string,
  points: number
): Promise<void> {
  if (profile.completedModules.includes(moduleId)) return;
  if (profile.uid.startsWith('campus-') || !auth.currentUser) {
    await postCampusAction('complete_module', { moduleId, points });
    return;
  }

  const nextModules = [...profile.completedModules, moduleId].slice(0, 10);
  const nextPoints = profile.greenPoints + points;

  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      completedModules: nextModules,
      greenPoints: increment(points),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'leaderboard', profile.uid), {
      greenPoints: increment(points),
      badges: computeBadges(nextPoints),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
  }
}

export async function redeemReward(
  profile: UserProfile,
  item: RewardCatalogItem
): Promise<string> {
  if (profile.greenPoints < item.pointsCost) {
    throw new Error('Insufficient Green Points for this reward.');
  }

  if (profile.uid.startsWith('campus-') || !auth.currentUser) {
    const res = await postCampusAction('redeem_reward', {
      rewardId: item.id,
      rewardTitle: item.title,
      vendor: item.vendor,
      pointsCost: item.pointsCost,
      codePrefix: item.codePrefix,
    });
    return res.voucherCode || `${item.codePrefix}-SCIT`;
  }

  const redemptionId = sanitizeId(
    `rew-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  );
  const voucherCode = `${item.codePrefix}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;

  try {
    const rewardPayload = {
      id: redemptionId,
      userUid: profile.uid,
      userName: profile.displayName.slice(0, 80),
      rewardId: item.id,
      rewardTitle: item.title.slice(0, 100),
      vendor: item.vendor,
      pointsCost: item.pointsCost,
      voucherCode,
      status: 'active',
    };
    await setDoc(doc(db, 'rewards', redemptionId), {
      ...rewardPayload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    mirrorToServerDb('reward', rewardPayload);

    await updateDoc(doc(db, 'users', profile.uid), {
      greenPoints: increment(-item.pointsCost),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'leaderboard', profile.uid), {
      greenPoints: increment(-item.pointsCost),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `rewards/${redemptionId}`);
  }

  return voucherCode;
}

export async function markVoucherRedeemed(redemptionId: string): Promise<void> {
  if (!auth.currentUser) {
    await postCampusAction('mark_voucher_redeemed', { redemptionId });
    return;
  }
  try {
    await updateDoc(doc(db, 'rewards', redemptionId), {
      status: 'redeemed',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rewards/${redemptionId}`);
  }
}

export async function updateUserStudentInfo(
  profile: UserProfile,
  studentId: string,
  department: string
): Promise<void> {
  if (profile.uid.startsWith('campus-') || !auth.currentUser) {
    await updateFullStudentProfile(profile, {
      displayName: profile.displayName,
      studentId,
      department,
      yearOfStudy: profile.yearOfStudy || '1st Year',
      section: profile.section || '',
      phone: profile.phone || '',
      residenceType: profile.residenceType || 'Day Scholar',
      campusBlock: profile.campusBlock || CAMPUS_ZONES[0].name,
    });
    return;
  }
  const cleanStudentId = normalizeScitStudentId(studentId).slice(0, 32);
  const cleanDept = department.trim().slice(0, 60);
  if (cleanDept.length < 2) return;
  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      studentId: cleanStudentId,
      department: cleanDept,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'leaderboard', profile.uid), {
      studentId: cleanStudentId,
      department: cleanDept,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
  }
}

export async function updateFullStudentProfile(
  profile: UserProfile,
  updates: {
    displayName: string;
    studentId: string;
    department: string;
    yearOfStudy: string;
    section: string;
    phone: string;
    residenceType: ResidenceType;
    campusBlock: string;
  }
): Promise<void> {
  if (profile.uid.startsWith('campus-') || !auth.currentUser) {
    await postCampusAction('update_profile', { ...updates });
    return;
  }
  const cleanName = (updates.displayName.trim() || profile.displayName).slice(0, 80);
  const cleanStudentId = normalizeScitStudentId(updates.studentId).slice(0, 32);
  const cleanDept = (updates.department.trim() || profile.department).slice(0, 60);
  const cleanYear = updates.yearOfStudy.trim().slice(0, 32);
  const cleanSection = updates.section.trim().slice(0, 24);
  const cleanPhone = updates.phone.trim().slice(0, 20);
  const cleanBlock = updates.campusBlock.trim().slice(0, 80);

  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      displayName: cleanName,
      studentId: cleanStudentId,
      department: cleanDept,
      yearOfStudy: cleanYear,
      section: cleanSection,
      phone: cleanPhone,
      residenceType: updates.residenceType,
      campusBlock: cleanBlock,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'leaderboard', profile.uid), {
      displayName: cleanName,
      studentId: cleanStudentId,
      department: cleanDept,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
  }
}

export async function updateUserDepartment(
  profile: UserProfile,
  department: string
): Promise<void> {
  return updateUserStudentInfo(profile, profile.studentId || '', department);
}

export function subscribeAdmins(
  onData: (records: AdminRoleRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'admins'), limit(50)),
    (snap) => {
      onData(snap.docs.map((d) => d.data() as AdminRoleRecord));
    },
    (err) => reportFirestoreListenerError(err, OperationType.LIST, 'admins', onError)
  );
}

export async function grantStaffAdminAccess(
  targetUid: string,
  grantedByEmail: string
): Promise<void> {
  const cleanUid = sanitizeId(targetUid.trim());
  if (!cleanUid) {
    throw new Error('Enter a valid User UID to authorize as Staff / Admin.');
  }
  const cleanGranter = (grantedByEmail || BOOTSTRAPPED_ADMIN_EMAIL).slice(0, 128);
  try {
    await setDoc(doc(db, 'admins', cleanUid), {
      uid: cleanUid,
      grantedBy: cleanGranter,
      createdAt: serverTimestamp(),
    });
    const userSnap = await getDoc(doc(db, 'users', cleanUid));
    if (userSnap.exists() && userSnap.data().role !== 'admin') {
      await updateDoc(doc(db, 'users', cleanUid), {
        role: 'admin',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `admins/${cleanUid}`);
  }
}

export async function revokeStaffAdminAccess(targetUid: string): Promise<void> {
  const cleanUid = sanitizeId(targetUid.trim());
  if (!cleanUid) return;
  try {
    await deleteDoc(doc(db, 'admins', cleanUid));
    const userSnap = await getDoc(doc(db, 'users', cleanUid));
    if (userSnap.exists() && userSnap.data().role === 'admin') {
      await updateDoc(doc(db, 'users', cleanUid), {
        role: 'student',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `admins/${cleanUid}`);
  }
}
