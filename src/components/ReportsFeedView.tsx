import React, { useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  ShieldAlert,
  ShieldCheck,
  Star,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import {
  CATEGORY_META,
  type LanguageCode,
  type ReportStatus,
  type UserProfile,
  type WasteReport,
} from '../types.ts';
import {
  advanceReportStatus,
  escalateUncleanedReportToAuthority,
  getReportElapsedMinutes,
  isReportOverdue,
  submitStudentVerification,
} from '../services/firestoreService.ts';
import { CameraCaptureModal } from './CameraCaptureModal.tsx';
import { formatDistance } from '../utils/geoUtils.ts';
import { formatCoordsLabel } from '../utils/geotagWatermark.ts';

interface ReportsFeedViewProps {
  reports: WasteReport[];
  profile: UserProfile;
  onOpenReportModal: () => void;
  readOnly?: boolean;
  initialFocusReportId?: string | null;
  lang?: LanguageCode;
}

const STATUS_STEPS: { key: ReportStatus; label: string }[] = [
  { key: 'reported', label: 'Submitted' },
  { key: 'assigned', label: 'Assigned' },
  { key: 'cleaned', label: 'Cleaning Proof' },
  { key: 'verified', label: 'Resolved' },
];

function formatTime(ts?: { toDate?: () => Date } | string | null): string {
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

function getStatusLabel(status: ReportStatus): string {
  switch (status) {
    case 'reported':
      return 'Pending';
    case 'assigned':
      return 'In Progress';
    case 'cleaned':
      return 'Resolved · Awaiting Student Check';
    case 'escalated':
      return 'Escalated to Principal';
    case 'verified':
      return 'Verified Closed';
  }
}

export const ReportsFeedView: React.FC<ReportsFeedViewProps> = ({
  reports,
  profile,
  onOpenReportModal,
  readOnly = false,
  initialFocusReportId = null,
}) => {
  const [filter, setFilter] = useState<'all' | ReportStatus>('all');
  const [activeReportId, setActiveReportId] = useState<string | null>(
    initialFocusReportId
  );
  const [resolutionNote, setResolutionNote] = useState('');
  const [resolutionPhoto, setResolutionPhoto] = useState('');
  const [studentVerifyNote, setStudentVerifyNote] = useState<Record<string, string>>({});
  const [studentRating, setStudentRating] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [escalatingId, setEscalatingId] = useState<string | null>(null);
  const [uncleanedReasonById, setUncleanedReasonById] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [lightboxPhoto, setLightboxPhoto] = useState<{ src: string; caption: string } | null>(null);

  const awaitingStudentReports = !readOnly
    ? reports.filter(
        (r) => r.status === 'cleaned' && r.reporterUid === profile.uid
      )
    : [];

  const escalatedCount = reports.filter((r) => r.status === 'escalated').length;

  const filteredReports =
    filter === 'all' ? reports : reports.filter((r) => r.status === filter);

  async function handleTransition(report: WasteReport, nextStatus: ReportStatus) {
    if (
      nextStatus === 'cleaned' &&
      !resolutionPhoto &&
      !report.resolutionPhotoDataUrl
    ) {
      setActionError(
        'Please capture a live After-Cleanup photo before marking this cleaned.'
      );
      return;
    }

    setSaving(true);
    setActionError('');
    try {
      await advanceReportStatus({
        report,
        nextStatus,
        resolutionNote:
          resolutionNote ||
          report.resolutionNote ||
          `Marked ${getStatusLabel(nextStatus)} by housekeeping supervisor.`,
        resolutionPhotoDataUrl: resolutionPhoto || report.resolutionPhotoDataUrl,
        adminUid: profile.uid,
      });
      setActiveReportId(null);
      setResolutionNote('');
      setResolutionPhoto('');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to update report status.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleStudentVerify(report: WasteReport, approved: boolean) {
    setVerifyingId(report.id);
    setActionError('');
    setActionSuccess('');
    try {
      const chosenStars = studentRating[report.id] || 5;
      const rawNote = (studentVerifyNote[report.id] || '').trim();
      const formattedNote = approved
        ? `Rating ${chosenStars}/5 ★${rawNote ? ` · ${rawNote}` : ''}`.slice(0, 1000)
        : rawNote;
      await submitStudentVerification({
        report,
        profile,
        approved,
        note: formattedNote,
      });
      if (approved) {
        setActionSuccess(
          `Cleanup verified (${chosenStars}/5 ★) — +25 Green Points credited!`
        );
      } else {
        setActionSuccess(
          `Reported as still dirty. Higher Authority has been notified about ${report.zone}.`
        );
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to submit verification.'
      );
    } finally {
      setVerifyingId(null);
    }
  }

  async function handleEscalateUncleaned(report: WasteReport) {
    setEscalatingId(report.id);
    setActionError('');
    setActionSuccess('');
    try {
      await escalateUncleanedReportToAuthority({
        report,
        profile,
        reason:
          uncleanedReasonById[report.id] ||
          `Cleaning staff has not cleaned ${report.zone}. Escalated to Higher Authority.`,
      });
      setActionSuccess(
        `Notification sent to Higher Authority for uncleaned spot at ${report.zone}.`
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to notify Higher Authority.'
      );
    } finally {
      setEscalatingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Campus Waste Reports &amp; Cleanup Proof
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            1. Student reports with photo → 2. Staff cleans &amp; takes After photo → 3. Student confirms cleanup (or escalates to Principal).
          </p>
        </div>

        {/* Interactive Segmented Filter Bar */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg self-start overflow-x-auto no-scrollbar max-w-full">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'reported', label: 'Pending' },
              { id: 'assigned', label: 'Assigned' },
              { id: 'cleaned', label: 'Verify Check' },
              { id: 'escalated', label: `Escalated (${escalatedCount})` },
              { id: 'verified', label: 'Closed' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Push-Style Action Prompt for Students Whose Reports Were Marked Cleaned */}
      {awaitingStudentReports.length > 0 && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Clock className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-amber-950 dark:text-amber-200">
              <span className="font-semibold">
                Staff claims {awaitingStudentReports.length} of your report(s) are fixed.
              </span>{' '}
              Compare the Before &amp; After photos below and confirm &ldquo;Yes, it&rsquo;s clean&rdquo; (+25 pts) or escalate to the Principal.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFilter('cleaned')}
            className="min-h-[40px] px-3.5 py-1.5 text-xs font-medium text-amber-950 dark:text-amber-200 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/40 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            Review Pending Checks
          </button>
        </div>
      )}

      {actionSuccess && (
        <div className="text-xs text-emerald-900 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-lg px-4 py-2.5">
          {actionSuccess}
        </div>
      )}

      {actionError && (
        <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg px-4 py-2.5">
          {actionError}
        </div>
      )}

      {filteredReports.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 sm:p-10 text-center space-y-3">
          <CheckCircle2 className="w-8 h-8 text-emerald-700 dark:text-emerald-400 mx-auto" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            No waste reports in this view
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Spotted an overflowing bin or unsegregated waste on campus? Capture a live geotagged photo report within the compulsory 300m SCIT college campus boundary.
          </p>
          {!readOnly && (
            <button
              type="button"
              onClick={onOpenReportModal}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Log Live Report
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredReports.map((report) => {
            const catMeta = CATEGORY_META[report.wasteCategory] || CATEGORY_META.dry;
            const stepIndex =
              report.status === 'escalated'
                ? 2
                : STATUS_STEPS.findIndex((s) => s.key === report.status);
            const isEditing = activeReportId === report.id;
            const isOwnerAwaitingCheck =
              !readOnly &&
              report.status === 'cleaned' &&
              report.reporterUid === profile.uid;

            return (
              <article
                key={report.id}
                className={`bg-white dark:bg-slate-900 border rounded-xl p-4 sm:p-5 space-y-4 ${
                  report.status === 'escalated'
                    ? 'border-rose-300 dark:border-rose-800'
                    : isOwnerAwaitingCheck
                      ? 'border-amber-300 dark:border-amber-700'
                      : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {catMeta.label}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{report.zone}</span>
                      {report.blockFloor && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{report.blockFloor}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <a
                        href={`https://www.google.com/maps?q=${encodeURIComponent(`${report.lat},${report.lng}`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono tabular-nums text-emerald-700 dark:text-emerald-400 hover:underline"
                        title="Open exact geotagged coordinates in Google Maps"
                      >
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span>
                          {report.lat.toFixed(5)}, {report.lng.toFixed(5)}
                        </span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      </a>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {formatTime(report.createdAt)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-emerald-800 dark:text-emerald-400">
                        #{report.id.slice(-5).toUpperCase()}
                      </span>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        {report.title}
                      </h3>
                      {report.isEmergency && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 dark:text-rose-400">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Emergency Priority
                        </span>
                      )}
                    </div>

                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {report.description}
                    </p>

                    {report.aiAnalysis && (
                      <p className="text-xs text-emerald-800 dark:text-emerald-300 pt-0.5">
                        AI Analysis: {report.aiAnalysis}
                      </p>
                    )}

                    <div className="text-xs text-slate-500 dark:text-slate-400 pt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>Reported by {report.reporterName}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Urgency:{' '}
                        <span className="font-medium text-slate-700 dark:text-slate-200 capitalize">
                          {report.severity}
                        </span>
                      </span>
                      {report.captureMeta && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-800 dark:text-emerald-400 font-medium">
                            {report.captureMeta.captureSource === 'live_camera'
                              ? 'Live Camera Verified'
                              : 'Device Camera'}
                            {' · '}
                            {report.captureMeta.geofenceStatus === 'inside_campus'
                              ? `On Campus (${formatDistance(report.captureMeta.distanceMeters)})`
                              : 'Selected Building Pin'}
                            {' · '}
                            Stamped {formatTime(report.captureMeta.capturedAtIso)}
                          </span>
                        </>
                      )}
                    </div>

                    {/* Reporter Current Location Strip */}
                    <div className="mt-2 rounded-lg border border-emerald-200/80 dark:border-emerald-900/70 bg-emerald-50/55 dark:bg-emerald-950/35 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <MapPin className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                        <span className="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          Reporter Location:
                        </span>
                        <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200 truncate">
                          {formatCoordsLabel(report.lat, report.lng)}
                        </span>
                        {report.captureMeta && (
                          <span className="hidden sm:inline text-emerald-800 dark:text-emerald-300 font-mono tabular-nums whitespace-nowrap">
                            · {formatDistance(report.captureMeta.distanceMeters)} from SCITR
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${report.lat},${report.lng}`)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/50 rounded-md transition-colors whitespace-nowrap"
                        >
                          <ExternalLink className="w-3 h-3" />
                          View Pin
                        </a>
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${report.lat},${report.lng}`)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors whitespace-nowrap"
                        >
                          <Navigation className="w-3 h-3" />
                          Directions
                        </a>
                      </div>
                    </div>
                  </div>

                  {/* Side-by-Side Before & After Visual Proof */}
                  {(report.photoDataUrl || report.resolutionPhotoDataUrl) && (
                    <div className="grid grid-cols-2 gap-2.5 shrink-0 w-full lg:w-72">
                      <div className="space-y-1">
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Before (Student)
                        </div>
                        {report.photoDataUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxPhoto({
                                src: report.photoDataUrl,
                                caption: `Before · ${report.zone} (${report.title})`,
                              })
                            }
                            className="block w-full h-24 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:ring-2 hover:ring-emerald-600 transition-all cursor-zoom-in"
                          >
                            <img
                              src={report.photoDataUrl}
                              alt={`Before photo at ${report.zone}`}
                              className="w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                          </button>
                        ) : (
                          <div className="h-24 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-center text-[11px] text-slate-400 dark:text-slate-500">
                            No photo
                          </div>
                        )}
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px] font-medium text-emerald-800 dark:text-emerald-400">
                          After (Staff Live)
                        </div>
                        {report.resolutionPhotoDataUrl ? (
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxPhoto({
                                src: report.resolutionPhotoDataUrl!,
                                caption: `After Cleanup · ${report.zone} (${report.title})`,
                              })
                            }
                            className="block w-full h-24 rounded-lg overflow-hidden border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950 hover:ring-2 hover:ring-emerald-600 transition-all cursor-zoom-in"
                          >
                            <img
                              src={report.resolutionPhotoDataUrl}
                              alt={`After cleanup proof at ${report.zone}`}
                              className="w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                          </button>
                        ) : (
                          <div className="h-24 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-center text-[11px] text-slate-400 dark:text-slate-500 text-center px-2">
                            Awaiting After photo
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Escalation Banner */}
                {report.status === 'escalated' && (
                  <div className="flex items-start gap-2.5 text-xs text-rose-900 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg px-3.5 py-2.5">
                    <ShieldAlert className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold">
                        Escalated to Principal:
                      </span>{' '}
                      {report.studentVerifyNote ||
                        'Reporter rejected cleanup proof as still dirty. Bypassed standard supervisor queue.'}
                    </div>
                  </div>
                )}

                {/* Escalate if Cleaning Staff Has Not Cleaned Yet */}
                {!readOnly &&
                  (report.status === 'reported' || report.status === 'assigned') &&
                  (report.reporterUid === profile.uid || profile.role === 'admin') && (
                    <div
                      className={`rounded-xl p-3.5 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isReportOverdue(report)
                          ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800'
                          : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="space-y-1.5 flex-1 min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-2">
                          <span>
                            {isReportOverdue(report)
                              ? 'Overdue: Staff has not cleaned this spot yet'
                              : `Staff notified (${getReportElapsedMinutes(report)}m ago)`}
                          </span>
                        </div>
                        <input
                          type="text"
                          maxLength={1000}
                          value={uncleanedReasonById[report.id] || ''}
                          onChange={(e) =>
                            setUncleanedReasonById((prev) => ({
                              ...prev,
                              [report.id]: e.target.value,
                            }))
                          }
                          placeholder="Optional note if staff didn't clean (e.g., Bin still overflowing after 2 hrs)..."
                          className="w-full px-3 py-2 sm:py-1.5 text-base sm:text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={escalatingId === report.id}
                        onClick={() => void handleEscalateUncleaned(report)}
                        className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-rose-900 dark:text-rose-200 bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 hover:bg-rose-100 dark:hover:bg-rose-950/60 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        {escalatingId === report.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ShieldAlert className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400" />
                        )}
                        Staff Didn&apos;t Clean? Notify Higher Authority
                      </button>
                    </div>
                  )}

                {/* Student Proof-of-Work Verification & Rating Box */}
                {isOwnerAwaitingCheck && (
                  <div className="bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-4 space-y-3">
                    <div className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Verify Proof of Work: Rate the cleanup &amp; confirm if the area is clean
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Cleanliness Rating:
                      </span>
                      {[1, 2, 3, 4, 5].map((star) => {
                        const selected = (studentRating[report.id] || 5) >= star;
                        return (
                          <button
                            key={star}
                            type="button"
                            onClick={() =>
                              setStudentRating((prev) => ({
                                ...prev,
                                [report.id]: star,
                              }))
                            }
                            aria-label={`Rate ${star} out of 5 stars`}
                            className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors"
                          >
                            <Star
                              className={`w-5 h-5 ${
                                selected
                                  ? 'text-amber-500 fill-amber-400'
                                  : 'text-slate-300 dark:text-slate-600'
                              }`}
                            />
                          </button>
                        );
                      })}
                      <span className="text-xs font-mono text-slate-600 dark:text-slate-300">
                        {studentRating[report.id] || 5}/5
                      </span>
                    </div>
                    <input
                      type="text"
                      maxLength={1000}
                      value={studentVerifyNote[report.id] || ''}
                      onChange={(e) =>
                        setStudentVerifyNote((prev) => ({
                          ...prev,
                          [report.id]: e.target.value,
                        }))
                      }
                      placeholder="Optional feedback (e.g., Floor clean and sanitized / Still damp)..."
                      className="w-full px-3 py-2 text-base sm:text-xs bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 border border-amber-300 dark:border-amber-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={verifyingId === report.id}
                        onClick={() => handleStudentVerify(report, true)}
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {verifyingId === report.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ThumbsUp className="w-3.5 h-3.5" />
                        )}
                        Yes, it&rsquo;s clean (Close &amp; +25 pts)
                      </button>
                      <button
                        type="button"
                        disabled={verifyingId === report.id}
                        onClick={() => handleStudentVerify(report, false)}
                        className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-rose-900 dark:text-rose-200 bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/60 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <ThumbsDown className="w-3.5 h-3.5" />
                        No, still dirty (Notify Higher Authority)
                      </button>
                    </div>
                  </div>
                )}

                {/* 4-Step Proof-of-Work Timeline */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="grid grid-cols-4 gap-2 flex-1 max-w-xl">
                    {STATUS_STEPS.map((step, idx) => {
                      const done = idx <= stepIndex;
                      const isEscalatedBar =
                        report.status === 'escalated' && idx === 2;
                      return (
                        <div key={step.key} className="space-y-1">
                          <div
                            className={`h-1.5 rounded-full ${
                              isEscalatedBar
                                ? 'bg-rose-600'
                                : done
                                  ? 'bg-emerald-600'
                                  : 'bg-slate-200 dark:bg-slate-800'
                            }`}
                          />
                          <div
                            className={`text-[11px] font-medium truncate ${
                              isEscalatedBar
                                ? 'text-rose-700 dark:text-rose-400'
                                : done
                                  ? 'text-slate-900 dark:text-slate-100'
                                  : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {isEscalatedBar ? 'Escalated' : step.label}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {report.status === 'verified' ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-400">
                        <ShieldCheck className="w-4 h-4" />
                        Verified Closed (+25 pts credited)
                      </span>
                    ) : !readOnly && profile.role === 'admin' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveReportId(isEditing ? null : report.id);
                          setResolutionNote(report.resolutionNote || '');
                          setResolutionPhoto('');
                          setActionError('');
                        }}
                        className="min-h-[42px] px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 border border-slate-900 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        {isEditing ? 'Close Controls' : 'Housekeeping / Resolve'}
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <Clock className="w-3.5 h-3.5" />
                        {getStatusLabel(report.status)}
                      </span>
                    )}
                  </div>
                </div>

                {report.resolutionNote && (
                  <div className="text-xs text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2">
                    <span className="font-semibold">Staff Resolution Note:</span>{' '}
                    {report.resolutionNote}
                  </div>
                )}

                {report.studentVerifyNote && report.status === 'verified' && (
                  <div className="text-xs text-emerald-900 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-2">
                    <span className="font-semibold">Student Verification:</span>{' '}
                    {report.studentVerifyNote}
                  </div>
                )}

                {/* Admin Housekeeping Verification Drawer (Live Camera Required for Resolution) */}
                {isEditing && !readOnly && profile.role === 'admin' && (
                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3 bg-slate-50/70 dark:bg-slate-950/60 -mx-4 sm:-mx-5 -mb-4 sm:-mb-5 p-4 sm:p-5 rounded-b-xl">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Housekeeping / Resolution Note
                        </label>
                        <input
                          type="text"
                          value={resolutionNote}
                          onChange={(e) => setResolutionNote(e.target.value)}
                          placeholder="e.g., Wet & dry streams separated, bin sanitized."
                          className="w-full px-3 py-2 text-base sm:text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Live After-Cleanup Photo (Required to Resolve)
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setCameraOpen(true)}
                            className="min-h-[42px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            Take Live After Photo
                          </button>
                          <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 truncate">
                            <MapPin className="w-3 h-3 shrink-0" />
                            {report.zone}
                          </span>
                        </div>

                        {resolutionPhoto ? (
                          <div className="mt-2.5 flex items-center gap-3 p-2 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 rounded-lg">
                            <img
                              src={resolutionPhoto}
                              alt="After-cleanup preview"
                              className="w-20 h-14 object-cover rounded border border-emerald-200 dark:border-emerald-800 shrink-0"
                              referrerPolicy="no-referrer"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                                Live After photo ready
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                Click Mark Resolved to notify reporter
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setResolutionPhoto('')}
                              aria-label="Remove after photo"
                              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center text-slate-400 hover:text-rose-700 dark:hover:text-rose-400 rounded transition-colors"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : report.resolutionPhotoDataUrl ? (
                          <div className="mt-2 text-[11px] text-emerald-700 dark:text-emerald-400">
                            Existing After photo attached. Capture a fresh live photo to replace it.
                          </div>
                        ) : (
                          <div className="mt-2 text-[11px] text-amber-700 dark:text-amber-400">
                            Take a live After photo before marking Resolved.
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(report.status === 'reported' ||
                        report.status === 'escalated') && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleTransition(report, 'assigned')}
                          className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                        >
                          Assign Staff
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={
                          saving ||
                          (!resolutionPhoto && !report.resolutionPhotoDataUrl)
                        }
                        onClick={() => handleTransition(report, 'cleaned')}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-sky-700 hover:bg-sky-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        Mark Resolved (Send to Student Check)
                      </button>
                      <button
                        type="button"
                        disabled={
                          saving ||
                          (!resolutionPhoto && !report.resolutionPhotoDataUrl)
                        }
                        onClick={() => handleTransition(report, 'verified')}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                      >
                        Admin Override: Verify Closed
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <CameraCaptureModal
        isOpen={cameraOpen}
        liveOnly
        title="Capture Live After-Cleanup Photo"
        subtitle="Housekeeping must capture live photo proof before notifying the student to verify."
        onCapture={(dataUrl) => {
          setResolutionPhoto(dataUrl);
          setActionError('');
        }}
        onClose={() => setCameraOpen(false)}
      />

      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="max-w-3xl w-full bg-slate-900 border border-slate-700 rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3">
              <span className="text-xs sm:text-sm font-medium text-slate-100 truncate">
                {lightboxPhoto.caption}
              </span>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                aria-label="Close photo preview"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center text-slate-300 hover:text-white rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-black flex items-center justify-center max-h-[78dvh]">
              <img
                src={lightboxPhoto.src}
                alt={lightboxPhoto.caption}
                className="max-h-[78dvh] w-auto object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
