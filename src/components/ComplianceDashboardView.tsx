import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileCheck2,
  Loader2,
  ShieldAlert,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type {
  AdminRoleRecord,
  ComplianceLog,
  OwcStatus,
  UserProfile,
  WasteReport,
} from '../types.ts';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../firebase.ts';
import {
  grantStaffAdminAccess,
  revokeStaffAdminAccess,
  subscribeAdmins,
  upsertComplianceLog,
} from '../services/firestoreService.ts';
import campusOwcComposter from '../assets/images/campus_owc_composter_1796254009889.jpg';

interface ComplianceDashboardViewProps {
  logs: ComplianceLog[];
  reports: WasteReport[];
  profile: UserProfile;
}

export const ComplianceDashboardView: React.FC<ComplianceDashboardViewProps> = ({
  logs,
  reports,
  profile,
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayLog = logs.find((l) => l.dateStr === todayStr);

  const [dateStr, setDateStr] = useState(todayStr);
  const [wetKg, setWetKg] = useState(todayLog ? String(todayLog.wetKg) : '');
  const [dryKg, setDryKg] = useState(todayLog ? String(todayLog.dryKg) : '');
  const [sanitaryKg, setSanitaryKg] = useState(todayLog ? String(todayLog.sanitaryKg) : '');
  const [hazardousKg, setHazardousKg] = useState(todayLog ? String(todayLog.hazardousKg) : '');
  const [compostedOnSiteKg, setCompostedOnSiteKg] = useState(
    todayLog ? String(todayLog.compostedOnSiteKg) : ''
  );
  const [compostYieldKg, setCompostYieldKg] = useState(
    todayLog ? String(todayLog.compostYieldKg) : ''
  );
  const [owcStatus, setOwcStatus] = useState<OwcStatus>(
    todayLog?.owcStatus ?? 'operational'
  );
  const [segregationRate, setSegregationRate] = useState(
    todayLog ? String(todayLog.segregationRate) : ''
  );
  const [notes, setNotes] = useState(todayLog?.notes ?? '');
  const [verifiedForAudit, setVerifiedForAudit] = useState(
    todayLog?.verifiedForAudit ?? true
  );
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState('');

  const isPrimaryAdmin = profile.email === BOOTSTRAPPED_ADMIN_EMAIL;
  const [adminRecords, setAdminRecords] = useState<AdminRoleRecord[]>([]);
  const [staffUidInput, setStaffUidInput] = useState('');
  const [rosterBusy, setRosterBusy] = useState(false);
  const [rosterMsg, setRosterMsg] = useState('');
  const [rosterError, setRosterError] = useState('');

  useEffect(() => {
    if (!isPrimaryAdmin) return;
    return subscribeAdmins(setAdminRecords, (err) => setRosterError(err.message));
  }, [isPrimaryAdmin]);

  const summary = useMemo(() => {
    const totalComposted = logs.reduce((acc, l) => acc + l.compostedOnSiteKg, 0);
    const avgSeg =
      logs.length > 0
        ? logs.reduce((acc, l) => acc + l.segregationRate, 0) / logs.length
        : 0;
    const openReports = reports.filter((r) => r.status !== 'verified').length;
    return {
      totalComposted: Math.round(totalComposted),
      avgSeg: avgSeg.toFixed(1),
      openReports,
      todayDone: Boolean(todayLog),
    };
  }, [logs, reports, todayLog]);

  async function handleSaveLog(e: React.FormEvent) {
    e.preventDefault();
    if (profile.role !== 'admin') return;
    setSaving(true);
    setSaveError('');
    setSaveMessage('');
    try {
      await upsertComplianceLog({
        dateStr,
        wetKg: Number(wetKg) || 0,
        dryKg: Number(dryKg) || 0,
        sanitaryKg: Number(sanitaryKg) || 0,
        hazardousKg: Number(hazardousKg) || 0,
        compostedOnSiteKg: Number(compostedOnSiteKg) || 0,
        compostYieldKg: Number(compostYieldKg) || 0,
        owcStatus,
        segregationRate: Number(segregationRate) || 0,
        notes,
        verifiedForAudit,
        adminProfile: profile,
      });
      setSaveMessage(`Compliance log for ${dateStr} saved to SWM 2026 ledger.`);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Failed to save compliance log.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleGrantStaff(e: React.FormEvent) {
    e.preventDefault();
    setRosterError('');
    setRosterMsg('');
    if (staffUidInput.trim().length < 6) {
      setRosterError('Enter the Staff / Admin Firebase UID to authorize.');
      return;
    }
    setRosterBusy(true);
    try {
      await grantStaffAdminAccess(staffUidInput, profile.email);
      setRosterMsg(`Authorized UID ${staffUidInput.trim()} for Staff & Admin operations.`);
      setStaffUidInput('');
    } catch (err) {
      setRosterError(
        err instanceof Error ? err.message : 'Unable to authorize Staff UID.'
      );
    } finally {
      setRosterBusy(false);
    }
  }

  async function handleRevokeStaff(uid: string) {
    setRosterError('');
    setRosterMsg('');
    setRosterBusy(true);
    try {
      await revokeStaffAdminAccess(uid);
      setRosterMsg(`Removed Staff & Admin permissions for UID ${uid}.`);
    } catch (err) {
      setRosterError(
        err instanceof Error ? err.message : 'Unable to revoke Staff UID.'
      );
    } finally {
      setRosterBusy(false);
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
    link.download = `swachh-scit-swm-2026-compliance-${todayStr}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Daily Waste Ledger &amp; Composting Log
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Record daily waste weights (Wet, Dry, Sanitary, Hazardous) and on-site composting totals for campus audits.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={logs.length === 0}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[42px] sm:min-h-0 text-xs font-medium text-white bg-slate-900 dark:bg-emerald-700 hover:bg-slate-800 dark:hover:bg-emerald-800 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            Export Audit CSV
          </button>
        </div>
      </div>

      {/* 4-Column Compliance KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Today ({todayStr.slice(5)})</div>
          <div className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            {summary.todayDone ? (
              <>
                <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>Logged</span>
              </>
            ) : (
              <>
                <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>Pending</span>
              </>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Composted On-Site</div>
          <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {summary.totalComposted} kg
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Avg Segregation</div>
          <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {summary.avgSeg}%
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Open Tickets</div>
          <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {summary.openReports}
          </div>
        </div>
      </div>

      {/* 2-Column Split: Daily Logbook Form + On-Site OWC Processing Bay */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Daily Digital Compliance Entry
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {profile.role === 'admin'
                    ? 'Record daily BWG 4-category weights and on-site OWC wet waste throughput.'
                    : 'View-only campus transparency access. Campus Administrators sign off daily logs.'}
                </p>
              </div>
              <FileCheck2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            </div>

            <form onSubmit={handleSaveLog} className="pt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Compliance Date
                  </label>
                  <input
                    type="date"
                    value={dateStr}
                    disabled={profile.role !== 'admin'}
                    onChange={(e) => setDateStr(e.target.value)}
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-0 text-base sm:text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:bg-slate-50 dark:disabled:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    OWC Composter Status
                  </label>
                  <select
                    value={owcStatus}
                    disabled={profile.role !== 'admin'}
                    onChange={(e) => setOwcStatus(e.target.value as OwcStatus)}
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-0 text-base sm:text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:bg-slate-50 dark:disabled:bg-slate-800"
                  >
                    <option value="operational">Operational</option>
                    <option value="maintenance">Maintenance</option>
                    <option value="offline">Offline</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Segregation Rate (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    disabled={profile.role !== 'admin'}
                    value={segregationRate}
                    onChange={(e) => setSegregationRate(e.target.value)}
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-0 text-base sm:text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:bg-slate-50 dark:disabled:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Wet (kg)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    disabled={profile.role !== 'admin'}
                    value={wetKg}
                    onChange={(e) => setWetKg(e.target.value)}
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-0 text-base sm:text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:bg-slate-50 dark:disabled:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Dry (kg)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    disabled={profile.role !== 'admin'}
                    value={dryKg}
                    onChange={(e) => setDryKg(e.target.value)}
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-0 text-base sm:text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:bg-slate-50 dark:disabled:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Sanitary (kg)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    disabled={profile.role !== 'admin'}
                    value={sanitaryKg}
                    onChange={(e) => setSanitaryKg(e.target.value)}
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-0 text-base sm:text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:bg-slate-50 dark:disabled:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Hazardous (kg)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    disabled={profile.role !== 'admin'}
                    value={hazardousKg}
                    onChange={(e) => setHazardousKg(e.target.value)}
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-0 text-base sm:text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:bg-slate-50 dark:disabled:bg-slate-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Wet Waste Composted On-Site (kg)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    disabled={profile.role !== 'admin'}
                    value={compostedOnSiteKg}
                    onChange={(e) => setCompostedOnSiteKg(e.target.value)}
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-0 text-base sm:text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:bg-slate-50 dark:disabled:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Compost Yield Harvested (kg)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    disabled={profile.role !== 'admin'}
                    value={compostYieldKg}
                    onChange={(e) => setCompostYieldKg(e.target.value)}
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-0 text-base sm:text-sm font-mono tabular-nums bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:bg-slate-50 dark:disabled:bg-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Audit &amp; Vendor Handover Notes
                </label>
                <input
                  type="text"
                  maxLength={1500}
                  disabled={profile.role !== 'admin'}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 min-h-[44px] sm:min-h-0 text-base sm:text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg disabled:bg-slate-50 dark:disabled:bg-slate-800"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    disabled={profile.role !== 'admin'}
                    checked={verifiedForAudit}
                    onChange={(e) => setVerifiedForAudit(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 text-emerald-700 focus:ring-emerald-600"
                  />
                  Sign off for SWM 2026 Bulk Waste Generator statutory audit
                </label>

                {profile.role === 'admin' && (
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] sm:min-h-0 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                    Save Daily Log
                  </button>
                )}
              </div>

              {saveMessage && (
                <div className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-2">
                  {saveMessage}
                </div>
              )}
              {saveError && (
                <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2">
                  {saveError}
                </div>
              )}
            </form>
          </div>
        </div>

        {/* Right Spotlight: On-Site Wet Waste Processing (OWC) */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
          <div className="aspect-video w-full bg-slate-200 dark:bg-slate-800 relative overflow-hidden">
            <img
              src={campusOwcComposter}
              alt="SCIT Campus On-Site Organic Waste Composter Unit"
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent flex items-end p-5">
              <div className="text-white">
                <div className="text-xs font-medium text-emerald-300">
                  On-Site Wet Waste Processing
                </div>
                <div className="text-lg font-semibold leading-snug">
                  SCIT 500 kg/day Organic Waste Composter Bay
                </div>
              </div>
            </div>
          </div>

          <div className="p-5 space-y-3 flex-1 flex flex-col justify-between">
            <div className="space-y-2.5 text-sm text-slate-600 dark:text-slate-400">
              <p className="leading-relaxed">
                Under SWM 2026 rules, colleges classified as Bulk Waste Generators must process biodegradable wet waste within campus boundaries rather than sending it to municipal landfills.
              </p>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                <div>01. SCIT Campus Canteen &amp; Hostel wet waste weighed daily at intake</div>
                <div>02. 24-hour thermal aerobic composting cycle</div>
                <div>03. Harvested organic manure routed to SCIT campus gardens</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Statutory Daily Register Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            SWM 2026 Daily Compliance Ledger
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {logs.length} recorded days
          </span>
        </div>

        {logs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No daily compliance logs recorded yet. Admins can submit today&apos;s entry above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4 text-right">Wet (kg)</th>
                  <th className="py-2.5 px-4 text-right">Dry (kg)</th>
                  <th className="py-2.5 px-4 text-right">Sanitary (kg)</th>
                  <th className="py-2.5 px-4 text-right">Hazardous (kg)</th>
                  <th className="py-2.5 px-4 text-right">On-Site OWC (kg)</th>
                  <th className="py-2.5 px-4 text-right">Segregation</th>
                  <th className="py-2.5 px-4">OWC Status</th>
                  <th className="py-2.5 px-4">Audit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {logs.map((log) => (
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
                      {log.compostedOnSiteKg}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {log.segregationRate}%
                    </td>
                    <td className="py-2.5 px-4 text-xs capitalize text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {log.owcStatus}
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
      </div>

      {isPrimaryAdmin && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Staff &amp; Admin Access Roster
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Primary Admin only · Authorize SCIT staff UIDs after they sign in with the Staff password so they can resolve tickets and log SWM 2026 weights.
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {adminRecords.length} authorized
            </span>
          </div>

          <form onSubmit={handleGrantStaff} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={staffUidInput}
              onChange={(e) => setStaffUidInput(e.target.value)}
              placeholder="Paste Staff User UID"
              className="flex-1 px-3 py-2 min-h-[44px] sm:min-h-0 text-base sm:text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            <button
              type="submit"
              disabled={rosterBusy}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] sm:min-h-0 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              Authorize Staff UID
            </button>
          </form>

          {rosterError && (
            <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2">
              {rosterError}
            </div>
          )}
          {rosterMsg && (
            <div className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-2">
              {rosterMsg}
            </div>
          )}

          {adminRecords.length > 0 && (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {adminRecords.map((rec) => (
                <div
                  key={rec.uid}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-slate-900 dark:text-slate-100 truncate">{rec.uid}</div>
                    <div className="text-slate-500 dark:text-slate-400 truncate">
                      Granted by {rec.grantedBy}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={rosterBusy}
                    onClick={() => handleRevokeStaff(rec.uid)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] sm:min-h-0 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-md shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Revoke
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
