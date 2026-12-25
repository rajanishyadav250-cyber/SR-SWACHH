import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Camera,
  ClipboardCheck,
  Eye,
  Home,
  ListChecks,
  LogOut,
  MapPin,
  Menu,
  ShieldCheck,
  SlidersHorizontal,
  UserCircle2,
  X,
} from 'lucide-react';
import {
  onAuthStateChanged,
  signInAnonymously,
  signOut,
  type User,
} from 'firebase/auth';
import { Timestamp } from 'firebase/firestore';
import { auth, safeSignInWithGooglePopup } from './firebase.ts';
import {
  ensureUserProfile,
  escalateUncleanedReportToAuthority,
  exchangeGoogleSessionWithServer,
  fetchAuthoritySnapshotFromServer,
  fetchWorkspaceSnapshotFromServer,
  isReportOverdue,
  isValidScitStudentId,
  isValidStudentIdOrEmail,
  linkGoogleAccountWithServer,
  loginStudentWithId,
  normalizeScitStudentId,
  readStoredCampusAuth,
  registerStudentWithId,
  saveStoredCampusAuth,
  seedCampusBaselineIfEmpty,
  setActiveStaffToken,
  unlinkGoogleAccountFromServer,
  subscribeBins,
  subscribeComplianceLogs,
  subscribeLeaderboard,
  subscribeMyRewards,
  subscribeNotifications,
  subscribeReports,
  subscribeUserProfile,
} from './services/firestoreService.ts';
import {
  BADGE_RULES,
  CAMPUS_ZONES,
  COLLEGE_INFO,
  REWARD_CATALOG,
  SCIT_DEPARTMENTS,
  SCIT_YEARS,
  type AuthoritySession,
  type AuthorityWatchLogEntry,
  type BinStation,
  type CampusNotification,
  type ComplianceLog,
  type LanguageCode,
  type LeaderboardEntry,
  type ResidenceType,
  type RewardRedemption,
  type StaffSession,
  type UserProfile,
  type UserRole,
  type WasteReport,
} from './types.ts';
import { LANGUAGE_LABELS, getStrings } from './i18n.ts';
import { SrSwachhLogo } from './components/SrSwachhLogo.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { OverviewView, type NavTab } from './components/OverviewView.tsx';
import { AdminDashboardView } from './components/AdminDashboardView.tsx';
import { AnalyticsChartsView } from './components/AnalyticsChartsView.tsx';
import { ReportsFeedView } from './components/ReportsFeedView.tsx';
import { CampusMapView } from './components/CampusMapView.tsx';
import { ComplianceDashboardView } from './components/ComplianceDashboardView.tsx';
import { QuickReportModal } from './components/QuickReportModal.tsx';
import {
  AuthorityOversightView,
  type AuthorityNavTab,
} from './components/AuthorityOversightView.tsx';
import { WasteScannerView } from './components/WasteScannerView.tsx';
import { StudentAccountView } from './components/StudentAccountView.tsx';
import { NotificationBell } from './components/NotificationBell.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { PWAUpdateBanner } from './components/PWAUpdateBanner.tsx';
import { ThemeToggle } from './components/ThemeToggle.tsx';
import {
  PortalSignInPanel,
  type PortalLoginTab,
  type StudentIdMode,
} from './components/PortalSignInPanel.tsx';
import { SidebarRewardsWidget } from './components/SidebarRewardsWidget.tsx';
import {
  CelebrationOverlay,
  type CelebrationEvent,
  type CelebrationUnlockItem,
} from './components/CelebrationOverlay.tsx';
import { useTheme } from './hooks/useTheme.ts';
import { CommandPaletteModal } from './components/CommandPaletteModal.tsx';
import campusHeroCourtyard from './assets/images/campus_hero_courtyard_1797869096230.jpg';

const LANG_STORAGE_KEY = 'sr_swachh_lang';

function readStoredLang(): LanguageCode {
  try {
    const val = localStorage.getItem(LANG_STORAGE_KEY);
    if (val === 'te' || val === 'hi' || val === 'en') return val;
    return 'en';
  } catch {
    return 'en';
  }
}

type StoredStaffAuth = {
  token: string;
  session: StaffSession;
};

const AUTHORITY_NAV_ITEMS: {
  id: AuthorityNavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'process', label: 'Oversight & Alerts', icon: Eye },
  { id: 'admin', label: 'Admin Hub', icon: SlidersHorizontal },
  { id: 'charts', label: 'Charts & Trends', icon: BarChart3 },
  { id: 'reports', label: 'Reports & Proof', icon: ListChecks },
  { id: 'map', label: 'Campus Map', icon: MapPin },
];

