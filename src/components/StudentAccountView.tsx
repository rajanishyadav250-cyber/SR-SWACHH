import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Check,
  Coffee,
  Edit3,
  GraduationCap,
  Loader2,
  Save,
  Trophy,
} from 'lucide-react';
import {
  BADGE_RULES,
  CAMPUS_ZONES,
  COLLEGE_INFO,
  computeBadges,
  REWARD_CATALOG,
  SCIT_DEPARTMENTS,
  SCIT_RESIDENCE_TYPES,
  SCIT_YEARS,
  type LanguageCode,
  type LeaderboardEntry,
  type ResidenceType,
  type RewardCatalogItem,
  type RewardRedemption,
  type UserProfile,
} from '../types.ts';
import { LANGUAGE_LABELS } from '../i18n.ts';
import {
  isValidScitStudentId,
  markVoucherRedeemed,
  redeemReward,
  updateFullStudentProfile,
} from '../services/firestoreService.ts';
import type { CelebrationEvent } from './CelebrationOverlay.tsx';

interface StudentAccountViewProps {
  profile: UserProfile;
  leaderboard: LeaderboardEntry[];
  myRewards: RewardRedemption[];
  lang?: LanguageCode;
  onChangeLang?: (lang: LanguageCode) => void;
  onSaved?: (message: string) => void;
  highlightedBadgeIds?: string[];
  highlightedRewardIds?: string[];
  onCelebrate?: (event: CelebrationEvent) => void;
  onLinkGoogle?: () => Promise<void>;
  onUnlinkGoogle?: () => Promise<void>;
  googleBusy?: boolean;
  googleError?: string;
}

