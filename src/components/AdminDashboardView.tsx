import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  Loader2,
  MapPin,
  Navigation,
  Route as RouteIcon,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  CATEGORY_META,
  COLLEGE_INFO,
  computeCleanlinessScore,
  type BinStation,
  type ComplianceLog,
  type ReportStatus,
  type UserProfile,
  type WasteCategory,
  type WasteReport,
} from '../types.ts';
import {
  advanceReportStatus,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/firestoreService.ts';
import { CameraCaptureModal } from './CameraCaptureModal.tsx';
import type { NavTab } from './OverviewView.tsx';
import type { CampusNotification } from '../types.ts';

interface AdminDashboardViewProps {
  profile: UserProfile;
  reports: WasteReport[];
  bins: BinStation[];
  logs: ComplianceLog[];
  staffNotifications?: CampusNotification[];
  onNavigate: (tab: NavTab) => void;
  readOnly?: boolean;
}

type PendingQueueFilter = 'open' | 'reported' | 'assigned' | 'escalated' | 'cleaned';

const SEGREGATION_TARGET_PCT = 90;

const STREAM_SIMPLE_GUIDE: Record<WasteCategory, string> = {
  wet: 'Green Bin (Food & Organic)',
  dry: 'Blue Bin (Paper & Plastics)',
  sanitary: 'Red Bin (Masks & Tissues)',
  hazardous: 'Black/Yellow (Batteries & E-Waste)',
};

function formatDateTime(ts?: { toDate?: () => Date } | string | null): string {
  if (!ts) return 'Just now';
  if (typeof ts === 'string') {
    const parsed = new Date(ts);
    if (Number.isNaN(parsed.getTime())) return ts;
    return parsed.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  if (!ts.toDate) return 'Just now';
  return ts.toDate().toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getStatusText(status: ReportStatus): { label: string; className: string } {
  switch (status) {
    case 'reported':
      return { label: 'New · Unassigned', className: 'text-amber-700 dark:text-amber-400' };
    case 'assigned':
      return { label: 'Crew Assigned', className: 'text-sky-700 dark:text-sky-400' };
    case 'cleaned':
      return { label: 'Awaiting Student Check', className: 'text-emerald-700 dark:text-emerald-400' };
    case 'escalated':
      return { label: 'Escalated to Principal', className: 'text-rose-700 dark:text-rose-400 font-semibold' };
    case 'verified':
      return { label: 'Verified Closed', className: 'text-emerald-800 dark:text-emerald-300' };
  }
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  profile,
  reports,
  bins,
  logs,
  staffNotifications = [],
  onNavigate,
  readOnly = false,
}) => {
  const isAdmin = !readOnly && profile.role === 'admin';
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayLog = logs.find((l) => l.dateStr === todayStr);

  const [streamScope, setStreamScope] = useState<'latest' | 'weekly'>('latest');
  const [queueFilter, setQueueFilter] = useState<PendingQueueFilter>('open');
  const [searchQuery, setSearchQuery] = useState('');
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cameraTarget, setCameraTarget] = useState<WasteReport | null>(null);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  const complianceMetrics = useMemo(() => {
    const latest = logs[0] || null;
    const recentLogs = logs.slice(0, 7);
    const chronological = [...recentLogs].reverse();

    const avgSegregation =
      logs.length > 0
        ? logs.reduce((acc, l) => acc + l.segregationRate, 0) / logs.length
        : 0;
    const latestSegregation = latest ? latest.segregationRate : 0;

    const scopeLogs = streamScope === 'latest' ? (latest ? [latest] : []) : recentLogs;
    const wetTotal = scopeLogs.reduce((acc, l) => acc + l.wetKg, 0);
    const dryTotal = scopeLogs.reduce((acc, l) => acc + l.dryKg, 0);
    const sanitaryTotal = scopeLogs.reduce((acc, l) => acc + l.sanitaryKg, 0);
    const hazardousTotal = scopeLogs.reduce((acc, l) => acc + l.hazardousKg, 0);
    const grandTotalKg = wetTotal + dryTotal + sanitaryTotal + hazardousTotal;

    const totalCompostedKg = Math.round(
      logs.reduce((acc, l) => acc + l.compostedOnSiteKg, 0)
    );
    const totalYieldKg = Math.round(
      logs.reduce((acc, l) => acc + l.compostYieldKg, 0)
    );

    const openReports = reports.filter(
      (r) => r.status === 'reported' || r.status === 'assigned' || r.status === 'escalated'
    );
    const openByStream: Record<WasteCategory, number> = {
      wet: 0,
      dry: 0,
      sanitary: 0,
      hazardous: 0,
    };
    for (const r of openReports) {
      if (openByStream[r.wasteCategory] !== undefined) {
        openByStream[r.wasteCategory] += 1;
      }
    }

    const normalBins = bins.filter((b) => b.status === 'normal').length;
    const nearlyFullBins = bins.filter((b) => b.status === 'nearly_full').length;
    const overflowBins = bins.filter((b) => b.status === 'overflow').length;
    const avgBinFill =
      bins.length > 0
        ? Math.round(bins.reduce((acc, b) => acc + b.fillLevel, 0) / bins.length)
        : 0;

    return {
      latest,
      chronological,
      avgSegregation,
      latestSegregation,
      wetTotal,
      dryTotal,
      sanitaryTotal,
      hazardousTotal,
      grandTotalKg,
      totalCompostedKg,
      totalYieldKg,
      openByStream,
      normalBins,
      nearlyFullBins,
      overflowBins,
      avgBinFill,
    };
  }, [logs, reports, bins, streamScope]);

  const queueCounts = useMemo(() => {
    const reported = reports.filter((r) => r.status === 'reported').length;
    const assigned = reports.filter((r) => r.status === 'assigned').length;
    const escalated = reports.filter((r) => r.status === 'escalated').length;
    const cleaned = reports.filter((r) => r.status === 'cleaned').length;
    return {
      open: reported + assigned + escalated,
      reported,
      assigned,
      escalated,
      cleaned,
    };
  }, [reports]);

  const filteredQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = reports.filter((r) => {
      if (queueFilter === 'open') {
        return r.status === 'reported' || r.status === 'assigned' || r.status === 'escalated';
      }
      return r.status === queueFilter;
    });

    const searched = q
      ? base.filter(
          (r) =>
            r.title.toLowerCase().includes(q) ||
            r.zone.toLowerCase().includes(q) ||
            (r.blockFloor || '').toLowerCase().includes(q) ||
            r.reporterName.toLowerCase().includes(q) ||
            r.wasteCategory.toLowerCase().includes(q)
        )
      : base;

    return [...searched].sort((a, b) => {
      const priorityScore = (r: WasteReport) =>
        (r.status === 'escalated' ? 100 : 0) +
        (r.isEmergency ? 50 : 0) +
        (r.severity === 'critical' ? 20 : r.severity === 'high' ? 10 : 0);
      return priorityScore(b) - priorityScore(a);
    });
  }, [reports, queueFilter, searchQuery]);

  async function handleAssign(report: WasteReport) {
    if (!isAdmin) return;
    setBusyId(report.id);
    setActionError('');
    setActionSuccess('');
    try {
      await advanceReportStatus({
        report,
        nextStatus: 'assigned',
        resolutionNote:
          noteById[report.id]?.trim() ||
          'Assigned to SCIT housekeeping crew via Admin Operations Hub.',
        resolutionPhotoDataUrl: report.resolutionPhotoDataUrl || '',
        adminUid: profile.uid,
      });
      setActionSuccess(`Crew assigned to "${report.title}" (${report.zone}).`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to assign report.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleAfterPhotoCaptured(dataUrl: string) {
    if (!cameraTarget || !isAdmin) return;
    const target = cameraTarget;
    setCameraTarget(null);
    setBusyId(target.id);
    setActionError('');
    setActionSuccess('');
    try {
      const note =
        noteById[target.id]?.trim() ||
        'Area cleaned and verified via Admin Dashboard live camera proof.';
      await advanceReportStatus({
        report: target,
        nextStatus: 'cleaned',
        resolutionNote: note,
        resolutionPhotoDataUrl: dataUrl,
        adminUid: profile.uid,
      });
      setActionSuccess(
        `Cleanup photo uploaded for "${target.title}". Reporter notified for final confirmation.`
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to mark report as resolved.'
      );
    } finally {
      setBusyId(null);
    }
  }

  function handleExportCsv() {
    const headers = [
      'Date',
      'Wet_kg',
      'Dry_kg',
      'Sanitary_kg',
      'Hazardous_kg',
      'Composted_OnSite_kg',
      'Compost_Yield_kg',
      'OWC_Status',
      'Segregation_Pct',
      'Audit_Verified',
      'Logged_By',
      'Notes',
    ];
    const rows = logs.map((l) => [
      l.dateStr,
      l.wetKg,
      l.dryKg,
      l.sanitaryKg,
      l.hazardousKg,
      l.compostedOnSiteKg,
      l.compostYieldKg,
      l.owcStatus,
      l.segregationRate,
      l.verifiedForAudit ? 'YES' : 'NO',
      `"${l.loggedByName.replace(/"/g, '""')}"`,
      `"${l.notes.replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `swachh-scit-admin-logs-${todayStr}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const streamRows: {
    key: WasteCategory;
    kg: number;
  }[] = [
    { key: 'wet', kg: complianceMetrics.wetTotal },
    { key: 'dry', kg: complianceMetrics.dryTotal },
    { key: 'sanitary', kg: complianceMetrics.sanitaryTotal },
    { key: 'hazardous', kg: complianceMetrics.hazardousTotal },
  ];

  const alertBinsCount = complianceMetrics.nearlyFullBins + complianceMetrics.overflowBins;
  const cleanlinessScore = useMemo(
    () => computeCleanlinessScore(reports, bins),
    [reports, bins]
  );

  return (
    <div className="swachh-rise space-y-6">
      {/* Top Admin Header */}
      <header className="bg-white dark:bg-[#0B1412] border border-slate-200/80 dark:border-emerald-950/90 rounded-3xl p-5 sm:p-7 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400 flex flex-wrap items-center gap-2">
            <span>Staff Operations</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono font-semibold tabular-nums">
              Cleanliness Score {cleanlinessScore}%
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Admin Operations &amp; Compliance Hub
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
            Monitor real-time 4-bin waste segregation, clear pending geotagged reports, and review daily digital logs for {COLLEGE_INFO.shortName} Khammam.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('charts')}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[42px] sm:min-h-0 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Charts &amp; Trends
          </button>
          <button
            type="button"
            onClick={() => onNavigate('map')}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[42px] sm:min-h-0 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RouteIcon className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            Map &amp; Cleanup Route
          </button>
          <button
            type="button"
            onClick={() => onNavigate('account')}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[42px] sm:min-h-0 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            Record Daily Log
          </button>
        </div>
      </header>

      {/* Live Student Report Notifications for Staff */}
      {isAdmin && staffNotifications.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-amber-50/70 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Staff Report Notifications (
                {staffNotifications.filter((n) => !n.read).length} unread)
              </span>
            </div>
            {staffNotifications.some((n) => !n.read) && (
              <button
                type="button"
                onClick={() => void markAllNotificationsRead(staffNotifications)}
                className="text-xs font-medium text-emerald-800 dark:text-emerald-400 hover:underline whitespace-nowrap min-h-[36px] flex items-center"
              >
                Mark all read
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-64 overflow-y-auto">
            {staffNotifications.slice(0, 6).map((n) => (
              <div
                key={n.id}
                className={`px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                  !n.read ? 'bg-amber-50/30 dark:bg-amber-950/20' : ''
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
                      Mark Read
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!n.read) void markNotificationRead(n.id);
                      onNavigate('reports');
                    }}
                    className="px-3 py-1.5 min-h-[36px] sm:min-h-0 text-[11px] font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap"
                  >
                    Open Report
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Role Clarity Banner for Non-Admin Viewers */}
      {!isAdmin && (
        <div className="bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300">
          <span>
            <strong>Transparency View (Read-Only):</strong> Students and Higher Authorities can view live campus compliance and open reports here. Staff / Admin accounts can assign crew, upload After-cleanup photos, and save daily logs.
          </span>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="text-emerald-800 dark:text-emerald-400 font-semibold hover:underline whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            Open Reports &amp; Proof
          </button>
        </div>
      )}

      {actionError && (
        <div className="flex items-center justify-between gap-3 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg px-4 py-2.5">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError('')}
            className="font-semibold text-rose-800 dark:text-rose-200 hover:text-rose-950 shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {actionSuccess && (
        <div className="flex items-center justify-between gap-3 text-xs text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-lg px-4 py-2.5">
          <span>{actionSuccess}</span>
          <button
            type="button"
            onClick={() => setActionSuccess('')}
            className="font-semibold text-emerald-950 dark:text-emerald-100 hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 4-Card KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Segregation Compliance
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              {complianceMetrics.latestSegregation}%
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              / {SEGREGATION_TARGET_PCT}%
            </span>
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            {logs.length > 0
              ? `${complianceMetrics.avgSegregation.toFixed(1)}% avg across ${logs.length} days`
              : 'No daily logs recorded yet'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Pending Reports
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {queueCounts.open} open
          </div>
          <div
            className={`text-xs tabular-nums ${
              queueCounts.escalated > 0 ? 'text-rose-700 dark:text-rose-400 font-semibold' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {queueCounts.escalated > 0
              ? `${queueCounts.escalated} escalated · ${queueCounts.cleaned} check`
              : `${queueCounts.reported} new · ${queueCounts.assigned} assigned`}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Today&apos;s Log ({todayStr.slice(5)})
          </div>
          <div className="text-lg sm:text-2xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            {todayLog ? (
              <>
                <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>{todayLog.verifiedForAudit ? 'Signed Off' : 'Draft'}</span>
              </>
            ) : (
              <>
                <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>Pending</span>
              </>
            )}
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            {todayLog
              ? `${Math.round(todayLog.wetKg + todayLog.dryKg + todayLog.sanitaryKg + todayLog.hazardousKg)} kg logged`
              : 'Submit in Daily Ledger'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            On-Site OWC &amp; Bins
          </div>
          <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {complianceMetrics.totalCompostedKg} kg
          </div>
          <div
            className={`text-xs tabular-nums ${
              alertBinsCount > 0 ? 'text-amber-700 dark:text-amber-400 font-medium' : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {alertBinsCount > 0
              ? `${alertBinsCount} bin(s) need pickup`
              : `All ${bins.length} bins OK (${complianceMetrics.avgBinFill}%)`}
          </div>
        </div>
      </section>

      {/* Section 1: Real-Time Segregation Compliance Widgets */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Widget: 4-Stream Segregation Breakdown */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Real-Time 4-Bin Segregation Breakdown
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Weight share per waste stream alongside currently open campus tickets
              </p>
            </div>

            <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg self-start sm:self-center shrink-0">
              <button
                type="button"
                onClick={() => setStreamScope('latest')}
                className={`px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  streamScope === 'latest'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Latest Day
              </button>
              <button
                type="button"
                onClick={() => setStreamScope('weekly')}
                className={`px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  streamScope === 'weekly'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Last 7 Days
              </button>
            </div>
          </div>

          {logs.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <FileCheck2 className="w-7 h-7 text-slate-400 mx-auto" />
              <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                No segregation weight data logged yet
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Once daily Wet, Dry, Sanitary, and Hazardous weights are saved in the ledger, real-time stream percentages appear here.
              </p>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => onNavigate('account')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  Log First Entry
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {streamRows.map((row) => {
                const meta = CATEGORY_META[row.key];
                const sharePct =
                  complianceMetrics.grandTotalKg > 0
                    ? Math.round((row.kg / complianceMetrics.grandTotalKg) * 100)
                    : 0;
                const openTickets = complianceMetrics.openByStream[row.key];

                return (
                  <div key={row.key} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: meta.dotColor }}
                        />
                        <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {STREAM_SIMPLE_GUIDE[row.key]}
                        </span>
                        <span className="hidden sm:inline text-slate-500 dark:text-slate-400">
                          · {openTickets} open ticket{openTickets === 1 ? '' : 's'}
                        </span>
                      </div>
                      <div className="font-mono tabular-nums text-slate-800 dark:text-slate-200 shrink-0">
                        <strong>{row.kg.toFixed(1)} kg</strong>{' '}
                        <span className="text-slate-500 dark:text-slate-400">({sharePct}%)</span>
                      </div>
                    </div>
                    <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.max(sharePct, row.kg > 0 ? 3 : 0)}%`,
                          backgroundColor: meta.dotColor,
                        }}
                      />
                    </div>
                  </div>
                );
              })}

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                <span>
                  {streamScope === 'latest' && complianceMetrics.latest
                    ? `Batch date: ${complianceMetrics.latest.dateStr}`
                    : `Showing ${Math.min(logs.length, 7)} most recent logged days`}
                </span>
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  Total processed: {complianceMetrics.grandTotalKg.toFixed(1)} kg
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Right Widget: Segregation Accuracy Trend + OWC & Bin Health */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Daily Segregation Trend
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Campus accuracy vs {SEGREGATION_TARGET_PCT}% SWM 2026 goal
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                Target {SEGREGATION_TARGET_PCT}%
              </span>
            </div>

            {complianceMetrics.chronological.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Daily segregation bars will plot here once logs are recorded.
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="grid grid-cols-7 gap-2 items-end h-32 pt-4">
                  {complianceMetrics.chronological.map((item) => {
                    const rate = Math.max(0, Math.min(100, item.segregationRate));
                    const barColor =
                      rate >= 85
                        ? 'bg-emerald-600'
                        : rate >= 70
                          ? 'bg-amber-500'
                          : 'bg-rose-600';
                    return (
                      <div
                        key={item.id}
                        className="flex flex-col items-center justify-end h-full gap-1.5"
                      >
                        <span className="text-[10px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {rate}%
                        </span>
                        <div className="w-full max-w-[28px] flex-1 bg-slate-100 dark:bg-slate-800 rounded-t-md flex items-end overflow-hidden">
                          <div
                            className={`w-full rounded-t-md transition-all ${barColor}`}
                            style={{ height: `${rate}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {item.dateStr.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                On-Site OWC &amp; Smart Bin Health
              </span>
              <button
                type="button"
                onClick={() => onNavigate('map')}
                className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 whitespace-nowrap"
              >
                Bin Map
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">500 kg/day OWC Unit</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 capitalize mt-0.5">
                  {complianceMetrics.latest?.owcStatus || 'Operational'}
                </div>
                <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono tabular-nums mt-0.5">
                  {complianceMetrics.totalYieldKg} kg compost yield
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Smart Bin Stations</div>
                <div className="font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {complianceMetrics.normalBins} normal · {complianceMetrics.nearlyFullBins} full
                </div>
                <div
                  className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                    complianceMetrics.overflowBins > 0 ? 'text-rose-700 dark:text-rose-400 font-semibold' : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {complianceMetrics.overflowBins} overflowing
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Pending Geotagged Reports Queue */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Pending Geotagged Reports Queue
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Live GPS-verified campus waste issues awaiting staff assignment, cleanup photo proof, or student closure
              </p>
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search block, title, or reporter..."
                className="w-full pl-8 pr-3 py-2 sm:py-1.5 text-base sm:text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg overflow-x-auto no-scrollbar max-w-full">
            {(
              [
                { id: 'open', label: `All Open (${queueCounts.open})` },
                { id: 'reported', label: `New (${queueCounts.reported})` },
                { id: 'assigned', label: `Assigned (${queueCounts.assigned})` },
                { id: 'escalated', label: `Escalated (${queueCounts.escalated})` },
                { id: 'cleaned', label: `Student Check (${queueCounts.cleaned})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setQueueFilter(tab.id)}
                className={`px-3 py-2 sm:py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  queueFilter === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredQueue.length === 0 ? (
          <div className="p-8 sm:p-10 text-center space-y-2.5">
            <CheckCircle2 className="w-7 h-7 text-emerald-700 dark:text-emerald-400 mx-auto" />
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              No pending geotagged reports in this queue
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              All matching campus waste tickets are clear right now. View archived Before &amp; After proofs anytime in Reports &amp; Proof.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] sm:min-h-0 text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 rounded-lg transition-colors whitespace-nowrap"
            >
              View All Reports &amp; Proof
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filteredQueue.map((report) => {
              const catMeta = CATEGORY_META[report.wasteCategory] || CATEGORY_META.dry;
              const statusInfo = getStatusText(report.status);
              const isBusy = busyId === report.id;

              return (
                <div
                  key={report.id}
                  className={`p-4 sm:p-5 space-y-3 ${
                    report.status === 'escalated'
                      ? 'bg-rose-50/40 dark:bg-rose-950/20'
                      : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      {report.photoDataUrl ? (
                        <img
                          src={report.photoDataUrl}
                          alt={`Geotagged waste at ${report.zone}`}
                          className="w-20 h-16 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-20 h-16 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                          <Trash2 className="w-5 h-5" />
                        </div>
                      )}

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {catMeta.binColor} · {catMeta.label}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{report.zone}</span>
                          {report.blockFloor && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{report.blockFloor}</span>
                            </>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {report.title}
                          </h3>
                          {report.isEmergency && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 dark:text-rose-400">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              Emergency
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${report.lat},${report.lng}`)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-mono tabular-nums text-emerald-800 dark:text-emerald-300 hover:underline"
                            title="Open reporter's exact GPS location in Google Maps"
                          >
                            <MapPin className="w-3 h-3 text-emerald-700 dark:text-emerald-400 shrink-0" />
                            <span>
                              Reporter: {report.lat.toFixed(5)}, {report.lng.toFixed(5)}
                            </span>
                            <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                          </a>
                          <a
                            href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${report.lat},${report.lng}`)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                            title="Get walking directions to the reporter's exact spot"
                          >
                            <Navigation className="w-3 h-3 shrink-0" />
                            Directions
                          </a>
                          <span aria-hidden="true">·</span>
                          <span>
                            {report.captureMeta
                              ? report.captureMeta.geofenceStatus === 'inside_campus'
                                ? `Inside Geofence (${report.captureMeta.distanceMeters}m)`
                                : 'Campus Pin Verified'
                              : 'GPS Logged'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {formatDateTime(
                              report.captureMeta?.capturedAtIso || report.createdAt
                            )}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>By {report.reporterName}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-row md:flex-col md:items-end justify-between gap-2 shrink-0">
                      <span className={`text-xs font-medium ${statusInfo.className}`}>
                        {statusInfo.label}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                        Severity: {report.severity}
                      </span>
                    </div>
                  </div>

                  {isAdmin && report.status !== 'cleaned' && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1 md:pl-[94px]">
                      <input
                        type="text"
                        value={noteById[report.id] || ''}
                        onChange={(e) =>
                          setNoteById((prev) => ({
                            ...prev,
                            [report.id]: e.target.value,
                          }))
                        }
                        placeholder="Optional housekeeping resolution note..."
                        className="flex-1 px-3 py-2 sm:py-1.5 text-base sm:text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {(report.status === 'reported' || report.status === 'escalated') && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAssign(report)}
                            className="px-3.5 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                          >
                            {isBusy ? 'Updating...' : 'Assign Crew'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setCameraTarget(report)}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Camera className="w-3.5 h-3.5" />
                          )}
                          After Photo &amp; Resolve
                        </button>
                      </div>
                    </div>
                  )}

                  {(!isAdmin || report.status === 'cleaned') && (
                    <div className="flex items-center justify-between gap-3 pt-1 md:pl-[94px] text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        {report.status === 'cleaned'
                          ? 'After-cleanup photo uploaded. Waiting for student side-by-side check.'
                          : 'View full Before & After evidence timeline'}
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate('reports')}
                        className="font-medium text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
                      >
                        Inspect Ticket
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 3: Summary View of Daily Digital Logs */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Daily Digital Logs Summary
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Recent SWM 2026 Bulk Waste Generator daily registers &amp; on-site composting sign-offs
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={logs.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => onNavigate('account')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 sm:py-1.5 min-h-[40px] sm:min-h-0 text-xs font-medium text-white bg-slate-900 dark:bg-emerald-700 hover:bg-slate-800 dark:hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {isAdmin ? 'Open Full Ledger & Entry Form' : 'Open Full Ledger'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Today's Digital Log Quick Summary Strip */}
        <div className="px-4 sm:px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
          {todayLog ? (
            <>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700 dark:text-slate-300">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Today ({todayLog.dateStr}):
                </span>
                <span className="font-mono tabular-nums">Wet {todayLog.wetKg} kg</span>
                <span className="font-mono tabular-nums">Dry {todayLog.dryKg} kg</span>
                <span className="font-mono tabular-nums">Sanitary {todayLog.sanitaryKg} kg</span>
                <span className="font-mono tabular-nums">Hazardous {todayLog.hazardousKg} kg</span>
                <span className="font-mono tabular-nums text-emerald-800 dark:text-emerald-400 font-semibold">
                  OWC {todayLog.compostedOnSiteKg} kg ({todayLog.compostYieldKg} kg yield)
                </span>
              </div>
              <span
                className={`font-medium shrink-0 ${
                  todayLog.verifiedForAudit ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {todayLog.verifiedForAudit ? 'Signed Off for Audit' : 'Saved as Draft'}
              </span>
            </>
          ) : (
            <>
              <span className="text-amber-900 dark:text-amber-300">
                <strong>Pending Today ({todayStr}):</strong> Daily waste weights and on-site OWC throughput have not been logged yet.
              </span>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => onNavigate('account')}
                  className="text-emerald-800 dark:text-emerald-400 font-semibold hover:underline whitespace-nowrap shrink-0 self-start lg:self-center"
                >
                  Submit Today&apos;s Log Now
                </button>
              )}
            </>
          )}
        </div>

        {logs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No daily digital logs archived yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4 text-right">Wet (kg)</th>
                  <th className="py-2.5 px-4 text-right">Dry (kg)</th>
                  <th className="py-2.5 px-4 text-right">Sanitary (kg)</th>
                  <th className="py-2.5 px-4 text-right">Hazardous (kg)</th>
                  <th className="py-2.5 px-4 text-right">On-Site OWC</th>
                  <th className="py-2.5 px-4 text-right">Segregation</th>
                  <th className="py-2.5 px-4">Logged By</th>
                  <th className="py-2.5 px-4">Audit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs sm:text-sm">
                {logs.slice(0, 7).map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {log.dateStr}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {log.wetKg}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {log.dryKg}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {log.sanitaryKg}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {log.hazardousKg}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-emerald-800 dark:text-emerald-400">
                      {log.compostedOnSiteKg} kg
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {log.segregationRate}%
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400 truncate max-w-[160px]">
                      {log.loggedByName}
                    </td>
                    <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                      {log.verifiedForAudit ? (
                        <span className="text-emerald-700 dark:text-emerald-400 font-medium">Signed Off</span>
                      ) : (
                        <span className="text-amber-700 dark:text-amber-400">Draft</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <CameraCaptureModal
        isOpen={Boolean(cameraTarget)}
        liveOnly
        title="Capture Live After-Cleanup Photo"
        subtitle={
          cameraTarget
            ? `Admin resolution proof for ${cameraTarget.zone}: ${cameraTarget.title}`
            : ''
        }
        onClose={() => setCameraTarget(null)}
        onCapture={(dataUrl) => {
          void handleAfterPhotoCaptured(dataUrl);
        }}
      />
    </div>
  );
};