function SwachhWorkspace() {
  const { theme, toggleTheme } = useTheme();
  const [lang, setLang] = useState<LanguageCode>(readStoredLang);
  const strings = useMemo(() => getStrings(lang), [lang]);

  function updateLang(next: LanguageCode) {
    setLang(next);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // Ignore storage failures
    }
  }

  const adminNavItems = useMemo<
    {
      id: NavTab;
      label: string;
      mobileLabel: string;
      icon: React.ComponentType<{ className?: string }>;
    }[]
  >(
    () => [
      { id: 'home', label: strings.navAdminHub, mobileLabel: strings.navAdminHub, icon: SlidersHorizontal },
      { id: 'map', label: strings.navMap, mobileLabel: strings.navMap, icon: MapPin },
      { id: 'charts', label: strings.navCharts, mobileLabel: strings.navCharts, icon: BarChart3 },
      { id: 'reports', label: strings.navReports, mobileLabel: strings.navReports, icon: ListChecks },
      { id: 'account', label: strings.navLedger, mobileLabel: strings.navLedger, icon: ClipboardCheck },
    ],
    [strings]
  );
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [campusAuth, setCampusAuth] = useState<{ token: string; profile: UserProfile } | null>(
    null
  );
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  // Portal mode & 3-Role Login Gate state (Students | Staff | Higher Authority)
  const [portalMode, setPortalMode] = useState<'student' | 'admin'>('student');
  const [loginTab, setLoginTab] = useState<PortalLoginTab>('student');
  const [studentIdMode, setStudentIdMode] = useState<StudentIdMode>('login');
  const [googleLinkBusy, setGoogleLinkBusy] = useState(false);
  const [googleLinkError, setGoogleLinkError] = useState('');
  const linkingGoogleRef = useRef(false);
  const [studentIdInput, setStudentIdInput] = useState('');
  const [studentNameInput, setStudentNameInput] = useState('');
  const [departmentInput, setDepartmentInput] = useState(SCIT_DEPARTMENTS[0]);
  const [yearOfStudyInput, setYearOfStudyInput] = useState(SCIT_YEARS[0]);
  const [collegeEmailInput, setCollegeEmailInput] = useState('');
  const [studentPasswordInput, setStudentPasswordInput] = useState('');
  const [studentConfirmPasswordInput, setStudentConfirmPasswordInput] = useState('');

  const [staffStatus, setStaffStatus] = useState<{
    loaded: boolean;
    mode: 'env' | 'claimed' | 'unclaimed';
  }>({ loaded: false, mode: 'env' });
  const [staffNameInput, setStaffNameInput] = useState('');
  const [staffRoleInput, setStaffRoleInput] = useState('Campus Staff');
  const [staffPasscodeInput, setStaffPasscodeInput] = useState('');
  const [staffAuth, setStaffAuth] = useState<StoredStaffAuth | null>(null);

  // Higher Authority Watch Mode state
  const [authorityStatus, setAuthorityStatus] = useState<{
    loaded: boolean;
    mode: 'env' | 'claimed' | 'unclaimed';
  }>({ loaded: false, mode: 'env' });
  const [authorityNameInput, setAuthorityNameInput] = useState('');
  const [authorityDesignationInput, setAuthorityDesignationInput] = useState('Principal / Management');
  const [authorityPasscodeInput, setAuthorityPasscodeInput] = useState('');
  const [authorityAuth, setAuthorityAuth] = useState<{
    token: string;
    session: AuthoritySession;
  } | null>(null);
  const [watchLogs, setWatchLogs] = useState<AuthorityWatchLogEntry[]>([]);
  const [authorityDataNotice, setAuthorityDataNotice] = useState('');
  const [authorityDbConnected, setAuthorityDbConnected] = useState(false);
  const [authorityTab, setAuthorityTab] = useState<AuthorityNavTab>('process');

  const authorityModeRef = useRef(false);
  const prevStaffUnreadRef = useRef(0);
  const prevAuthorityUnreadRef = useRef(0);
  const autoEscalatedIdsRef = useRef<Set<string>>(new Set());
  const pendingMetaRef = useRef<{
    studentId?: string;
    displayName?: string;
    department?: string;
    yearOfStudy?: string;
    residenceType?: ResidenceType;
  }>({});

  const [reports, setReports] = useState<WasteReport[]>([]);
  const [bins, setBins] = useState<BinStation[]>([]);
  const [logs, setLogs] = useState<ComplianceLog[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myRewards, setMyRewards] = useState<RewardRedemption[]>([]);
  const [staffNotifications, setStaffNotifications] = useState<CampusNotification[]>([]);
  const [authorityNotifications, setAuthorityNotifications] = useState<CampusNotification[]>([]);

  const [firestoreReports, setFirestoreReports] = useState<WasteReport[]>([]);
  const [sqliteReports, setSqliteReports] = useState<WasteReport[]>([]);
  const [sqliteStaffNotifs, setSqliteStaffNotifs] = useState<CampusNotification[]>([]);
  const [firestoreStaffNotifs, setFirestoreStaffNotifs] = useState<CampusNotification[]>([]);

  const [directQrZone, setDirectQrZone] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const rawZone = params.get('zone')?.trim();
      if (!rawZone) return null;
      const matched = CAMPUS_ZONES.find(
        (z) => z.name.toLowerCase() === rawZone.toLowerCase()
      );
      return matched ? matched.name : rawZone;
    } catch {
      return null;
    }
  });

  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    try {
      const tabParam = new URLSearchParams(window.location.search).get('tab')?.trim();
      if (
        tabParam === 'home' ||
        tabParam === 'map' ||
        tabParam === 'charts' ||
        tabParam === 'reports' ||
        tabParam === 'account'
      ) {
        return tabParam;
      }
    } catch {
      // Ignore invalid URL query params
    }
    return 'home';
  });
  const [focusedReportId, setFocusedReportId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [scannerModalOpen, setScannerModalOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [reportInitialZone, setReportInitialZone] = useState<string | undefined>(undefined);
  const [reportIsQrDirect, setReportIsQrDirect] = useState(false);
  const [toast, setToast] = useState('');
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [celebrationEvent, setCelebrationEvent] = useState<CelebrationEvent | null>(null);
  const [highlightedBadgeIds, setHighlightedBadgeIds] = useState<string[]>([]);
  const [highlightedRewardIds, setHighlightedRewardIds] = useState<string[]>([]);
  const pointsBaselineRef = useRef<{
    uid: string;
    points: number;
    seenBadgeIds: Set<string>;
  } | null>(null);
  const highlightClearTimerRef = useRef<number | null>(null);

  const effectiveRole: UserRole =
    portalMode === 'admin' && Boolean(staffAuth) ? 'admin' : 'student';

  const activeProfile = useMemo<UserProfile | null>(() => {
    if (effectiveRole === 'admin' && staffAuth) {
      if (profile) {
        return { ...profile, role: 'admin' };
      }
      return {
        uid: 'staff-admin',
        displayName: staffAuth.session.staffName,
        email: 'staff@scitr.edu.in',
        studentId: 'STAFF',
        department: staffAuth.session.roleTitle,
        residenceType: 'Faculty / Staff',
        role: 'admin',
        greenPoints: 0,
        reportsCount: 0,
        verifiedCount: 0,
        completedModules: [],
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      };
    }
    if (firebaseUser && profile) return profile;
    if (campusAuth?.profile) return campusAuth.profile;
    return null;
  }, [effectiveRole, staffAuth, firebaseUser, profile, campusAuth]);

  function updatePortalMode(mode: 'student' | 'admin') {
    setPortalMode(mode);
  }

  function updateStaffAuth(next: StoredStaffAuth | null) {
    setStaffAuth(next);
    setActiveStaffToken(next?.token || null);
  }

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 5000);
  }

  const qrHandledRef = useRef(false);
  const shortcutHandledRef = useRef(false);

  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Handle PWA home-screen shortcut launch (e.g. /?action=report or /?tab=map)
  useEffect(() => {
    if (shortcutHandledRef.current || !activeProfile) return;
    try {
      const url = new URL(window.location.href);
      const action = url.searchParams.get('action');
      const tab = url.searchParams.get('tab');
      if (action === 'report') {
        shortcutHandledRef.current = true;
        setReportInitialZone(undefined);
        setReportIsQrDirect(false);
        setReportModalOpen(true);
        url.searchParams.delete('action');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      } else if (tab) {
        shortcutHandledRef.current = true;
        url.searchParams.delete('tab');
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      // Ignore shortcut URL errors
    }
  }, [activeProfile]);

  // Global Cmd+K / Ctrl+K shortcut for futuristic Command Palette (signed-in workspace only)
  useEffect(() => {
    if (!activeProfile && !authorityAuth) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeProfile, authorityAuth]);

  // Detect live Green Points badge & reward unlocks for the signed-in student
  useEffect(() => {
    if (!activeProfile || authorityAuth || effectiveRole === 'admin') {
      pointsBaselineRef.current = null;
      return;
    }

    const uid = activeProfile.uid;
    const nextPoints = activeProfile.greenPoints;
    const baseline = pointsBaselineRef.current;

    if (!baseline || baseline.uid !== uid) {
      pointsBaselineRef.current = {
        uid,
        points: nextPoints,
        seenBadgeIds: new Set(
          BADGE_RULES.filter((b) => nextPoints >= b.thresholdPoints).map((b) => b.id)
        ),
      };
      return;
    }

    if (nextPoints <= baseline.points) {
      baseline.points = nextPoints;
      return;
    }

    const prevPoints = baseline.points;
    baseline.points = nextPoints;

    const newBadges = BADGE_RULES.filter(
      (b) => nextPoints >= b.thresholdPoints && !baseline.seenBadgeIds.has(b.id)
    );
    for (const badge of newBadges) {
      baseline.seenBadgeIds.add(badge.id);
    }

    const newRewards = REWARD_CATALOG.filter(
      (r) => prevPoints < r.pointsCost && nextPoints >= r.pointsCost
    ).sort((a, b) => b.pointsCost - a.pointsCost);

    if (newBadges.length === 0 && newRewards.length === 0) return;

    const extras: CelebrationUnlockItem[] = [];
    let primary: CelebrationEvent;

    if (newBadges.length > 0) {
      const topBadge = newBadges[newBadges.length - 1];
      for (const b of newBadges.slice(0, -1)) {
        extras.push({
          id: `badge-${b.id}`,
          kind: 'badge',
          title: b.label,
          meta: `${b.thresholdPoints} pts`,
        });
      }
      for (const r of newRewards) {
        extras.push({
          id: `reward-${r.id}`,
          kind: 'reward_unlocked',
          title: r.title,
          meta: `${r.pointsCost} pts`,
        });
      }
      primary = {
        eventId: `unlock-${topBadge.id}-${nextPoints}-${Date.now()}`,
        kind: 'badge',
        title: topBadge.label,
        subtitle: topBadge.requirementText,
        pointsLabel: `${nextPoints} Green Points`,
        additionalItems: extras,
      };
    } else {
      const topReward = newRewards[0];
      for (const r of newRewards.slice(1)) {
        extras.push({
          id: `reward-${r.id}`,
          kind: 'reward_unlocked',
          title: r.title,
          meta: `${r.pointsCost} pts`,
        });
      }
      primary = {
        eventId: `reward-${topReward.id}-${nextPoints}-${Date.now()}`,
        kind: 'reward_unlocked',
        title: topReward.title,
        subtitle: `You can now claim this reward at ${topReward.vendor}.`,
        pointsLabel: `${topReward.pointsCost} pts`,
        additionalItems: extras,
      };
    }

    setCelebrationEvent(primary);
    setHighlightedBadgeIds(newBadges.map((b) => b.id));
    setHighlightedRewardIds(newRewards.map((r) => r.id));

    if (highlightClearTimerRef.current !== null) {
      window.clearTimeout(highlightClearTimerRef.current);
    }
    highlightClearTimerRef.current = window.setTimeout(() => {
      setHighlightedBadgeIds([]);
      setHighlightedRewardIds([]);
      highlightClearTimerRef.current = null;
    }, 4200);
  }, [activeProfile, authorityAuth, effectiveRole]);

  useEffect(() => {
    return () => {
      if (highlightClearTimerRef.current !== null) {
        window.clearTimeout(highlightClearTimerRef.current);
      }
    };
  }, []);

  // QR Smart Reporting deep-link support (/?zone=Block%20Name)
  // Opens automatically right after an authenticated Student or Staff member enters the workspace.
  useEffect(() => {
    if (qrHandledRef.current || authorityAuth || !activeProfile) return;
    if (!directQrZone) return;
    qrHandledRef.current = true;
    setReportInitialZone(directQrZone);
    setReportIsQrDirect(true);
    setReportModalOpen(true);
    setDirectQrZone(null);
    try {
      const params = new URLSearchParams(window.location.search);
      params.delete('zone');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    } catch {
      // Ignore invalid URL query state
    }
  }, [authorityAuth, activeProfile, directQrZone]);

  useEffect(() => {
    if (loginTab !== 'authority' || Boolean(activeProfile) || Boolean(authorityAuth)) return;
    let active = true;
    fetch('/api/authority/status')
      .then((res) => res.json())
      .then((data: { mode?: 'env' | 'claimed' | 'unclaimed' }) => {
        if (!active) return;
        setAuthorityStatus({
          loaded: true,
          mode: data.mode || 'unclaimed',
        });
      })
      .catch(() => {
        if (!active) return;
        setAuthorityStatus({ loaded: true, mode: 'unclaimed' });
      });
    return () => {
      active = false;
    };
  }, [loginTab, activeProfile, authorityAuth]);

  useEffect(() => {
    if (loginTab !== 'staff' || Boolean(activeProfile) || Boolean(authorityAuth)) return;
    let active = true;
    fetch('/api/staff/status')
      .then((res) => res.json())
      .then((data: { mode?: 'env' | 'claimed' | 'unclaimed' }) => {
        if (!active) return;
        setStaffStatus({
          loaded: true,
          mode: data.mode || 'unclaimed',
        });
      })
      .catch(() => {
        if (!active) return;
        setStaffStatus({ loaded: true, mode: 'unclaimed' });
      });
    return () => {
      active = false;
    };
  }, [loginTab, activeProfile, authorityAuth]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setAuthReady(true);
        return;
      }
      if (authorityModeRef.current || user.isAnonymous || linkingGoogleRef.current) {
        if (!linkingGoogleRef.current) {
          setProfile(null);
        }
        setAuthReady(true);
        return;
      }
      const meta = { ...pendingMetaRef.current };
      pendingMetaRef.current = {};
      try {
        const idToken = await user.getIdToken();
        const serverSession = await exchangeGoogleSessionWithServer({
          idToken,
        });
        setCampusAuth({
          token: serverSession.token,
          profile: serverSession.profile,
        });

        try {
          const ensured = await ensureUserProfile(user, {
            ...meta,
            studentId: serverSession.profile.studentId || undefined,
            department: serverSession.profile.department,
          });
          setProfile({
            ...ensured,
            googleLinked: true,
            googleEmail: user.email || serverSession.profile.googleEmail || ensured.email,
          });
          try {
            await seedCampusBaselineIfEmpty(ensured);
          } catch {
            // Non-fatal if baseline seeding is deferred
          }
        } catch {
          setProfile(serverSession.profile);
        }
      } catch (err) {
        const errCode = (err as { code?: string })?.code;
        if (errCode !== 'COLLEGE_ID_REQUIRED') {
          setAuthError(
            err instanceof Error
              ? err.message
              : 'Google account verification failed.'
          );
        }
        saveStoredCampusAuth(null);
        setCampusAuth(null);
        setProfile(null);
        try {
          await signOut(auth);
        } catch {
          // Ignore cleanup signout failure
        }
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  // Merge SQLite reports & staff notifications with Firestore streams so QR & Quick-Login reports appear everywhere in real time
  useEffect(() => {
    if (authorityAuth) return;
    const byId = new Map<string, WasteReport>();
    for (const r of sqliteReports) byId.set(r.id, r);
    for (const r of firestoreReports) {
      const existing = byId.get(r.id);
      const fsUpdated = r.updatedAt?.toMillis?.() || 0;
      const sqUpdated = existing?.updatedAt?.toMillis?.() || 0;
      if (!existing || fsUpdated >= sqUpdated) {
        byId.set(r.id, r);
      }
    }
    const merged = Array.from(byId.values()).sort(
      (a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)
    );
    setReports(merged);
  }, [sqliteReports, firestoreReports, authorityAuth]);

  useEffect(() => {
    if (authorityAuth || effectiveRole !== 'admin') return;
    const byId = new Map<string, CampusNotification>();
    for (const n of sqliteStaffNotifs) byId.set(n.id, n);
    for (const n of firestoreStaffNotifs) {
      const existing = byId.get(n.id);
      if (!existing || (n.read && !existing.read)) {
        byId.set(n.id, n);
      }
    }
    const merged = Array.from(byId.values()).sort(
      (a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)
    );
    setStaffNotifications(merged);
    const unread = merged.filter((n) => !n.read).length;
    if (unread > prevStaffUnreadRef.current && prevStaffUnreadRef.current > 0) {
      const newest = merged.find((n) => !n.read);
      if (newest) {
        showToast(`New Report Notification: ${newest.zone}`);
      }
    }
    prevStaffUnreadRef.current = unread;
  }, [sqliteStaffNotifs, firestoreStaffNotifs, authorityAuth, effectiveRole]);

  useEffect(() => {
    if (authorityAuth) {
      if (!firebaseUser) {
        let active = true;
        fetchAuthoritySnapshotFromServer(authorityAuth.token)
          .then((snap) => {
            if (!active) return;
            setReports(snap.reports);
            setBins(snap.bins);
            setLogs(snap.logs);
            setLeaderboard(snap.leaderboard);
            setAuthorityNotifications(snap.notifications);
            setAuthorityDbConnected(true);
          })
          .catch(() => {
            if (!active) return;
            setAuthorityDbConnected(false);
          });
        return () => {
          active = false;
        };
      }
      const onAuthorityStreamErr = (err: Error) => {
        setAuthorityDataNotice((prev) => prev || err.message);
      };
      const unsubReports = subscribeReports(setReports, onAuthorityStreamErr);
      const unsubBins = subscribeBins(setBins, onAuthorityStreamErr);
      const unsubLogs = subscribeComplianceLogs(setLogs, onAuthorityStreamErr);
      const unsubLeaderboard = subscribeLeaderboard(setLeaderboard, onAuthorityStreamErr);
      const unsubAuthNotifs = subscribeNotifications(
        'authority',
        (items) => {
          setAuthorityNotifications(items);
          const unread = items.filter((n) => !n.read).length;
          if (unread > prevAuthorityUnreadRef.current && prevAuthorityUnreadRef.current >= 0) {
            const newest = items.find((n) => !n.read);
            if (newest && prevAuthorityUnreadRef.current > 0) {
              showToast(`Higher Authority Alert: ${newest.title}`);
            }
          }
          prevAuthorityUnreadRef.current = unread;
        },
        onAuthorityStreamErr
      );
      return () => {
        unsubReports();
        unsubBins();
        unsubLogs();
        unsubLeaderboard();
        unsubAuthNotifs();
      };
    }

    // 1. Authenticated workspace sync from SQLite
    const hasAuthenticatedSession = Boolean(
      campusAuth?.token ||
        staffAuth?.token ||
        (firebaseUser && !firebaseUser.isAnonymous)
    );
    if (!hasAuthenticatedSession) {
      setSqliteReports([]);
      setSqliteStaffNotifs([]);
      return;
    }

    let active = true;
    const syncFromSqlite = async () => {
      try {
        const snap = await fetchWorkspaceSnapshotFromServer(
          campusAuth?.token,
          staffAuth?.token
        );
        if (!active) return;
        setSqliteReports(snap.reports);
        if (!firebaseUser) {
          setBins(snap.bins);
          setLogs(snap.logs);
          setLeaderboard(snap.leaderboard);
          setMyRewards(snap.myRewards);
        }
        const nextProfile = snap.userProfile;
        if (nextProfile) {
          setCampusAuth((prev) =>
            prev ? { token: prev.token, profile: nextProfile } : prev
          );
        }
        if (effectiveRole === 'admin') {
          setSqliteStaffNotifs(snap.staffNotifications);
        }
      } catch {
        // Non-fatal
      }
    };

    void syncFromSqlite();
    const onDbMutated = () => {
      const latestStored = readStoredCampusAuth();
      if (latestStored) {
        setCampusAuth((prev) => {
          if (!prev) return latestStored;
          const nextMs =
            typeof latestStored.profile.updatedAt?.toMillis === 'function'
              ? latestStored.profile.updatedAt.toMillis()
              : 0;
          const prevMs =
            typeof prev.profile.updatedAt?.toMillis === 'function'
              ? prev.profile.updatedAt.toMillis()
              : 0;
          return nextMs >= prevMs ? latestStored : prev;
        });
      }
      void syncFromSqlite();
    };
    window.addEventListener('sr-swachh-db-updated', onDbMutated);
    const pollTimer = window.setInterval(() => void syncFromSqlite(), 8000);

    // 2. Firebase Realtime Streams (when signed in with Google)
    let unsubProfile = () => {};
    let unsubReports = () => {};
    let unsubBins = () => {};
    let unsubLogs = () => {};
    let unsubLeaderboard = () => {};
    let unsubRewards = () => {};
    let unsubStaffNotifs = () => {};

    if (firebaseUser) {
      unsubProfile = subscribeUserProfile(firebaseUser.uid, (p) => {
        if (p) setProfile(p);
      });
      unsubReports = subscribeReports(setFirestoreReports);
      unsubBins = subscribeBins(setBins);
      unsubLogs = subscribeComplianceLogs(setLogs);
      unsubLeaderboard = subscribeLeaderboard(setLeaderboard);
      unsubRewards = subscribeMyRewards(firebaseUser.uid, setMyRewards);
      if (effectiveRole === 'admin') {
        unsubStaffNotifs = subscribeNotifications('staff', setFirestoreStaffNotifs);
      } else {
        setFirestoreStaffNotifs([]);
      }
    } else {
      setFirestoreReports([]);
      setFirestoreStaffNotifs([]);
    }

    return () => {
      active = false;
      window.removeEventListener('sr-swachh-db-updated', onDbMutated);
      window.clearInterval(pollTimer);
      unsubProfile();
      unsubReports();
      unsubBins();
      unsubLogs();
      unsubLeaderboard();
      unsubRewards();
      unsubStaffNotifs();
    };
  }, [firebaseUser, authorityAuth, effectiveRole, campusAuth?.token, staffAuth?.token]);

  // Automatic SLA escalation: whenever cleaning staff fails to clean a reported spot in time,
  // automatically notify Higher Authority.
  useEffect(() => {
    if (!activeProfile || authorityAuth || reports.length === 0) return;

    const checkOverdue = () => {
      for (const r of reports) {
        if (autoEscalatedIdsRef.current.has(r.id)) continue;
        const canEscalate = r.reporterUid === activeProfile.uid || effectiveRole === 'admin';
        if (!canEscalate) continue;
        if (isReportOverdue(r)) {
          autoEscalatedIdsRef.current.add(r.id);
          void escalateUncleanedReportToAuthority({
            report: r,
            profile: activeProfile,
            reason: `Cleaning SLA exceeded for ${r.zone}. Automatically escalated to Higher Authority.`,
          }).catch(() => {
            autoEscalatedIdsRef.current.delete(r.id);
          });
        }
      }
    };

    checkOverdue();
    const timer = window.setInterval(checkOverdue, 60000);
    return () => window.clearInterval(timer);
  }, [reports, activeProfile, authorityAuth, effectiveRole]);

  // Student cleanup-ready notifications (derived from cleaned reports awaiting verification)
  const studentNotifications = useMemo<CampusNotification[]>(() => {
    if (!activeProfile || effectiveRole !== 'student') return [];
    return reports
      .filter((r) => r.status === 'cleaned' && r.reporterUid === activeProfile.uid)
      .map((r) => ({
        id: `student-check-${r.id}`,
        targetRole: 'staff' as const,
        type: 'new_report' as const,
        reportId: r.id,
        zone: r.zone,
        title: `Cleanup photo ready: ${r.title}`,
        message: 'Staff uploaded an After photo. Tap to confirm if the place is clean.',
        severity: r.severity,
        read: false,
        actorUid: r.reporterUid,
        actorName: r.reporterName,
        createdAt: r.updatedAt || r.createdAt,
        updatedAt: r.updatedAt || r.createdAt,
      }));
  }, [reports, activeProfile, effectiveRole]);

  async function handleLinkGoogleAccount() {
    if (!campusAuth?.token || googleLinkBusy) return;
    setGoogleLinkError('');
    setGoogleLinkBusy(true);
    linkingGoogleRef.current = true;
    try {
      const cred = await safeSignInWithGooglePopup();
      const idToken = await cred.user.getIdToken();
      const linked = await linkGoogleAccountWithServer({
        campusToken: campusAuth.token,
        idToken,
      });
      setCampusAuth({
        token: linked.token,
        profile: linked.profile,
      });
      setFirebaseUser(cred.user);
      try {
        const ensured = await ensureUserProfile(cred.user, {
          studentId: linked.profile.studentId || undefined,
          displayName: linked.profile.displayName,
          department: linked.profile.department,
        });
        setProfile({
          ...ensured,
          googleLinked: true,
          googleEmail: linked.googleEmail,
        });
      } catch {
        setProfile(linked.profile);
      }
      showToast(`Google account connected (${linked.googleEmail}).`);
    } catch (err) {
      setGoogleLinkError(
        err instanceof Error ? err.message : 'Unable to connect Google account.'
      );
      try {
        await signOut(auth);
      } catch {
        // Ignore cleanup signout failure
      }
    } finally {
      linkingGoogleRef.current = false;
      setGoogleLinkBusy(false);
    }
  }

  async function handleUnlinkGoogleAccount() {
    if (!campusAuth?.token || googleLinkBusy) return;
    setGoogleLinkError('');
    setGoogleLinkBusy(true);
    try {
      const updated = await unlinkGoogleAccountFromServer(campusAuth.token);
      setCampusAuth({
        token: campusAuth.token,
        profile: updated,
      });
      setProfile(null);
      setFirebaseUser(null);
      try {
        await signOut(auth);
      } catch {
        // Ignore cleanup signout failure
      }
      showToast('Google account disconnected. Your College Student ID stays signed in.');
    } catch (err) {
      setGoogleLinkError(
        err instanceof Error ? err.message : 'Unable to disconnect Google account.'
      );
    } finally {
      setGoogleLinkBusy(false);
    }
  }

  async function handleStaffAuth(e: React.FormEvent) {
    e.preventDefault();
    if (signingIn) return;
    setAuthError('');

    if (staffAuth) {
      updatePortalMode('admin');
      setActiveTab('home');
      return;
    }

    const passcode = staffPasscodeInput.trim();
    if (passcode.length < 6) {
      setAuthError('Staff password must be at least 6 characters.');
      return;
    }

    const endpoint =
      staffStatus.mode === 'unclaimed' ? '/api/staff/setup' : '/api/staff/login';

    setSigningIn(true);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passcode,
          staffName: staffNameInput.trim() || 'SCITR Campus Staff',
          roleTitle: staffRoleInput,
        }),
      });
      const payload = (await res.json()) as {
        token?: string;
        session?: StaffSession;
        error?: string;
      };
      if (!res.ok || !payload.token || !payload.session) {
        setAuthError(payload.error || 'Staff password verification failed.');
        setSigningIn(false);
        return;
      }

      saveStoredCampusAuth(null);
      setCampusAuth(null);
      updateStaffAuth({ token: payload.token, session: payload.session });
      updatePortalMode('admin');
      setActiveTab('home');
      setStaffPasscodeInput('');
      setStaffStatus({
        loaded: true,
        mode: staffStatus.mode === 'unclaimed' ? 'claimed' : staffStatus.mode,
      });

      authorityModeRef.current = false;
      if (auth.currentUser && !auth.currentUser.isAnonymous) {
        pendingMetaRef.current = {
          displayName: payload.session.staffName,
          department: 'Faculty & Staff',
          residenceType: 'Faculty / Staff',
        };
        const ensured = await ensureUserProfile(auth.currentUser, pendingMetaRef.current);
        pendingMetaRef.current = {};
        setProfile(ensured);
      }
    } catch (err) {
      pendingMetaRef.current = {};
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Unable to verify Staff password right now.'
      );
    } finally {
      setSigningIn(false);
    }
  }

  async function handleStudentIdLogin(e: React.FormEvent) {
    e.preventDefault();
    if (signingIn) return;
    setAuthError('');

    const rawTrimmed = studentIdInput.trim();
    const isEmail = rawTrimmed.includes('@');
    if (!isValidStudentIdOrEmail(rawTrimmed)) {
      setAuthError(
        isEmail
          ? 'Enter a valid College Email address or Student ID (e.g. 24K11A0501).'
          : 'Enter a valid College Student ID (4–20 letters/numbers with at least one digit, e.g. 24K11A0501) or your registered college email.'
      );
      return;
    }
    if (!studentPasswordInput) {
      setAuthError('Enter your password.');
      return;
    }

    const identifier = isEmail
      ? rawTrimmed.toLowerCase()
      : normalizeScitStudentId(rawTrimmed);

    setSigningIn(true);
    try {
      const session = await loginStudentWithId({
        studentId: identifier,
        password: studentPasswordInput,
      });
      authorityModeRef.current = false;
      updatePortalMode('student');
      updateStaffAuth(null);
      setActiveTab('home');
      setCampusAuth(session);
      setStudentPasswordInput('');
      showToast(
        `Signed in as ${session.profile.displayName}${session.profile.studentId ? ` (${session.profile.studentId})` : ''}`
      );
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSigningIn(false);
    }
  }

  async function handleStudentIdRegister(e: React.FormEvent) {
    e.preventDefault();
    if (signingIn) return;
    setAuthError('');

    const cleanName = studentNameInput.trim();
    const cleanId = normalizeScitStudentId(studentIdInput);
    if (cleanName.length < 2) {
      setAuthError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!isValidScitStudentId(cleanId)) {
      setAuthError(
        'College Student ID must be 4–20 letters/numbers with at least one digit (e.g. 24K11A0501).'
      );
      return;
    }
    const trimmedEmail = collegeEmailInput.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setAuthError('Please enter a valid college email address or leave it blank.');
      return;
    }
    if (studentPasswordInput.length < 6) {
      setAuthError('Create a password of at least 6 characters.');
      return;
    }
    if (studentPasswordInput !== studentConfirmPasswordInput) {
      setAuthError('Passwords do not match. Please re-enter the same password.');
      return;
    }

    setSigningIn(true);
    try {
      const session = await registerStudentWithId({
        studentId: cleanId,
        displayName: cleanName,
        department:
          departmentInput && departmentInput !== 'Faculty & Staff'
            ? departmentInput
            : SCIT_DEPARTMENTS[0],
        yearOfStudy:
          yearOfStudyInput && yearOfStudyInput !== 'Faculty / Staff'
            ? yearOfStudyInput
            : SCIT_YEARS[0],
        collegeEmail: trimmedEmail || undefined,
        password: studentPasswordInput,
      });
      authorityModeRef.current = false;
      updatePortalMode('student');
      updateStaffAuth(null);
      setActiveTab('home');
      setCampusAuth(session);
      setStudentPasswordInput('');
      setStudentConfirmPasswordInput('');
      showToast(`Welcome ${session.profile.displayName}! Student ID ${cleanId} registered.`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to register Student ID.');
    } finally {
      setSigningIn(false);
    }
  }

  async function fetchWatchLogs(token: string) {
    try {
      const res = await fetch('/api/authority/watch-log', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as { logs?: AuthorityWatchLogEntry[] };
        setWatchLogs(data.logs || []);
      }
    } catch {
      // Non-fatal
    }
  }

  async function handleAuthorityAuth(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthorityDataNotice('');

    const passcode = authorityPasscodeInput.trim();
    if (passcode.length < 6) {
      setAuthError('Passcode must be at least 6 characters.');
      return;
    }

    const endpoint =
      authorityStatus.mode === 'unclaimed'
        ? '/api/authority/setup'
        : '/api/authority/login';

    setSigningIn(true);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passcode,
          authorityName: authorityNameInput.trim() || 'Campus Oversight Authority',
          designation: authorityDesignationInput.trim() || 'Higher Authority',
        }),
      });
      const payload = (await res.json()) as {
        token?: string;
        session?: AuthoritySession;
        error?: string;
      };
      if (!res.ok || !payload.token || !payload.session) {
        setAuthError(payload.error || 'Higher Authority verification failed.');
        setSigningIn(false);
        return;
      }

      authorityModeRef.current = true;
      setAuthorityAuth({ token: payload.token, session: payload.session });
      setAuthorityTab('process');
      setAuthorityPasscodeInput('');
      setAuthorityStatus({
        loaded: true,
        mode: authorityStatus.mode === 'unclaimed' ? 'claimed' : authorityStatus.mode,
      });
      void fetchWatchLogs(payload.token);

      if (!auth.currentUser) {
        try {
          await signInAnonymously(auth);
        } catch (fbErr) {
          const fbMsg = fbErr instanceof Error ? fbErr.message : String(fbErr);
          if (
            fbMsg.includes('operation-not-allowed') ||
            fbMsg.includes('admin-restricted-operation')
          ) {
            setAuthorityDataNotice(
              'Click "Connect Feed via Google" below to stream live campus reports and alerts.'
            );
          } else {
            setAuthorityDataNotice(fbMsg);
          }
        }
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to reach oversight verification server.'
      );
    } finally {
      setSigningIn(false);
    }
  }

  async function handleAuthorityGoogleFeedConnect() {
    if (signingIn) return;
    setAuthError('');
    setSigningIn(true);
    authorityModeRef.current = true;
    try {
      await safeSignInWithGooglePopup();
      setAuthorityDataNotice('');
    } catch (err) {
      setAuthorityDataNotice(
        err instanceof Error ? err.message : 'Google feed connection canceled.'
      );
    } finally {
      setSigningIn(false);
    }
  }

  async function handleAuthorityExit() {
    authorityModeRef.current = false;
    setAuthorityAuth(null);
    setAuthorityNotifications([]);
    prevAuthorityUnreadRef.current = 0;
    setWatchLogs([]);
    setAuthorityDataNotice('');
    setAuthorityDbConnected(false);
    setMobileMenuOpen(false);
    setAuthError('');
    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch {
        // Ignore sign-out errors during cleanup
      }
    }
  }

  async function handleWorkspaceSignOut() {
    updateStaffAuth(null);
    updatePortalMode('student');
    saveStoredCampusAuth(null);
    setCampusAuth(null);
    setProfile(null);
    setSqliteReports([]);
    setFirestoreReports([]);
    setReports([]);
    setStaffNotifications([]);
    setSqliteStaffNotifs([]);
    setFirestoreStaffNotifs([]);
    prevStaffUnreadRef.current = 0;
    setStudentPasswordInput('');
    setStudentConfirmPasswordInput('');
    setStaffPasscodeInput('');
    setAuthError('');
    setActiveTab('home');
    setMobileMenuOpen(false);
    setScannerModalOpen(false);
    setReportModalOpen(false);
    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch {
        // Ignore sign-out errors during cleanup
      }
    }
  }

  function openReportForZone(zoneName?: string, isQr = false) {
    setReportInitialZone(zoneName);
    setReportIsQrDirect(isQr);
    setReportModalOpen(true);
  }

  const quotaBanner = quotaExceeded ? (
    <div className="bg-amber-50 dark:bg-amber-950/90 border-b border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 dark:text-amber-100 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  ) : null;

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
        {quotaBanner}
        <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6">
          <SrSwachhLogo size="md" light={theme === 'dark'} />
          <div className="text-sm text-slate-600 dark:text-slate-300">Loading SR Swachh...</div>
        </div>
      </div>
    );
  }

  if (authorityAuth) {
    const activeAuthorityNav =
      AUTHORITY_NAV_ITEMS.find((n) => n.id === authorityTab) || AUTHORITY_NAV_ITEMS[0];
    const readOnlyProfile: UserProfile = {
      uid: firebaseUser?.uid || 'authority-oversight',
      displayName: authorityAuth.session.authorityName,
      email: 'oversight@scitr.edu.in',
      studentId: '',
      department: authorityAuth.session.designation,
      role: 'student',
      greenPoints: 0,
      reportsCount: 0,
      verifiedCount: 0,
      completedModules: [],
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };

    return (
      <div className="min-h-screen bg-[#F3F6F5] dark:bg-[#060D0B] flex flex-col">
        {quotaBanner}
        <OfflineIndicator />
        <div className="flex-1 flex min-h-0">
          {/* Authority Desktop Sidebar */}
          <aside className="hidden md:flex md:w-[268px] md:flex-col bg-gradient-to-b from-[#071D16] via-[#071913] to-[#05120E] border-r border-emerald-950/80 text-slate-100 shrink-0">
            <div className="px-4 py-5 border-b border-white/10 space-y-3.5">
              <div className="bg-white rounded-xl p-2 shadow-xs">
                <img
                  src={COLLEGE_INFO.logoPath}
                  alt="Sri Chaitanya Institute of Technology & Research, Khammam Logo"
                  className="w-full h-11 object-contain"
                  referrerPolicy="no-referrer"
                />
              </div>
              <div className="space-y-1">
                <SrSwachhLogo size="sm" light />
                <div className="text-xs text-emerald-300/90 truncate">
                  Higher Authority Watch Mode
                </div>
              </div>
            </div>

            <nav className="flex-1 p-3 space-y-1">
              {AUTHORITY_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = authorityTab === item.id;
                const unreadAuthority = authorityNotifications.filter((n) => !n.read).length;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setAuthorityTab(item.id)}
                    className={`w-full min-h-[42px] flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-medium rounded-xl transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-950/50'
                        : 'text-emerald-50/75 hover:bg-white/8 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.id === 'process' && unreadAuthority > 0 && (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold bg-rose-600 text-white rounded-md font-mono">
                        {unreadAuthority}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="p-4 border-t border-slate-800 space-y-2.5">
              <div className="text-xs">
                <div className="font-medium text-white truncate">
                  {authorityAuth.session.authorityName}
                </div>
                <div className="text-slate-400 truncate">
                  {authorityAuth.session.designation} · Read-Only
                </div>
              </div>
              <ThemeToggle theme={theme} onToggle={toggleTheme} variant="sidebar" />
              <button
                type="button"
                onClick={handleAuthorityExit}
                className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Exit Watch Mode
              </button>
            </div>
          </aside>

          {/* Authority Mobile Drawer */}
          {mobileMenuOpen && (
            <div className="fixed inset-0 z-40 md:hidden flex">
              <div
                className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
                onClick={() => setMobileMenuOpen(false)}
              />
              <aside className="relative w-64 max-w-[82vw] bg-gradient-to-b from-[#071D16] to-[#05120E] text-slate-100 flex flex-col z-50 pb-[env(safe-area-inset-bottom)]">
                <div className="px-4 py-4 border-b border-slate-800 space-y-2.5">
                  <div className="bg-white rounded-lg p-1.5">
                    <img
                      src={COLLEGE_INFO.logoPath}
                      alt="Sri Chaitanya Institute of Technology & Research, Khammam Logo"
                      className="w-full h-10 object-contain"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-emerald-400">
                      Authority Watch Mode
                    </span>
                    <button
                      type="button"
                      onClick={() => setMobileMenuOpen(false)}
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center -mr-2 text-slate-400 hover:text-white rounded-lg"
                      aria-label="Close navigation menu"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>
                <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
                  {AUTHORITY_NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = authorityTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setAuthorityTab(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                          active
                            ? 'bg-emerald-700 text-white'
                            : 'text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
                <div className="p-4 border-t border-slate-800 space-y-2.5">
                  <div
                    role="group"
                    aria-label="Mobile language switcher"
                    className="grid grid-cols-3 gap-1 p-1 bg-slate-800 border border-slate-700 rounded-lg"
                  >
                    {LANGUAGE_LABELS.map((item) => (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => updateLang(item.code)}
                        className={`min-h-[38px] text-xs font-semibold rounded-md transition-colors ${
                          lang === item.code
                            ? 'bg-emerald-700 text-white'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {item.short}
                      </button>
                    ))}
                  </div>
                  <ThemeToggle theme={theme} onToggle={toggleTheme} variant="sidebar" />
                  <button
                    type="button"
                    onClick={handleAuthorityExit}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Exit Watch Mode
                  </button>
                </div>
              </aside>
            </div>
          )}

          {/* Authority Main Workspace */}
          <div className="flex-1 flex flex-col min-w-0">
            <header className="sticky top-0 z-20 bg-white/85 dark:bg-[#0B1412]/85 backdrop-blur-lg border-b border-slate-200/80 dark:border-emerald-950/80 px-3 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  className="md:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                  aria-label="Open navigation menu"
                >
                  <Menu className="w-5 h-5" />
                </button>
                <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 truncate">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">SR Swachh</span>
                  <span className="mx-1.5 sm:mx-2 text-slate-300 dark:text-slate-700">/</span>
                  <span>{activeAuthorityNav.label}</span>
                </div>
              </div>

              <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                <div
                  role="group"
                  aria-label="Language switcher"
                  className="hidden sm:inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shrink-0"
                >
                  {LANGUAGE_LABELS.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => updateLang(item.code)}
                      className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                        lang === item.code
                          ? 'bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-400 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                      title={item.name}
                    >
                      {item.short}
                    </button>
                  ))}
                </div>
                <ThemeToggle theme={theme} onToggle={toggleTheme} />
                <NotificationBell
                  title="Higher Authority Escalations"
                  notifications={authorityNotifications}
                  emptyText="No uncleaned spots escalated by students or SLA timers."
                  onSelectNotification={(n) => {
                    setFocusedReportId(n.reportId);
                    setAuthorityTab('reports');
                  }}
                />
                <button
                  type="button"
                  onClick={handleAuthorityExit}
                  className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 min-h-[40px] sm:min-h-0 text-xs sm:text-sm font-medium text-white bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 border border-slate-900 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-4 h-4" />
                  <span className="hidden sm:inline">Exit Watch</span>
                  <span className="sm:hidden">Exit</span>
                </button>
              </div>
            </header>

            {toast && (
              <div className="mx-4 sm:mx-8 mt-4 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 text-xs sm:text-sm px-4 py-2.5 rounded-lg">
                {toast}
              </div>
            )}

            <main className="flex-1 p-4 pb-24 sm:p-8 md:pb-8 max-w-[1320px] w-full mx-auto">
              {authorityTab === 'process' && (
                <AuthorityOversightView
                  session={authorityAuth.session}
                  watchLogs={watchLogs}
                  reports={reports}
                  bins={bins}
                  logs={logs}
                  leaderboard={leaderboard}
                  authorityNotifications={authorityNotifications}
                  dataConnected={Boolean(firebaseUser) || authorityDbConnected}
                  dataNotice={authorityDataNotice}
                  onConnectGoogleReadOnly={handleAuthorityGoogleFeedConnect}
                  onNavigate={setAuthorityTab}
                />
              )}
              {authorityTab === 'admin' && (
                <AdminDashboardView
                  profile={readOnlyProfile}
                  reports={reports}
                  bins={bins}
                  logs={logs}
                  onNavigate={(tab) => {
                    if (tab === 'map') setAuthorityTab('map');
                    else if (tab === 'charts') setAuthorityTab('charts');
                    else if (tab === 'reports') setAuthorityTab('reports');
                    else setAuthorityTab('process');
                  }}
                  readOnly
                />
              )}
              {authorityTab === 'charts' && (
                <AnalyticsChartsView
                  logs={logs}
                  reports={reports}
                  bins={bins}
                  profile={readOnlyProfile}
                  theme={theme}
                  isAdmin={false}
                  onNavigate={(tab) => {
                    if (tab === 'map') setAuthorityTab('map');
                    else if (tab === 'reports') setAuthorityTab('reports');
                    else if (tab === 'charts') setAuthorityTab('charts');
                    else setAuthorityTab('admin');
                  }}
                />
              )}
              {authorityTab === 'reports' && (
                <ReportsFeedView
                  reports={reports}
                  profile={readOnlyProfile}
                  onOpenReportModal={() => {}}
                  initialFocusReportId={focusedReportId}
                  readOnly
                />
              )}
              {authorityTab === 'map' && (
                <CampusMapView
                  bins={bins}
                  reports={reports}
                  profile={readOnlyProfile}
                  quotaExceeded={quotaExceeded}
                  onReportZone={() => {}}
                  onNavigateReports={() => setAuthorityTab('reports')}
                  readOnly
                />
              )}
            </main>
          </div>
        </div>

        {/* Authority Mobile Bottom Navigation (5 Screens) */}
        <nav
          aria-label="Authority mobile navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 px-1.5 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] grid grid-cols-5 gap-0.5"
        >
          {AUTHORITY_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = authorityTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setAuthorityTab(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                  active
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="truncate max-w-full">{item.label.split(' ')[0]}</span>
              </button>
            );
          })}
        </nav>

        <CommandPaletteModal
          isOpen={commandPaletteOpen}
          onClose={() => setCommandPaletteOpen(false)}
          mode="authority"
          theme={theme}
          lang={lang}
          reports={reports}
          onToggleTheme={toggleTheme}
          onChangeLang={updateLang}
          onNavigateAuthority={setAuthorityTab}
          onFocusReport={setFocusedReportId}
        />
      </div>
    );
  }

  // Mandatory 3-Role Login Gate on initial open (Students, Staff, Higher Authority)
  if (!activeProfile) {
    return (
      <div className="min-h-screen bg-[#F3F6F5] dark:bg-[#060D0B] swachh-canvas-grid flex flex-col">
        {quotaBanner}
        <OfflineIndicator />

        <header className="sticky top-0 z-20 border-b border-slate-200/75 dark:border-white/10 bg-white/80 dark:bg-[#07110E]/80 backdrop-blur-lg">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <SrSwachhLogo size="md" light={theme === 'dark'} />
            <div className="flex items-center shrink-0">
              <ThemeToggle theme={theme} onToggle={toggleTheme} />
            </div>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-6 sm:py-10 lg:py-12">
          <div className="swachh-rise w-full max-w-6xl grid grid-cols-1 lg:grid-cols-[1.12fr_460px] gap-6 lg:gap-10 items-stretch">
            {/* Editorial Campus Photography Panel */}
            <section className="relative overflow-hidden rounded-3xl bg-[#071D16] text-white min-h-[250px] sm:min-h-[300px] lg:min-h-[600px] flex flex-col justify-between p-6 sm:p-9 lg:p-11 shadow-xl shadow-emerald-950/15">
              <img
                src={campusHeroCourtyard}
                alt="Sunlit green courtyard and academic building inspired by SCITR campus"
                className="absolute inset-0 w-full h-full object-cover object-center scale-[1.01]"
                referrerPolicy="no-referrer"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#041B14]/95 via-[#06261C]/72 to-[#06261C]/48"
              />

              <div className="relative z-10 flex items-center justify-between gap-4">
                <div className="inline-flex items-center bg-white/95 rounded-xl px-3 py-1.5 shadow-sm">
                  <img
                    src={COLLEGE_INFO.logoPath}
                    alt="Sri Chaitanya Institute of Technology & Research, Khammam Logo"
                    className="h-8 sm:h-10 w-auto object-contain"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <span className="hidden sm:inline text-xs font-medium text-emerald-100/90 tracking-wide">
                  Khammam · Telangana
                </span>
              </div>

              <div className="relative z-10 space-y-5 mt-8 lg:mt-auto">
                <div className="space-y-3">
                  <p className="text-xs sm:text-sm font-medium text-emerald-200">
                    {COLLEGE_INFO.fullName}
                  </p>
                  <h1 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight text-white leading-[1.1]">
                    Cleaner campus, verified together.
                  </h1>
                  <p className="text-[15px] leading-relaxed text-emerald-50/90 max-w-lg">
                    Report waste with live GPS, follow housekeeping cleanups with before-and-after photos, and earn Green Points rewards across SCITR.
                  </p>
                </div>

                <div className="hidden sm:grid grid-cols-3 gap-6 pt-6 border-t border-white/20">
                  <div>
                    <div className="text-sm font-semibold text-white">College ID First</div>
                    <p className="text-xs text-emerald-100/80 mt-1 leading-snug">
                      Sign in with your roll number, link Google anytime later
                    </p>
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-white">Live GPS Check</div>
                    <p className="text-xs text-emerald-100/80 mt-1 leading-snug">
                      Photo reports verify presence within 300m of SCIT
                    </p>
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-white">Green Points</div>
                    <p className="text-xs text-emerald-100/80 mt-1 leading-snug">
                      Unlock campus badges and canteen rewards
                    </p>
                  </div>
                </div>

                {directQrZone && (
                  <div className="bg-emerald-900/75 backdrop-blur-md border border-emerald-400/35 rounded-xl px-4 py-3 text-sm text-emerald-50 flex items-center gap-2.5 max-w-lg">
                    <MapPin className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
                    <span>
                      QR scanned for <strong>{directQrZone}</strong>. Sign in as a student or staff member to submit your report.
                    </span>
                  </div>
                )}
              </div>
            </section>

            {/* Single focal sign-in surface */}
            <div className="w-full max-w-lg mx-auto lg:max-w-none flex flex-col justify-center gap-4">
              <section className="bg-white/95 dark:bg-[#0B1412]/95 backdrop-blur-md border border-slate-200/90 dark:border-emerald-900/50 rounded-3xl p-6 sm:p-8 shadow-xl shadow-slate-900/5 dark:shadow-black/40">
                <div className="mb-6 space-y-1">
                  <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                    Welcome back
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Choose your campus role to continue to SR Swachh.
                  </p>
                </div>

                <PortalSignInPanel
                  loginTab={loginTab}
                  setLoginTab={setLoginTab}
                  studentIdMode={studentIdMode}
                  setStudentIdMode={setStudentIdMode}
                  studentIdInput={studentIdInput}
                  setStudentIdInput={setStudentIdInput}
                  studentNameInput={studentNameInput}
                  setStudentNameInput={setStudentNameInput}
                  departmentInput={departmentInput}
                  setDepartmentInput={setDepartmentInput}
                  yearOfStudyInput={yearOfStudyInput}
                  setYearOfStudyInput={setYearOfStudyInput}
                  collegeEmailInput={collegeEmailInput}
                  setCollegeEmailInput={setCollegeEmailInput}
                  studentPasswordInput={studentPasswordInput}
                  setStudentPasswordInput={setStudentPasswordInput}
                  studentConfirmPasswordInput={studentConfirmPasswordInput}
                  setStudentConfirmPasswordInput={setStudentConfirmPasswordInput}
                  staffStatus={staffStatus}
                  staffAuth={staffAuth}
                  onClearStaffAuth={() => updateStaffAuth(null)}
                  staffNameInput={staffNameInput}
                  setStaffNameInput={setStaffNameInput}
                  staffRoleInput={staffRoleInput}
                  setStaffRoleInput={setStaffRoleInput}
                  staffPasscodeInput={staffPasscodeInput}
                  setStaffPasscodeInput={setStaffPasscodeInput}
                  authorityStatus={authorityStatus}
                  authorityNameInput={authorityNameInput}
                  setAuthorityNameInput={setAuthorityNameInput}
                  authorityDesignationInput={authorityDesignationInput}
                  setAuthorityDesignationInput={setAuthorityDesignationInput}
                  authorityPasscodeInput={authorityPasscodeInput}
                  setAuthorityPasscodeInput={setAuthorityPasscodeInput}
                  authError={authError}
                  onClearAuthError={() => setAuthError('')}
                  signingIn={signingIn}
                  onStudentIdLogin={handleStudentIdLogin}
                  onStudentIdRegister={handleStudentIdRegister}
                  onStaffAuth={handleStaffAuth}
                  onAuthorityAuth={handleAuthorityAuth}
                  showInstallCard
                />
              </section>

              <p className="sm:hidden text-[13px] text-center text-slate-600 dark:text-slate-400">
                Reporting requires live GPS within 300m of SCIT campus.
              </p>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const workspaceProfile = activeProfile;
  const studentNavItems: {
    id: NavTab;
    label: string;
    mobileLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'home', label: strings.navHome, mobileLabel: strings.navHome, icon: Home },
    { id: 'map', label: strings.navMap, mobileLabel: strings.navMap, icon: MapPin },
    { id: 'charts', label: strings.navCharts, mobileLabel: strings.navCharts, icon: BarChart3 },
    { id: 'reports', label: strings.navReports, mobileLabel: strings.navReports, icon: ListChecks },
    { id: 'account', label: strings.navProfile, mobileLabel: strings.navProfile, icon: UserCircle2 },
  ];

  const navItems = effectiveRole === 'admin' ? adminNavItems : studentNavItems;
  const activeNav = navItems.find((n) => n.id === activeTab) || navItems[0];
  const staffUnreadCount = staffNotifications.filter((n) => !n.read).length;

  return (
    <div className="min-h-screen bg-[#F3F6F5] dark:bg-[#060D0B] flex flex-col">
      {quotaBanner}
      <OfflineIndicator />

      <div className="flex-1 flex min-h-0">
        {/* Desktop Sidebar */}
        <aside className="hidden md:flex md:w-[268px] md:flex-col bg-gradient-to-b from-[#071D16] via-[#071913] to-[#05120E] border-r border-emerald-950/80 text-slate-100 shrink-0">
          <div className="px-4 py-5 border-b border-white/10 space-y-3.5">
            <div className="bg-white rounded-xl p-2 shadow-xs">
              <img
                src={COLLEGE_INFO.logoPath}
                alt="Sri Chaitanya Institute of Technology & Research, Khammam Logo"
                className="w-full h-11 object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="space-y-1">
              <SrSwachhLogo size="sm" light />
              <div className="text-xs text-emerald-200/75 truncate">
                {effectiveRole === 'admin'
                  ? 'Staff & Housekeeping Hub'
                  : 'SCITR Student Portal'}
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-4">
            <nav className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`w-full min-h-[42px] flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-medium rounded-xl transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-950/50'
                        : 'text-emerald-50/75 hover:bg-white/8 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {effectiveRole === 'admin' && item.id === 'home' && staffUnreadCount > 0 && (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold bg-rose-600 text-white rounded-md font-mono">
                        {staffUnreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <SidebarRewardsWidget
              profile={workspaceProfile}
              leaderboard={leaderboard}
              isAdmin={effectiveRole === 'admin'}
              onOpenRewardsPage={() => setActiveTab('account')}
              onRewardClaimed={showToast}
              highlightedRewardIds={highlightedRewardIds}
              onCelebrate={setCelebrationEvent}
            />
          </div>

          <div className="p-4 border-t border-slate-800 space-y-2.5">
            <button
              type="button"
              onClick={() => setActiveTab('account')}
              className="w-full text-left text-xs rounded-lg p-1.5 -m-1.5 hover:bg-slate-800 transition-colors"
            >
              <div className="font-medium text-white truncate">
                {effectiveRole === 'admin' && staffAuth
                  ? staffAuth.session.staffName
                  : workspaceProfile.displayName}
              </div>
              <div className="text-slate-400 truncate">
                {effectiveRole === 'admin'
                  ? staffAuth?.session.roleTitle || 'Campus Staff'
                  : `${workspaceProfile.studentId ? `${workspaceProfile.studentId} · ` : ''}${workspaceProfile.greenPoints} pts`}
              </div>
            </button>
            <ThemeToggle theme={theme} onToggle={toggleTheme} variant="sidebar" />
            <PWAInstallButton variant="sidebar" />
            <button
              type="button"
              onClick={handleWorkspaceSignOut}
              className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>
        </aside>

        {/* Mobile Slide-out Nav (Strictly 4 Screens) */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 md:hidden flex">
            <div
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative w-64 max-w-[82vw] bg-gradient-to-b from-[#071D16] to-[#05120E] text-slate-100 flex flex-col z-50 pb-[env(safe-area-inset-bottom)]">
              <div className="px-4 py-4 border-b border-slate-800 space-y-2.5">
                <div className="bg-white rounded-lg p-1.5">
                  <img
                    src={COLLEGE_INFO.logoPath}
                    alt="Sri Chaitanya Institute of Technology & Research, Khammam Logo"
                    className="w-full h-10 object-contain"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <SrSwachhLogo size="sm" light />
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center -mr-2 text-slate-400 hover:text-white rounded-lg"
                    aria-label="Close navigation menu"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-4">
                <nav className="space-y-1.5">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                          active
                            ? 'bg-emerald-700 text-white'
                            : 'text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </nav>

                <SidebarRewardsWidget
                  profile={workspaceProfile}
                  leaderboard={leaderboard}
                  isAdmin={effectiveRole === 'admin'}
                  onOpenRewardsPage={() => {
                    setActiveTab('account');
                    setMobileMenuOpen(false);
                  }}
                  onRewardClaimed={showToast}
                  highlightedRewardIds={highlightedRewardIds}
                  onCelebrate={(ev) => {
                    setMobileMenuOpen(false);
                    setCelebrationEvent(ev);
                  }}
                />
              </div>
              <div className="p-4 border-t border-slate-800 space-y-2.5">
                <div
                  role="group"
                  aria-label="Mobile language switcher"
                  className="grid grid-cols-3 gap-1 p-1 bg-slate-800 border border-slate-700 rounded-lg"
                >
                  {LANGUAGE_LABELS.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => updateLang(item.code)}
                      className={`min-h-[38px] text-xs font-semibold rounded-md transition-colors ${
                        lang === item.code
                          ? 'bg-emerald-700 text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {item.short}
                    </button>
                  ))}
                </div>
                <ThemeToggle theme={theme} onToggle={toggleTheme} variant="sidebar" />
                <PWAInstallButton variant="sidebar" />
                <button
                  type="button"
                  onClick={handleWorkspaceSignOut}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Main Workspace Column */}
        <div className="flex-1 flex flex-col min-w-0">
          <header className="sticky top-0 z-20 bg-white/85 dark:bg-[#0B1412]/85 backdrop-blur-lg border-b border-slate-200/80 dark:border-emerald-950/80 px-3 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="md:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                aria-label="Open navigation menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 truncate">
                <span className="font-semibold text-slate-900 dark:text-slate-100">SR Swachh</span>
                <span className="hidden sm:inline mx-1.5 sm:mx-2 text-slate-300 dark:text-slate-700">/</span>
                <span className="hidden sm:inline">{activeNav.label}</span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
              <div
                role="group"
                aria-label="Language switcher"
                className="hidden sm:inline-flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shrink-0"
              >
                {LANGUAGE_LABELS.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => updateLang(item.code)}
                    className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                      lang === item.code
                        ? 'bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                    title={item.name}
                  >
                    {item.short}
                  </button>
                ))}
              </div>
              <ThemeToggle theme={theme} onToggle={toggleTheme} />
              <NotificationBell
                title={
                  effectiveRole === 'admin'
                    ? 'Staff Report Notifications'
                    : 'Cleanup Check Alerts'
                }
                notifications={
                  effectiveRole === 'admin' ? staffNotifications : studentNotifications
                }
                emptyText={
                  effectiveRole === 'admin'
                    ? 'No student or QR reports waiting right now.'
                    : 'No cleanup verifications waiting for you.'
                }
                onSelectNotification={(n) => {
                  setFocusedReportId(n.reportId);
                  setActiveTab('reports');
                }}
              />
              {effectiveRole === 'student' && (
                <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
                  {workspaceProfile.greenPoints} Pts
                </span>
              )}
              <button
                type="button"
                onClick={() => openReportForZone(undefined)}
                className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 min-h-[40px] sm:min-h-0 text-xs sm:text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Camera className="w-4 h-4 shrink-0" />
                <span className="sm:hidden">Report</span>
                <span className="hidden sm:inline">{strings.reportGarbage}</span>
              </button>
            </div>
          </header>

          {toast && (
            <div className="mx-4 sm:mx-8 mt-4 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs sm:text-sm px-4 py-2.5 rounded-lg">
              {toast}
            </div>
          )}

          <main className="flex-1 p-4 pb-24 sm:p-8 md:pb-8 max-w-[1320px] w-full mx-auto">
            {/* Screen 1: Student Home OR Staff Hub */}
            {activeTab === 'home' &&
              (effectiveRole === 'admin' ? (
                <AdminDashboardView
                  profile={workspaceProfile}
                  reports={reports}
                  bins={bins}
                  logs={logs}
                  staffNotifications={staffNotifications}
                  onNavigate={setActiveTab}
                />
              ) : (
                <OverviewView
                  profile={workspaceProfile}
                  reports={reports}
                  bins={bins}
                  lang={lang}
                  onNavigate={setActiveTab}
                  onOpenReportModal={(z) => openReportForZone(z, Boolean(z))}
                  onOpenScannerModal={() => setScannerModalOpen(true)}
                  onOpenCommandPalette={() => setCommandPaletteOpen(true)}
                />
              ))}

            {/* Screen 2: Campus Map (+ Staff Cleanup Route sub-toggle) */}
            {activeTab === 'map' && (
              <CampusMapView
                bins={bins}
                reports={reports}
                profile={effectiveRole === 'admin' ? { ...workspaceProfile, role: 'admin' } : workspaceProfile}
                quotaExceeded={quotaExceeded}
                lang={lang}
                onReportZone={(zone) => openReportForZone(zone, true)}
                onOpenScannerModal={() => setScannerModalOpen(true)}
                onNavigateReports={() => setActiveTab('reports')}
              />
            )}

            {/* Screen 3: Dedicated Recharts Analytics & Block Trends */}
            {activeTab === 'charts' && (
              <AnalyticsChartsView
                logs={logs}
                reports={reports}
                bins={bins}
                profile={effectiveRole === 'admin' ? { ...workspaceProfile, role: 'admin' } : workspaceProfile}
                theme={theme}
                isAdmin={effectiveRole === 'admin'}
                onNavigate={setActiveTab}
              />
            )}

            {/* Screen 4: Reports & Proof */}
            {activeTab === 'reports' && (
              <ReportsFeedView
                reports={reports}
                profile={effectiveRole === 'admin' ? { ...workspaceProfile, role: 'admin' } : workspaceProfile}
                onOpenReportModal={() => openReportForZone(undefined)}
                initialFocusReportId={focusedReportId}
                lang={lang}
              />
            )}

            {/* Screen 4: Student Profile & Rewards OR Staff Daily Ledger */}
            {activeTab === 'account' &&
              (effectiveRole === 'admin' ? (
                <div className="space-y-6">
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {staffAuth?.session.staffName || workspaceProfile.displayName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {staffAuth?.session.roleTitle || 'Campus Staff'} · {workspaceProfile.email}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleWorkspaceSignOut}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] sm:min-h-0 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign Out
                    </button>
                  </div>
                  <ComplianceDashboardView
                    logs={logs}
                    reports={reports}
                    profile={workspaceProfile}
                  />
                </div>
              ) : (
                <StudentAccountView
                  profile={workspaceProfile}
                  leaderboard={leaderboard}
                  myRewards={myRewards}
                  lang={lang}
                  onChangeLang={updateLang}
                  onSaved={showToast}
                  highlightedBadgeIds={highlightedBadgeIds}
                  highlightedRewardIds={highlightedRewardIds}
                  onCelebrate={setCelebrationEvent}
                  onLinkGoogle={campusAuth?.token ? handleLinkGoogleAccount : undefined}
                  onUnlinkGoogle={campusAuth?.token ? handleUnlinkGoogleAccount : undefined}
                  googleBusy={googleLinkBusy}
                  googleError={googleLinkError}
                />
              ))}
          </main>
        </div>
      </div>

      {/* Mobile One-Tap Geotagged Camera Quick Action */}
      {!reportModalOpen && !scannerModalOpen && !mobileMenuOpen && (
        <button
          type="button"
          onClick={() => openReportForZone(undefined)}
          aria-label="Quick geotagged waste report"
          title="Quick geotagged report"
          className="md:hidden fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 w-[52px] h-[52px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 active:scale-95 text-white shadow-lg shadow-emerald-950/25 border border-emerald-500/30 flex items-center justify-center transition-transform"
        >
          <Camera className="w-6 h-6" />
        </button>
      )}

      {/* Mobile Thumb-Friendly Bottom Navigation (5 Screens) */}
      <nav
        aria-label="Mobile quick navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 px-1.5 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] grid grid-cols-5 gap-0.5"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative min-h-[46px] flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl text-[11px] font-medium active:scale-95 transition-all ${
                active
                  ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/50'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0.5 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full bg-emerald-600 dark:bg-emerald-400"
                />
              )}
              <Icon className={`w-5 h-5 ${active ? 'scale-105' : ''} transition-transform`} />
              <span className="truncate max-w-full">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* AI Bin Scanner Modal */}
      {scannerModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
          onClick={() => setScannerModalOpen(false)}
        >
          <div
            className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl max-w-4xl w-full max-h-[92dvh] overflow-y-auto p-4 sm:p-6 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Which Bin? — AI Waste Scanner
              </div>
              <button
                type="button"
                onClick={() => setScannerModalOpen(false)}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center -mr-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800"
                aria-label="Close bin scanner"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <WasteScannerView
              profile={workspaceProfile}
              onNavigateReports={() => {
                setScannerModalOpen(false);
                setActiveTab('reports');
              }}
              onAwarded={showToast}
            />
          </div>
        </div>
      )}

      <QuickReportModal
        isOpen={reportModalOpen}
        onClose={() => {
          setReportModalOpen(false);
          setReportIsQrDirect(false);
        }}
        profile={workspaceProfile}
        initialZone={reportInitialZone}
        isQrDirect={reportIsQrDirect}
        lang={lang}
        onSuccess={showToast}
      />

      <CelebrationOverlay
        event={celebrationEvent}
        onDismiss={() => setCelebrationEvent(null)}
        onViewRewards={() => setActiveTab('account')}
      />

      <CommandPaletteModal
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        mode={effectiveRole === 'admin' ? 'admin' : 'student'}
        theme={theme}
        lang={lang}
        reports={reports}
        onToggleTheme={toggleTheme}
        onChangeLang={updateLang}
        onNavigate={setActiveTab}
        onOpenReport={(z) => openReportForZone(z, Boolean(z))}
        onOpenScanner={() => setScannerModalOpen(true)}
        onFocusReport={setFocusedReportId}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PWAUpdateBanner />
      <SwachhWorkspace />
    </ErrorBoundary>
  );
}
