import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Navigation,
  Route as RouteIcon,
} from 'lucide-react';
import {
  CATEGORY_META,
  COLLEGE_INFO,
  type UserProfile,
  type WasteReport,
} from '../types.ts';
import { buildSmartHousekeepingRoute } from '../utils/routeOptimizer.ts';
import { formatDistance } from '../utils/geoUtils.ts';
import { advanceReportStatus } from '../services/firestoreService.ts';
import { CameraCaptureModal } from './CameraCaptureModal.tsx';

interface RoutePlannerViewProps {
  reports: WasteReport[];
  profile: UserProfile;
  onNavigateReports?: () => void;
  readOnly?: boolean;
}

export const RoutePlannerView: React.FC<RoutePlannerViewProps> = ({
  reports,
  profile,
  onNavigateReports,
  readOnly = false,
}) => {
  const plan = useMemo(() => buildSmartHousekeepingRoute(reports), [reports]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cameraTarget, setCameraTarget] = useState<WasteReport | null>(null);
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState('');

  const isAdmin = !readOnly && profile.role === 'admin';

  async function handleAssign(report: WasteReport) {
    setBusyId(report.id);
    setActionError('');
    try {
      await advanceReportStatus({
        report,
        nextStatus: 'assigned',
        resolutionNote: 'Assigned via Smart Route Planner.',
        resolutionPhotoDataUrl: '',
        adminUid: profile.uid,
      });
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to assign report.'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleAfterPhotoCaptured(dataUrl: string) {
    if (!cameraTarget) return;
    const target = cameraTarget;
    setCameraTarget(null);
    setBusyId(target.id);
    setActionError('');
    try {
      const note =
        noteById[target.id]?.trim() ||
        'Cleared along Smart Route dispatch. Live after-photo attached for student verification.';
      await advanceReportStatus({
        report: target,
        nextStatus: 'cleaned',
        resolutionNote: note,
        resolutionPhotoDataUrl: dataUrl,
        adminUid: profile.uid,
      });
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to mark report resolved.'
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Staff Cleanup Route
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Shows the shortest block-by-block order to clear open and escalated waste reports.
          </p>
        </div>

        {onNavigateReports && (
          <button
            type="button"
            onClick={onNavigateReports}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] sm:min-h-0 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            Open Verify Loop
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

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

      {/* 4-Card Summary KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Open Complaints</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {plan.totalOpenIssues}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Pending, assigned &amp; escalated
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Block Clusters</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {plan.orderedStops.length} stops
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Grouped by campus wing
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Walking Distance</div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatDistance(plan.totalDistanceMeters)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            From Academic Block start
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Est. Duration</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {plan.estimatedMinutes} min
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Walk + on-site clearance
          </div>
        </div>
      </section>

      {plan.totalOpenIssues === 0 ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2.5">
          <CheckCircle2 className="w-8 h-8 text-emerald-700 dark:text-emerald-400 mx-auto" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            All campus zones clear!
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            There are no pending, assigned, or escalated complaints requiring housekeeping dispatch right now.
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Optimal Block Traversal Path */}
          <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <RouteIcon className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Optimal Block Traversal Path
                </h2>
              </div>
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {plan.orderedStops.length} zones
              </span>
            </div>

            <div className="p-4 sm:p-5 space-y-3">
              <div className="flex items-center gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                <span className="w-6 h-6 rounded-full bg-slate-900 dark:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center shrink-0">
                  S
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Start: Academic Center Dispatch
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {COLLEGE_INFO.coordinatesLabel} · Plus Code {COLLEGE_INFO.plusCode}
                  </div>
                </div>
              </div>

              {plan.orderedStops.map((stop) => (
                <div
                  key={stop.zoneId}
                  className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-emerald-700 text-white text-xs font-bold font-mono tabular-nums flex items-center justify-center shrink-0 mt-0.5">
                        {stop.stopNumber}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {stop.zoneName}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                          +{formatDistance(stop.walkFromPrevMeters)} walk from prev ·{' '}
                          {stop.reports.length} ticket{stop.reports.length > 1 ? 's' : ''}
                        </div>
                      </div>
                    </div>
                  </div>

                  {(stop.escalatedCount > 0 || stop.emergencyCount > 0) && (
                    <div className="flex flex-wrap items-center gap-3 text-xs pl-8">
                      {stop.escalatedCount > 0 && (
                        <span className="inline-flex items-center gap-1 font-semibold text-rose-700 dark:text-rose-400">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          {stop.escalatedCount} Escalated
                        </span>
                      )}
                      {stop.emergencyCount > 0 && (
                        <span className="font-semibold text-amber-800 dark:text-amber-300">
                          {stop.emergencyCount} Emergency
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Step-by-Step Housekeeping Checklist */}
          <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Step-by-Step Housekeeping Checklist
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isAdmin
                    ? 'Follow the ordered list and capture a live After-Cleanup photo at each stop.'
                    : 'Read-only live dispatch queue showing priority order across campus blocks.'}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                <Clock className="w-3.5 h-3.5" />
                ~{plan.estimatedMinutes}m
              </span>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {plan.checklist.map((item) => {
                const r = item.report;
                const meta = CATEGORY_META[r.wasteCategory] || CATEGORY_META.dry;
                const isBusy = busyId === r.id;

                return (
                  <div key={r.id} className="p-4 sm:p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <span className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-xs font-bold font-mono tabular-nums flex items-center justify-center shrink-0">
                          {item.stepNumber}
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              Stop {item.stopNumber} · {item.zoneName}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-slate-400" />
                              {item.blockFloor}
                            </span>
                            {item.walkFromPrevMeters > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                                  Walk {formatDistance(item.walkFromPrevMeters)}
                                </span>
                              </>
                            )}
                          </div>

                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {r.title}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                            <span>{meta.binColor}</span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize">{r.severity} severity</span>
                            {r.status === 'escalated' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-rose-700 dark:text-rose-400">
                                  Escalated
                                </span>
                              </>
                            )}
                            {r.isEmergency && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-amber-800 dark:text-amber-300">
                                  Emergency Priority
                                </span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.lat},${r.lng}`)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-mono tabular-nums text-emerald-800 dark:text-emerald-300 hover:underline"
                            >
                              <span>
                                {r.lat.toFixed(5)}, {r.lng.toFixed(5)}
                              </span>
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                            </a>
                            <a
                              href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${r.lat},${r.lng}`)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                            >
                              <Navigation className="w-3 h-3 shrink-0" />
                              Directions
                            </a>
                          </div>
                        </div>
                      </div>

                      <span
                        className={`text-xs font-medium capitalize shrink-0 ${
                          r.status === 'escalated'
                            ? 'text-rose-700 dark:text-rose-400'
                            : r.status === 'assigned'
                              ? 'text-sky-700 dark:text-sky-400'
                              : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {r.status === 'reported' ? 'Pending' : r.status}
                      </span>
                    </div>

                    {isAdmin && (
                      <div className="sm:pl-10 flex flex-col sm:flex-row sm:items-center gap-2">
                        <input
                          type="text"
                          value={noteById[r.id] || ''}
                          onChange={(e) =>
                            setNoteById((prev) => ({
                              ...prev,
                              [r.id]: e.target.value,
                            }))
                          }
                          placeholder="Optional clearance note for reporter..."
                          className="flex-1 px-3 py-2 sm:py-1.5 text-base sm:text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {r.status === 'reported' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleAssign(r)}
                              className="px-3.5 py-2 sm:py-1.5 min-h-[42px] sm:min-h-0 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                            >
                              Assign
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setCameraTarget(r)}
                            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 min-h-[42px] sm:min-h-0 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            Take Live After Photo &amp; Resolve
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      <CameraCaptureModal
        isOpen={Boolean(cameraTarget)}
        liveOnly
        title="Capture Live After-Cleanup Photo"
        subtitle={
          cameraTarget
            ? `Proof of work for Stop in ${cameraTarget.zone}: ${cameraTarget.title}`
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