export const StudentAccountView: React.FC<StudentAccountViewProps> = ({
  profile,
  leaderboard,
  myRewards,
  lang = 'en',
  onChangeLang,
  onSaved,
  highlightedBadgeIds = [],
  highlightedRewardIds = [],
  onCelebrate,
  onLinkGoogle,
  onUnlinkGoogle,
  googleBusy = false,
  googleError = '',
}) => {
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [studentId, setStudentId] = useState(profile.studentId || '');
  const [department, setDepartment] = useState(profile.department);
  const [yearOfStudy, setYearOfStudy] = useState(
    profile.yearOfStudy || SCIT_YEARS[0]
  );
  const [section, setSection] = useState(profile.section || '');
  const [phone, setPhone] = useState(profile.phone || '');
  const [residenceType, setResidenceType] = useState<ResidenceType>(
    profile.residenceType || 'Day Scholar'
  );
  const [campusBlock, setCampusBlock] = useState(
    profile.campusBlock || CAMPUS_ZONES[0].name
  );

  const [saving, setSaving] = useState(false);
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [pointsBumpKey, setPointsBumpKey] = useState(0);
  const [lastClaimedCode, setLastClaimedCode] = useState<string | null>(null);
  const prevPointsRef = useRef<{ uid: string; points: number }>({
    uid: profile.uid,
    points: profile.greenPoints,
  });

  useEffect(() => {
    setDisplayName(profile.displayName);
    setStudentId(profile.studentId || '');
    setDepartment(profile.department);
    setYearOfStudy(profile.yearOfStudy || SCIT_YEARS[0]);
    setSection(profile.section || '');
    setPhone(profile.phone || '');
    setResidenceType(profile.residenceType || 'Day Scholar');
    setCampusBlock(profile.campusBlock || CAMPUS_ZONES[0].name);
  }, [profile]);

  useEffect(() => {
    const prev = prevPointsRef.current;
    if (prev.uid !== profile.uid) {
      prevPointsRef.current = { uid: profile.uid, points: profile.greenPoints };
      return;
    }
    if (profile.greenPoints > prev.points) {
      setPointsBumpKey((k) => k + 1);
    }
    prevPointsRef.current = { uid: profile.uid, points: profile.greenPoints };
  }, [profile.uid, profile.greenPoints]);

  const earnedBadges = computeBadges(profile.greenPoints);

  async function handleProfileSave(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage('');
    setStatusMessage('');

    if (displayName.trim().length < 2) {
      setErrorMessage('Please enter your full name (at least 2 characters).');
      return;
    }
    if (studentId.trim().length > 0 && !isValidScitStudentId(studentId)) {
      setErrorMessage(
        'Student ID must be 4–24 letters, numbers, or hyphens (e.g. 24K11A0501).'
      );
      return;
    }

    setSaving(true);
    try {
      await updateFullStudentProfile(profile, {
        displayName,
        studentId,
        department,
        yearOfStudy,
        section,
        phone,
        residenceType,
        campusBlock,
      });
      const msg = 'Student profile updated.';
      setStatusMessage(msg);
      setEditing(false);
      onSaved?.(msg);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to save profile.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleRedeem(item: RewardCatalogItem) {
    setErrorMessage('');
    setStatusMessage('');
    setRedeemingId(item.id);
    try {
      const code = await redeemReward(profile, item);
      setLastClaimedCode(code);
      setStatusMessage(
        `Redeemed "${item.title}". Show voucher code ${code} at ${item.vendor}.`
      );
      onCelebrate?.({
        eventId: `claim-${item.id}-${code}-${Date.now()}`,
        kind: 'reward_claimed',
        title: item.title,
        subtitle: `Show this voucher code at ${item.vendor} to redeem your Green Points reward.`,
        pointsLabel: `${item.pointsCost} pts`,
        voucherCode: code,
        vendor: item.vendor,
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to redeem reward.'
      );
    } finally {
      setRedeemingId(null);
    }
  }

  async function handleMarkVoucherUsed(redemptionId: string) {
    setErrorMessage('');
    setStatusMessage('');
    try {
      await markVoucherRedeemed(redemptionId);
      setStatusMessage('Voucher marked as used.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to update voucher status.'
      );
    }
  }

  return (
    <div className="swachh-rise space-y-6">
      {/* Digital ID & Points Summary */}
      <section className="bg-gradient-to-br from-white via-white to-emerald-50/45 dark:from-[#0B1412] dark:via-[#0B1412] dark:to-[#071F18]/65 border border-slate-200/85 dark:border-emerald-900/60 rounded-3xl p-5 sm:p-7 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <GraduationCap className="w-3.5 h-3.5 shrink-0" />
              <span>{COLLEGE_INFO.abbreviation} Student ID</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {profile.displayName}
            </h1>
            <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                {profile.studentId || 'No Roll No. saved'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{profile.department}</span>
              <span aria-hidden="true">·</span>
              <span>{profile.yearOfStudy || '1st Year'}</span>
              <span aria-hidden="true">·</span>
              <span>{profile.residenceType || 'Day Scholar'}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <div className="text-left sm:text-right">
              <div className="text-xs text-slate-500 dark:text-slate-400">Complaints · Verified</div>
              <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {profile.reportsCount} filed · {profile.verifiedCount} verified
              </div>
            </div>
            <div className="text-left sm:text-right">
              <div className="text-xs text-slate-500 dark:text-slate-400">Green Points</div>
              <div
                key={`pts-${pointsBumpKey}`}
                className={`text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 ${
                  pointsBumpKey > 0 ? 'celebration-points-bump' : ''
                }`}
              >
                {profile.greenPoints} pts
              </div>
            </div>
            {onChangeLang && (
              <div
                className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                role="group"
                aria-label="Language"
              >
                {LANGUAGE_LABELS.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => onChangeLang(item.code)}
                    className={`min-h-[34px] px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      lang === item.code
                        ? 'bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {item.short}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => setEditing((prev) => !prev)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Edit3 className="w-3.5 h-3.5" />
              {editing ? 'Close Edit' : 'Edit Profile'}
            </button>
          </div>
        </div>

        {/* Collapsible Edit Profile Form */}
        {editing && (
          <form
            onSubmit={handleProfileSave}
            className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3 py-2 text-base sm:text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  SCITR Roll No. / Student ID
                </label>
                <input
                  type="text"
                  maxLength={24}
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value.toUpperCase())}
                  placeholder="e.g. 24K11A0501"
                  className="w-full px-3 py-2 text-base sm:text-sm font-mono uppercase bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Department
                </label>
                <select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full px-3 py-2 text-base sm:text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  {SCIT_DEPARTMENTS.filter((d) => d !== 'Faculty & Staff').map(
                    (dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Year of Study
                </label>
                <select
                  value={yearOfStudy}
                  onChange={(e) => setYearOfStudy(e.target.value)}
                  className="w-full px-3 py-2 text-base sm:text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  {SCIT_YEARS.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Section
                </label>
                <input
                  type="text"
                  maxLength={24}
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  placeholder="e.g. Section A"
                  className="w-full px-3 py-2 text-base sm:text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Campus Category
                </label>
                <select
                  value={residenceType}
                  onChange={(e) =>
                    setResidenceType(e.target.value as ResidenceType)
                  }
                  className="w-full px-3 py-2 text-base sm:text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  {SCIT_RESIDENCE_TYPES.filter(
                    (rt) => rt !== 'Faculty / Staff'
                  ).map((rt) => (
                    <option key={rt} value={rt}>
                      {rt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Primary SCITR Block
                </label>
                <select
                  value={campusBlock}
                  onChange={(e) => setCampusBlock(e.target.value)}
                  className="w-full px-3 py-2 text-base sm:text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  {CAMPUS_ZONES.map((z) => (
                    <option key={z.id} value={z.name}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                {saving ? 'Saving...' : 'Save Details'}
              </button>
            </div>
          </form>
        )}

        {/* Post-login Google Account Connection */}
        {(onLinkGoogle || profile.googleLinked) && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Google Account Sign-In
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                {profile.googleLinked
                  ? `Connected · ${profile.googleEmail || profile.email}`
                  : 'Connect your Google account now that you are signed in with your College ID.'}
              </div>
              {googleError && (
                <div className="text-xs text-rose-700 dark:text-rose-300 pt-0.5">
                  {googleError}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {profile.googleLinked ? (
                onUnlinkGoogle && (
                  <button
                    type="button"
                    disabled={googleBusy}
                    onClick={() => void onUnlinkGoogle()}
                    className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {googleBusy ? 'Updating...' : 'Disconnect Google'}
                  </button>
                )
              ) : (
                onLinkGoogle && (
                  <button
                    type="button"
                    disabled={googleBusy}
                    onClick={() => void onLinkGoogle()}
                    className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {googleBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                        />
                      </svg>
                    )}
                    <span>{googleBusy ? 'Connecting...' : 'Sign in with Google'}</span>
                  </button>
                )
              )}
            </div>
          </div>
        )}

        {/* Badges */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          {BADGE_RULES.map((b) => {
            const unlocked = profile.greenPoints >= b.thresholdPoints;
            const justUnlocked = highlightedBadgeIds.includes(b.id);
            return (
              <div
                key={b.id}
                className={`p-3 rounded-lg border transition-colors ${
                  unlocked
                    ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/40'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 opacity-70'
                } ${
                  justUnlocked
                    ? 'celebration-item-scale ring-2 ring-emerald-500/70 dark:ring-emerald-400/70 shadow-md shadow-emerald-500/15'
                    : ''
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <Award
                    className={`w-4 h-4 shrink-0 ${
                      unlocked
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <span className="truncate">{b.label}</span>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                  {b.thresholdPoints} pts · {unlocked ? 'Unlocked' : 'Locked'}
                </div>
              </div>
            );
          })}
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
          <span>
            Earn points: +10 report waste · +25 confirm cleanup · +2 AI bin scan
          </span>
          <span className="font-mono">
            {earnedBadges.length}/{BADGE_RULES.length} badges unlocked
          </span>
        </div>
      </section>

      {statusMessage && (
        <div className="text-sm text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-lg px-4 py-3">
          {statusMessage}
        </div>
      )}
      {errorMessage && (
        <div className="text-sm text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg px-4 py-3">
          {errorMessage}
        </div>
      )}

      {/* Canteen & Bookshop Rewards + Leaderboard */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            SCITR Canteen &amp; Bookshop Rewards
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {REWARD_CATALOG.map((item) => {
              const affordable = profile.greenPoints >= item.pointsCost;
              const justUnlocked = highlightedRewardIds.includes(item.id);
              const isCafe = item.vendor === 'SCIT Campus Cafe';
              return (
                <div
                  key={item.id}
                  className={`bg-white dark:bg-slate-900 border rounded-xl p-4 flex flex-col justify-between space-y-3 transition-colors ${
                    justUnlocked
                      ? 'celebration-item-scale border-emerald-400 dark:border-emerald-500 ring-2 ring-emerald-500/60 dark:ring-emerald-400/60 shadow-md shadow-emerald-500/15'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                        {isCafe ? (
                          <Coffee className="w-3.5 h-3.5" />
                        ) : (
                          <BookOpen className="w-3.5 h-3.5" />
                        )}
                        {item.vendor}
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {item.pointsCost} pts
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!affordable || redeemingId === item.id}
                    onClick={() => void handleRedeem(item)}
                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-500 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {redeemingId === item.id && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    {affordable
                      ? `Redeem (${item.pointsCost} pts)`
                      : `Need ${item.pointsCost - profile.greenPoints} more pts`}
                  </button>
                </div>
              );
            })}
          </div>

          {myRewards.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-slate-100">
                My Vouchers ({myRewards.length})
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {myRewards.map((r) => (
                  <div
                    key={r.id}
                    className={`px-5 py-3 flex items-center justify-between gap-4 ${
                      lastClaimedCode === r.voucherCode
                        ? 'celebration-item-scale bg-emerald-50/70 dark:bg-emerald-950/40'
                        : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {r.rewardTitle}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {r.vendor} · Code:{' '}
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {r.voucherCode}
                        </span>
                      </div>
                    </div>
                    {r.status === 'active' ? (
                      <button
                        type="button"
                        onClick={() => void handleMarkVoucherUsed(r.id)}
                        className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        Mark Used
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                        <Check className="w-3.5 h-3.5" />
                        Used
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* SCITR Clean Campus Leaderboard */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                SCITR Green Leaderboard
              </h2>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">Top Students</span>
          </div>

          {leaderboard.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Leaderboard updates as students report and verify cleanups.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {leaderboard.slice(0, 10).map((entry, index) => {
                const isMe = entry.uid === profile.uid;
                return (
                  <div
                    key={entry.uid}
                    className={`px-5 py-3 flex items-center justify-between gap-4 ${
                      isMe ? 'bg-emerald-50/50 dark:bg-emerald-950/40' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-6 text-xs font-mono font-semibold tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                        #{index + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {entry.displayName} {isMe ? '(You)' : ''}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {entry.department} · {entry.reportsCount} reports
                        </div>
                      </div>
                    </div>
                    <div className="text-sm font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
                      {entry.greenPoints} pts
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
