import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  MapPin,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  CATEGORY_META,
  COLLEGE_INFO,
  computeCleanlinessScore,
  type AuthoritySession,
  type AuthorityWatchLogEntry,
  type BinStation,
  type CampusNotification,
  type ComplianceLog,
  type LeaderboardEntry,
  type WasteReport,
} from '../types.ts';
import {
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/firestoreService.ts';

export type AuthorityNavTab = 'process' | 'admin' | 'charts' | 'reports' | 'map';

interface AuthorityOversightViewProps {
  session: AuthoritySession;
  watchLogs: AuthorityWatchLogEntry[];
  reports: WasteReport[];
  bins: BinStation[];
  logs: ComplianceLog[];
  leaderboard: LeaderboardEntry[];
  authorityNotifications: CampusNotification[];
  dataConnected: boolean;
  dataNotice: string;
  onConnectGoogleReadOnly: () => void;
  onNavigate: (tab: AuthorityNavTab) => void;
}

function formatDateTime(isoOrTs?: string | { toDate?: () => Date } | null): string {
  if (!isoOrTs) return 'Just now';
  if (typeof isoOrTs === 'string') {
    const parsed = new Date(isoOrTs);
    if (Number.isNaN(parsed.getTime())) return isoOrTs;
    return parsed.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  if (isoOrTs.toDate) {
    return isoOrTs.toDate().toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return 'Just now';
}

export const AuthorityOversightView: React.FC<AuthorityOversightViewProps> = ({
  session,
  watchLogs,
  reports,
  bins,
  logs,
  leaderboard,
  authorityNotifications,
  dataConnected,
  dataNotice,
  onConnectGoogleReadOnly,
  onNavigate,
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);

  const metrics = useMemo(() => {
    const reported = reports.filter((r) => r.status === 'reported').length;
    const assigned = reports.filter((r) => r.status === 'assigned').length;
    const cleaned = reports.filter((r) => r.status === 'cleaned').length;
    const escalated = reports.filter((r) => r.status === 'escalated').length;
    const verified = reports.filter((r) => r.status === 'verified').length;
    const totalReports = reports.length;
    const verificationRate =
      totalReports > 0 ? Math.round((verified / totalReports) * 100) : 0;

    const totalCompostedKg = Math.round(
      logs.reduce((acc, l) => acc + l.compostedOnSiteKg, 0)
    );
    const avgSegregation =
      logs.length > 0
        ? (
            logs.reduce((acc, l) => acc + l.segregationRate, 0) / logs.length
          ).toFixed(1)
        : '0.0';
    const todayLogged = logs.some((l) => l.dateStr === todayStr);
    const alertBins = bins.filter(
      (b) => b.status === 'overflow' || b.status === 'nearly_full'
    ).length;

    const cleanlinessScore = computeCleanlinessScore(reports, bins);

    return {
      reported,
      assigned,
      cleaned,
      escalated,
      verified,
      totalReports,
      verificationRate,
      cleanlinessScore,
      totalCompostedKg,
      avgSegregation,
      todayLogged,
      alertBins,
    };
  }, [reports, logs, bins, todayStr]);

  const stageCounts = [
    {
      step: '01. Geotagged Intake',
      label: 'Reported',
      count: metrics.reported,
      desc: 'Submitted by students/staff with GPS & AI tag',
    },
    {
      step: '02. Housekeeping Dispatch',
      label: 'Assigned',
      count: metrics.assigned,
      desc: 'Assigned to campus sanitation crew',
    },
    {
      step: '03. Cleanup Proof',
      label: 'Cleaned',
      count: metrics.cleaned,
      desc: 'After-cleanup photo awaiting audit check',
    },
    {
      step: '04. Loop Closure',
      label: 'Verified Closed',
      count: metrics.verified,
      desc: 'Verified closed under SWM 2026 audit',
    },
  ];

  return (
    <div className="swachh-rise space-y-6">
      {/* Executive Oversight Header */}
      <section className="bg-white dark:bg-[#0B1412] border border-slate-200/80 dark:border-emerald-950/90 rounded-3xl p-5 sm:p-7 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>Read-Only Oversight</span>
              <span aria-hidden="true">·</span>
              <span>{session.authorityName}</span>
              <span aria-hidden="true">·</span>
              <span>{session.designation}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono font-semibold tabular-nums">
                Score {metrics.cleanlinessScore}%
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Live Campus Cleanliness &amp; SWM 2026 Oversight
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {COLLEGE_INFO.fullName}, {COLLEGE_INFO.locationShort} ·{' '}
              <span className="font-mono">{COLLEGE_INFO.coordinatesLabel}</span> · Session started{' '}
              <span className="font-mono tabular-nums">
                {formatDateTime(session.verifiedAt)}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[42px] sm:min-h-0 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              Admin Hub
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[42px] sm:min-h-0 text-xs font-medium text-white bg-slate-900 dark:bg-emerald-700 hover:bg-slate-800 dark:hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              Inspect Reports &amp; Proof
            </button>
          </div>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-800 leading-relaxed">
          <strong>Read-Only Watch Mode:</strong> Whenever cleaning staff fails to clean a spot or a student rejects cleanup proof, an alert appears immediately below and in your notification bell.
        </p>
      </section>

      {/* Real-Time Higher Authority Notification Inbox */}
      {authorityNotifications.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/70 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0" />
              <span className="text-sm font-semibold text-rose-950 dark:text-rose-200">
                Higher Authority Notifications — Uncleaned Spots ({authorityNotifications.filter((n) => !n.read).length} unread)
              </span>
            </div>
            {authorityNotifications.some((n) => !n.read) && (
              <button
                type="button"
                onClick={() => void markAllNotificationsRead(authorityNotifications)}
                className="text-xs font-medium text-rose-900 dark:text-rose-300 hover:underline whitespace-nowrap"
              >
                Mark all reviewed
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-72 overflow-y-auto">
            {authorityNotifications.slice(0, 8).map((n) => (
              <div
                key={n.id}
                className={`px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                  !n.read ? 'bg-rose-50/40 dark:bg-rose-950/20' : ''
                }`}
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    {!n.read && (
                      <span className="w-2 h-2 rounded-full bg-rose-600 shrink-0" />
                    )}
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {n.title}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400 shrink-0">
                      {formatDateTime(n.createdAt)}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">{n.message}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => void markNotificationRead(n.id)}
                      className="px-3 py-1.5 min-h-[36px] sm:min-h-0 text-[11px] font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md whitespace-nowrap"
                    >
                      Mark Reviewed
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!n.read) void markNotificationRead(n.id);
                      onNavigate('reports');
                    }}
                    className="px-3 py-1.5 min-h-[36px] sm:min-h-0 text-[11px] font-medium text-white bg-rose-700 hover:bg-rose-800 rounded-md whitespace-nowrap"
                  >
                    Inspect Proof
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {!dataConnected && (
        <section className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 text-xs text-amber-950 dark:text-amber-200">
            <div className="font-semibold text-sm">
              Connect Live Campus Telemetry Feed
            </div>
            <p className="leading-relaxed">
              {dataNotice ||
                'Click "Connect Feed via Google" to view live campus waste reports and daily logs in read-only mode.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onConnectGoogleReadOnly}
            className="px-4 py-2 min-h-[42px] sm:min-h-0 text-xs font-medium text-white bg-slate-900 dark:bg-amber-700 hover:bg-slate-800 dark:hover:bg-amber-600 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            Connect Feed via Google
          </button>
        </section>
      )}

      {metrics.escalated > 0 && (
        <section className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 text-xs text-rose-950 dark:text-rose-200">
            <AlertTriangle className="w-5 h-5 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold text-sm">
                Principal Escalation Alert ({metrics.escalated} Ticket{metrics.escalated > 1 ? 's' : ''})
              </div>
              <p className="leading-relaxed">
                Students checked the After-Cleanup photo and flagged these spots as still dirty for direct review.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="px-4 py-2 min-h-[42px] sm:min-h-0 text-xs font-medium text-white bg-rose-700 hover:bg-rose-800 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            Inspect Escalated Proof
          </button>
        </section>
      )}

      {/* 4-Column Oversight KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Loop Closure</div>
          <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {metrics.verified} / {metrics.totalReports} closed
          </div>
          <div className="text-xs text-emerald-700 dark:text-emerald-400 tabular-nums">
            {metrics.verificationRate}% verified
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Daily Register ({todayStr.slice(5)})</div>
          <div className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
            {metrics.todayLogged ? 'Compliant' : 'Pending'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {logs.length} days logged
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">On-Site Composted</div>
          <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {metrics.totalCompostedKg} kg
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Avg accuracy: {metrics.avgSegregation}%
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Bin Stations</div>
          <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {bins.length} active
          </div>
          <div
            className={`text-xs tabular-nums ${
              metrics.alertBins > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {metrics.alertBins} near capacity / full
          </div>
        </div>
      </section>

      {/* 4-Stage Verified-Resolution Process Pipeline */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Verified-Resolution Process Pipeline
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              End-to-end campus waste handling stages from geotagged intake to verified closure
            </p>
          </div>
          <span className="text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums">
            {leaderboard.length} active campus participants
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {stageCounts.map((stage) => {
            const pct =
              metrics.totalReports > 0
                ? Math.round((stage.count / metrics.totalReports) * 100)
                : 0;
            return (
              <div
                key={stage.step}
                className="border border-slate-200 dark:border-slate-700 rounded-lg p-4 space-y-2 bg-slate-50/50 dark:bg-slate-800/50"
              >
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {stage.step}
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {stage.count}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {pct}%
                  </span>
                </div>
                <div className="h-1.5 w-full bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-700 dark:bg-emerald-500 rounded-full transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {stage.desc}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Process Activity Feed + Higher Authority Watch Log */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent Campus Process Activity
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 whitespace-nowrap"
            >
              Full trail
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {reports.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400 space-y-2">
              <CheckCircle2 className="w-6 h-6 text-emerald-700 dark:text-emerald-400 mx-auto" />
              <p>No campus waste tickets recorded yet.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-4">Issue &amp; Zone</th>
                    <th className="py-2.5 px-4">Stream</th>
                    <th className="py-2.5 px-4">Reporter</th>
                    <th className="py-2.5 px-4">Stage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {reports.slice(0, 8).map((r) => (
                    <tr
                      key={r.id}
                      onClick={() => onNavigate('reports')}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                    >
                      <td className="py-2.5 px-4 max-w-[240px]">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {r.title}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 truncate">
                          {r.zone} · {formatDateTime(r.createdAt)}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {(CATEGORY_META[r.wasteCategory] || CATEGORY_META.dry).label}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {r.reporterName}
                      </td>
                      <td className="py-2.5 px-4 capitalize font-medium whitespace-nowrap">
                        <span
                          className={
                            r.status === 'verified'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : r.status === 'escalated'
                                ? 'text-rose-700 dark:text-rose-400 font-semibold'
                                : r.status === 'cleaned'
                                  ? 'text-sky-700 dark:text-sky-400'
                                  : 'text-amber-700 dark:text-amber-400'
                          }
                        >
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-6">
          {/* Authority Watch Access Log */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Authority Watch Access Log
                </h2>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {watchLogs.length} sessions
              </span>
            </div>

            {watchLogs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Current oversight session active.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-56 overflow-y-auto">
                {watchLogs.slice(0, 6).map((entry) => (
                  <div
                    key={entry.id}
                    className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {entry.authorityName}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 truncate">
                        {entry.designation} · Passcode verified
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {formatDateTime(entry.startedAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Bin & OWC Snapshot */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Smart Bin &amp; OWC Summary
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('map')}
                className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 whitespace-nowrap"
              >
                Map view
              </button>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {bins.slice(0, 4).map((b) => (
                <div
                  key={b.id}
                  className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="text-slate-800 dark:text-slate-200 truncate">{b.name}</span>
                  </div>
                  <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                    {b.fillLevel}%
                  </span>
                </div>
              ))}
              {bins.length === 0 && (
                <div className="p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                  No bin telemetry loaded yet.
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
