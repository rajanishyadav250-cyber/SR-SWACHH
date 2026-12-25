import React, { useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import {
  SCIT_DEPARTMENTS,
  SCIT_YEARS,
  type StaffSession,
} from '../types.ts';
import { normalizeScitStudentId } from '../services/firestoreService.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

export type PortalLoginTab = 'student' | 'staff' | 'authority';
export type StudentIdMode = 'login' | 'register';

interface PortalSignInPanelProps {
  loginTab: PortalLoginTab;
  setLoginTab: (tab: PortalLoginTab) => void;
  studentIdMode: StudentIdMode;
  setStudentIdMode: (mode: StudentIdMode) => void;
  studentIdInput: string;
  setStudentIdInput: (val: string) => void;
  studentNameInput: string;
  setStudentNameInput: (val: string) => void;
  departmentInput: string;
  setDepartmentInput: (val: string) => void;
  yearOfStudyInput: string;
  setYearOfStudyInput: (val: string) => void;
  collegeEmailInput: string;
  setCollegeEmailInput: (val: string) => void;
  studentPasswordInput: string;
  setStudentPasswordInput: (val: string) => void;
  studentConfirmPasswordInput: string;
  setStudentConfirmPasswordInput: (val: string) => void;
  staffStatus: { loaded: boolean; mode: 'env' | 'claimed' | 'unclaimed' };
  staffAuth: { token: string; session: StaffSession } | null;
  onClearStaffAuth: () => void;
  staffNameInput: string;
  setStaffNameInput: (val: string) => void;
  staffRoleInput: string;
  setStaffRoleInput: (val: string) => void;
  staffPasscodeInput: string;
  setStaffPasscodeInput: (val: string) => void;
  authorityStatus: { loaded: boolean; mode: 'env' | 'claimed' | 'unclaimed' };
  authorityNameInput: string;
  setAuthorityNameInput: (val: string) => void;
  authorityDesignationInput: string;
  setAuthorityDesignationInput: (val: string) => void;
  authorityPasscodeInput: string;
  setAuthorityPasscodeInput: (val: string) => void;
  authError: string;
  onClearAuthError: () => void;
  signingIn: boolean;
  onStudentIdLogin: (e: React.FormEvent) => void;
  onStudentIdRegister: (e: React.FormEvent) => void;
  onStaffAuth: (e: React.FormEvent) => void;
  onAuthorityAuth: (e: React.FormEvent) => void;
  showInstallCard?: boolean;
}

const INPUT_BASE =
  'w-full px-3.5 py-2.5 min-h-[46px] text-[15px] leading-snug bg-[#F8FAF9] dark:bg-[#07110E] border border-slate-300/90 dark:border-emerald-900/70 text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 rounded-xl transition-all focus:outline-none focus:bg-white dark:focus:bg-[#091512] focus:border-emerald-600 focus:ring-3 focus:ring-emerald-600/20';

const LABEL_BASE =
  'block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5';

export const PortalSignInPanel: React.FC<PortalSignInPanelProps> = ({
  loginTab,
  setLoginTab,
  studentIdMode,
  setStudentIdMode,
  studentIdInput,
  setStudentIdInput,
  studentNameInput,
  setStudentNameInput,
  departmentInput,
  setDepartmentInput,
  yearOfStudyInput,
  setYearOfStudyInput,
  collegeEmailInput,
  setCollegeEmailInput,
  studentPasswordInput,
  setStudentPasswordInput,
  studentConfirmPasswordInput,
  setStudentConfirmPasswordInput,
  staffStatus,
  staffAuth,
  onClearStaffAuth,
  staffNameInput,
  setStaffNameInput,
  staffRoleInput,
  setStaffRoleInput,
  staffPasscodeInput,
  setStaffPasscodeInput,
  authorityStatus,
  authorityNameInput,
  setAuthorityNameInput,
  authorityDesignationInput,
  setAuthorityDesignationInput,
  authorityPasscodeInput,
  setAuthorityPasscodeInput,
  authError,
  onClearAuthError,
  signingIn,
  onStudentIdLogin,
  onStudentIdRegister,
  onStaffAuth,
  onAuthorityAuth,
  showInstallCard = false,
}) => {
  const [showStudentPass, setShowStudentPass] = useState(false);
  const [showStaffPass, setShowStaffPass] = useState(false);
  const [showAuthorityPass, setShowAuthorityPass] = useState(false);

  const isLoginEmail = studentIdInput.includes('@');
  const cleanStudentPreview = isLoginEmail
    ? ''
    : normalizeScitStudentId(studentIdInput);
  const hasRawIdDifference =
    Boolean(studentIdInput.trim()) &&
    !isLoginEmail &&
    cleanStudentPreview !== studentIdInput.trim();
  const studentDepartments = SCIT_DEPARTMENTS.filter((d) => d !== 'Faculty & Staff');
  const studentYears = SCIT_YEARS.filter((yr) => yr !== 'Faculty / Staff');
  const showRegisterRecovery = /no registered.*account found/i.test(authError);
  const showSignInRecovery = /already registered/i.test(authError);

  function switchToRegister() {
    if (isLoginEmail) {
      setCollegeEmailInput(studentIdInput.trim().toLowerCase());
      setStudentIdInput('');
    } else if (cleanStudentPreview) {
      setStudentIdInput(cleanStudentPreview);
    }
    setStudentIdMode('register');
    onClearAuthError();
  }

  function switchToSignIn() {
    setStudentIdMode('login');
    onClearAuthError();
  }

  return (
    <div className="space-y-5">
      {/* 3-Role Portal Switcher: Students | Staff | Higher Authority */}
      <div
        role="tablist"
        aria-label="Select campus login role"
        className="grid grid-cols-3 gap-1 p-1 bg-[#EFF3F2] dark:bg-[#07120E] border border-slate-200/80 dark:border-emerald-950/90 rounded-2xl"
      >
        <button
          type="button"
          role="tab"
          aria-selected={loginTab === 'student'}
          onClick={() => {
            setLoginTab('student');
            onClearAuthError();
          }}
          className={`min-h-[44px] w-full py-2 px-2 text-[13px] font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
            loginTab === 'student'
              ? 'bg-white dark:bg-slate-950 text-emerald-800 dark:text-emerald-300 shadow-xs'
              : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <GraduationCap className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Students</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={loginTab === 'staff'}
          onClick={() => {
            setLoginTab('staff');
            onClearAuthError();
          }}
          className={`min-h-[44px] w-full py-2 px-2 text-[13px] font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
            loginTab === 'staff'
              ? 'bg-white dark:bg-slate-950 text-emerald-800 dark:text-emerald-300 shadow-xs'
              : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Staff</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={loginTab === 'authority'}
          onClick={() => {
            setLoginTab('authority');
            onClearAuthError();
          }}
          className={`min-h-[44px] w-full py-2 px-2 text-[13px] font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
            loginTab === 'authority'
              ? 'bg-white dark:bg-slate-950 text-emerald-800 dark:text-emerald-300 shadow-xs'
              : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="sm:hidden">Authority</span>
          <span className="hidden sm:inline">Higher Authority</span>
        </button>
      </div>

      {loginTab === 'student' ? (
        <div className="space-y-4">
          {/* Clear Sign In vs Register Student ID toggle */}
          <div className="grid grid-cols-2 gap-1 border-b border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={switchToSignIn}
              className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded-t-md ${
                studentIdMode === 'login'
                  ? 'border-emerald-700 text-emerald-800 dark:text-emerald-300 dark:border-emerald-400'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Sign In</span>
            </button>
            <button
              type="button"
              onClick={switchToRegister}
              className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded-t-md ${
                studentIdMode === 'register'
                  ? 'border-emerald-700 text-emerald-800 dark:text-emerald-300 dark:border-emerald-400'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Register ID</span>
            </button>
          </div>

          {studentIdMode === 'login' ? (
            <form onSubmit={onStudentIdLogin} noValidate className="space-y-4">
              <div>
                <label htmlFor="scit-login-student-id" className={LABEL_BASE}>
                  College Student ID or Email
                </label>
                <input
                  id="scit-login-student-id"
                  type="text"
                  maxLength={120}
                  autoComplete="username"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={studentIdInput}
                  onChange={(e) => {
                    setStudentIdInput(e.target.value);
                    if (authError) onClearAuthError();
                  }}
                  placeholder="Enter roll number (e.g. 24K11A0501)"
                  className={`${INPUT_BASE} ${
                    studentIdInput && !isLoginEmail ? 'font-mono tracking-wide' : ''
                  }`}
                />
                {hasRawIdDifference ? (
                  <p className="mt-1.5 text-[13px] text-slate-600 dark:text-slate-300">
                    Signing in as{' '}
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {cleanStudentPreview || 'Invalid ID'}
                    </span>
                  </p>
                ) : (
                  <p className="mt-1.5 text-[13px] text-slate-600 dark:text-slate-400">
                    Use your SCITR roll number or registered college email.
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="scit-login-password" className={LABEL_BASE}>
                  Password
                </label>
                <div className="relative">
                  <input
                    id="scit-login-password"
                    type={showStudentPass ? 'text' : 'password'}
                    maxLength={72}
                    autoComplete="current-password"
                    value={studentPasswordInput}
                    onChange={(e) => {
                      setStudentPasswordInput(e.target.value);
                      if (authError) onClearAuthError();
                    }}
                    placeholder="Enter your password"
                    className={`${INPUT_BASE} pr-12`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowStudentPass((v) => !v)}
                    className="absolute inset-y-0 right-0 px-3.5 flex items-center text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded-r-lg"
                    aria-label={showStudentPass ? 'Hide password' : 'Show password'}
                  >
                    {showStudentPass ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="text-[13px] leading-relaxed text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-lg px-3.5 py-3 flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-2 min-w-0">
                    <div>{authError}</div>
                    {showRegisterRecovery && (
                      <button
                        type="button"
                        onClick={switchToRegister}
                        className="inline-flex items-center font-semibold text-emerald-800 dark:text-emerald-300 underline underline-offset-2 hover:text-emerald-950 dark:hover:text-emerald-200"
                      >
                        {cleanStudentPreview
                          ? `Register ${cleanStudentPreview} now`
                          : 'Switch to Register ID'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={signingIn}
                className="w-full min-h-[48px] py-3 px-4 text-[15px] font-semibold text-white bg-gradient-to-b from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 active:scale-[0.99] disabled:opacity-60 rounded-xl shadow-sm shadow-emerald-900/20 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
              >
                {signingIn
                  ? 'Signing in...'
                  : isLoginEmail
                    ? 'Sign In with College Email'
                    : cleanStudentPreview
                      ? `Sign In (${cleanStudentPreview})`
                      : 'Sign In'}
              </button>

              <div className="pt-1 space-y-2 text-center">
                <p className="text-[13px] text-slate-600 dark:text-slate-300">
                  First time here?{' '}
                  <button
                    type="button"
                    onClick={switchToRegister}
                    className="font-semibold text-emerald-800 dark:text-emerald-400 hover:underline underline-offset-2"
                  >
                    Register your Student ID
                  </button>
                </p>
                <p className="text-[13px] text-slate-600 dark:text-slate-400">
                  You can link your Google account from Profile after signing in.
                </p>
              </div>
            </form>
          ) : (
            <form onSubmit={onStudentIdRegister} noValidate className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="scit-reg-name" className={LABEL_BASE}>
                    Full Name
                  </label>
                  <input
                    id="scit-reg-name"
                    type="text"
                    maxLength={80}
                    autoComplete="name"
                    value={studentNameInput}
                    onChange={(e) => {
                      setStudentNameInput(e.target.value);
                      if (authError) onClearAuthError();
                    }}
                    placeholder="Your full name"
                    className={INPUT_BASE}
                  />
                </div>
                <div>
                  <label htmlFor="scit-reg-student-id" className={LABEL_BASE}>
                    College Student ID
                  </label>
                  <input
                    id="scit-reg-student-id"
                    type="text"
                    maxLength={24}
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    value={studentIdInput}
                    onChange={(e) => {
                      setStudentIdInput(e.target.value);
                      if (authError) onClearAuthError();
                    }}
                    placeholder="e.g. 24K11A0501"
                    className={`${INPUT_BASE} ${
                      studentIdInput ? 'font-mono uppercase tracking-wide' : ''
                    }`}
                  />
                </div>
              </div>

              <p className="text-[13px] text-slate-600 dark:text-slate-400 -mt-1">
                {hasRawIdDifference ? (
                  <>
                    Will be saved as{' '}
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {cleanStudentPreview || 'Invalid ID'}
                    </span>
                  </>
                ) : (
                  'Enter 4–20 letters and numbers (example: 24K11A0501).'
                )}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="scit-reg-dept" className={LABEL_BASE}>
                    Department
                  </label>
                  <select
                    id="scit-reg-dept"
                    value={departmentInput}
                    onChange={(e) => setDepartmentInput(e.target.value)}
                    className={INPUT_BASE}
                  >
                    {studentDepartments.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="scit-reg-year" className={LABEL_BASE}>
                    Year of Study
                  </label>
                  <select
                    id="scit-reg-year"
                    value={yearOfStudyInput}
                    onChange={(e) => setYearOfStudyInput(e.target.value)}
                    className={INPUT_BASE}
                  >
                    {studentYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="scit-reg-email" className={LABEL_BASE}>
                  College Email <span className="font-normal text-slate-500 dark:text-slate-400">(optional)</span>
                </label>
                <input
                  id="scit-reg-email"
                  type="email"
                  maxLength={120}
                  autoComplete="email"
                  value={collegeEmailInput}
                  onChange={(e) => {
                    setCollegeEmailInput(e.target.value);
                    if (authError) onClearAuthError();
                  }}
                  placeholder="name@scitr.edu.in"
                  className={INPUT_BASE}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="scit-reg-pass" className={LABEL_BASE}>
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="scit-reg-pass"
                      type={showStudentPass ? 'text' : 'password'}
                      maxLength={72}
                      autoComplete="new-password"
                      value={studentPasswordInput}
                      onChange={(e) => {
                        setStudentPasswordInput(e.target.value);
                        if (authError) onClearAuthError();
                      }}
                      placeholder="Min 6 characters"
                      className={`${INPUT_BASE} pr-11`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowStudentPass((v) => !v)}
                      className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded-r-lg"
                      aria-label={showStudentPass ? 'Hide password' : 'Show password'}
                    >
                      {showStudentPass ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
                <div>
                  <label htmlFor="scit-reg-confirm-pass" className={LABEL_BASE}>
                    Confirm Password
                  </label>
                  <input
                    id="scit-reg-confirm-pass"
                    type={showStudentPass ? 'text' : 'password'}
                    maxLength={72}
                    autoComplete="new-password"
                    value={studentConfirmPasswordInput}
                    onChange={(e) => {
                      setStudentConfirmPasswordInput(e.target.value);
                      if (authError) onClearAuthError();
                    }}
                    placeholder="Re-enter password"
                    className={INPUT_BASE}
                  />
                </div>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="text-[13px] leading-relaxed text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-lg px-3.5 py-3 flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-2 min-w-0">
                    <div>{authError}</div>
                    {showSignInRecovery && (
                      <button
                        type="button"
                        onClick={switchToSignIn}
                        className="inline-flex items-center font-semibold text-emerald-800 dark:text-emerald-300 underline underline-offset-2 hover:text-emerald-950 dark:hover:text-emerald-200"
                      >
                        Switch to Sign In
                      </button>
                    )}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={signingIn}
                className="w-full min-h-[48px] py-3 px-4 text-[15px] font-semibold text-white bg-gradient-to-b from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 active:scale-[0.99] disabled:opacity-60 rounded-xl shadow-sm shadow-emerald-900/20 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
              >
                {signingIn
                  ? 'Creating account...'
                  : cleanStudentPreview
                    ? `Register Account (${cleanStudentPreview})`
                    : 'Register Student ID'}
              </button>

              <p className="text-[13px] text-center text-slate-600 dark:text-slate-300">
                Already registered?{' '}
                <button
                  type="button"
                  onClick={switchToSignIn}
                  className="font-semibold text-emerald-800 dark:text-emerald-400 hover:underline underline-offset-2"
                >
                  Sign in instead
                </button>
              </p>
            </form>
          )}
        </div>
      ) : loginTab === 'staff' ? (
        <form onSubmit={onStaffAuth} className="space-y-4">
          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            {!staffStatus.loaded ? (
              'Checking Staff account status...'
            ) : staffStatus.mode === 'unclaimed' ? (
              <>
                <strong className="text-slate-900 dark:text-white">First-time setup:</strong>{' '}
                Create a Staff Password (at least 6 characters) to open the Staff &amp; Housekeeping Hub.
              </>
            ) : (
              'Enter your Staff Password to view live campus alerts, update bin levels, and upload cleanup proof.'
            )}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="staff-name" className={LABEL_BASE}>
                Staff Name <span className="font-normal text-slate-500 dark:text-slate-400">(optional)</span>
              </label>
              <input
                id="staff-name"
                type="text"
                maxLength={80}
                value={staffNameInput}
                onChange={(e) => setStaffNameInput(e.target.value)}
                placeholder="e.g. Ramesh Kumar"
                className={INPUT_BASE}
              />
            </div>
            <div>
              <label htmlFor="staff-role" className={LABEL_BASE}>
                Role
              </label>
              <select
                id="staff-role"
                value={staffRoleInput}
                onChange={(e) => setStaffRoleInput(e.target.value)}
                className={INPUT_BASE}
              >
                <option value="Campus Staff">Campus Staff</option>
                <option value="Housekeeping Supervisor">Housekeeping Supervisor</option>
                <option value="Faculty Coordinator">Faculty Coordinator</option>
                <option value="Hygiene Officer">Hygiene Officer</option>
                <option value="Campus Admin">Campus Admin</option>
              </select>
            </div>
          </div>

          {staffAuth ? (
            <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-lg flex items-center justify-between gap-3 text-sm text-emerald-900 dark:text-emerald-200">
              <span>
                Verified as <strong>{staffAuth.session.staffName}</strong>.
              </span>
              <button
                type="button"
                onClick={onClearStaffAuth}
                className="text-[13px] font-semibold underline shrink-0"
              >
                Sign out
              </button>
            </div>
          ) : (
            <div>
              <label htmlFor="staff-passcode" className={LABEL_BASE}>
                {staffStatus.mode === 'unclaimed'
                  ? 'Create Staff Password'
                  : 'Staff Password'}
              </label>
              <div className="relative">
                <input
                  id="staff-passcode"
                  type={showStaffPass ? 'text' : 'password'}
                  required
                  minLength={6}
                  maxLength={64}
                  value={staffPasscodeInput}
                  onChange={(e) => setStaffPasscodeInput(e.target.value)}
                  placeholder={
                    staffStatus.mode === 'unclaimed'
                      ? 'Create password (min 6 chars)'
                      : 'Enter Staff Password'
                  }
                  className={`${INPUT_BASE} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => setShowStaffPass((v) => !v)}
                  className="absolute inset-y-0 right-0 px-3.5 flex items-center text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 rounded-r-lg"
                  aria-label={showStaffPass ? 'Hide password' : 'Show password'}
                >
                  {showStaffPass ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          )}

          {authError && (
            <div
              role="alert"
              className="text-[13px] leading-relaxed text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-lg px-3.5 py-3 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={signingIn || !staffStatus.loaded}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 py-3 px-4 text-[15px] font-semibold text-white bg-gradient-to-b from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 active:scale-[0.99] disabled:opacity-60 rounded-xl shadow-sm shadow-emerald-900/20 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
          >
            <KeyRound className="w-4 h-4" aria-hidden="true" />
            {signingIn
              ? 'Verifying...'
              : staffAuth
                ? 'Open Staff Hub'
                : staffStatus.mode === 'unclaimed'
                  ? 'Set Staff Password & Enter'
                  : 'Sign In as Staff'}
          </button>
        </form>
      ) : (
        <form onSubmit={onAuthorityAuth} className="space-y-4">
          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            {!authorityStatus.loaded ? (
              'Checking Higher Authority status...'
            ) : authorityStatus.mode === 'unclaimed' ? (
              <>
                <strong className="text-slate-900 dark:text-white">First-time setup:</strong>{' '}
                Create an oversight password (at least 6 characters) for Principal and Management watch access.
              </>
            ) : (
              'Enter the Higher Authority Password to review escalations, cleanup photos, and campus compliance.'
            )}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="authority-name" className={LABEL_BASE}>
                Name <span className="font-normal text-slate-500 dark:text-slate-400">(optional)</span>
              </label>
              <input
                id="authority-name"
                type="text"
                maxLength={80}
                value={authorityNameInput}
                onChange={(e) => setAuthorityNameInput(e.target.value)}
                placeholder="e.g. Principal Office"
                className={INPUT_BASE}
              />
            </div>
            <div>
              <label htmlFor="authority-designation" className={LABEL_BASE}>
                Designation
              </label>
              <select
                id="authority-designation"
                value={authorityDesignationInput}
                onChange={(e) => setAuthorityDesignationInput(e.target.value)}
                className={INPUT_BASE}
              >
                <option value="Principal / Management">Principal / Management</option>
                <option value="Chairman / Director">Chairman / Director</option>
                <option value="IQAC / Hygiene Auditor">IQAC / Hygiene Auditor</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="authority-passcode" className={LABEL_BASE}>
              {authorityStatus.mode === 'unclaimed'
                ? 'Create Authority Password'
                : 'Authority Password'}
            </label>
            <div className="relative">
              <input
                id="authority-passcode"
                type={showAuthorityPass ? 'text' : 'password'}
                required
                minLength={6}
                maxLength={64}
                value={authorityPasscodeInput}
                onChange={(e) => setAuthorityPasscodeInput(e.target.value)}
                placeholder={
                  authorityStatus.mode === 'unclaimed'
                    ? 'Create password (min 6 chars)'
                    : 'Enter Authority Password'
                }
                className={`${INPUT_BASE} pr-12`}
              />
              <button
                type="button"
                onClick={() => setShowAuthorityPass((v) => !v)}
                className="absolute inset-y-0 right-0 px-3.5 flex items-center text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 rounded-r-lg"
                aria-label={showAuthorityPass ? 'Hide password' : 'Show password'}
              >
                {showAuthorityPass ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {authError && (
            <div
              role="alert"
              className="text-[13px] leading-relaxed text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-lg px-3.5 py-3 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={signingIn || !authorityStatus.loaded}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 py-3 px-4 text-[15px] font-semibold text-white bg-gradient-to-b from-[#0E2F26] to-[#081F19] dark:from-emerald-600 dark:to-emerald-700 hover:opacity-95 active:scale-[0.99] disabled:opacity-60 rounded-xl shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
          >
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            {signingIn
              ? 'Verifying...'
              : authorityStatus.mode === 'unclaimed'
                ? 'Set Password & Enter'
                : 'Open Authority Watch'}
          </button>
        </form>
      )}

      {showInstallCard && (
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <PWAInstallButton variant="card" />
          <p className="text-[13px] text-center text-slate-600 dark:text-slate-400">
            Install on Android or iPhone for quicker camera reporting.
          </p>
        </div>
      )}
    </div>
  );
};
