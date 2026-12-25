import React, { useState } from 'react';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  Command,
  Crosshair,
  ExternalLink,
  Loader2,
  MapPin,
  QrCode,
  ScanLine,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  APP_BRAND,
  CAMPUS_ZONES,
  CATEGORY_META,
  COLLEGE_INFO,
  computeCleanlinessScore,
  SCITR_HYGIENE_TIPS,
  SCITR_HYGIENE_ZONES,
  type BinStation,
  type LanguageCode,
  type UserProfile,
  type WasteCategory,
  type WasteReport,
} from '../types.ts';
import { getStrings } from '../i18n.ts';
import { SrSwachhLogo } from './SrSwachhLogo.tsx';
import campusEcoBanner from '../assets/images/campus_eco_banner_1797869097255.jpg';
import ecoSegregationVisual from '../assets/images/eco_segregation_visual_1797869097911.jpg';
import { evaluateScitGeofence, formatDistance } from '../utils/geoUtils.ts';
import { findNearestCampusZone, formatCoordsLabel } from '../utils/geotagWatermark.ts';

export type NavTab = 'home' | 'map' | 'charts' | 'reports' | 'account';

interface OverviewViewProps {
  profile: UserProfile;
  reports: WasteReport[];
  bins: BinStation[];
  lang?: LanguageCode;
  onNavigate: (tab: NavTab) => void;
  onOpenReportModal: (zoneName?: string) => void;
  onOpenScannerModal: () => void;
  onOpenCommandPalette?: () => void;
}

const SIMPLE_BIN_CARDS: {
  key: WasteCategory;
  title: string;
  examples: string;
}[] = [
  { key: 'wet', title: 'Green Bin · Wet & Food', examples: 'Leftover food, fruit peels, leaves' },
  { key: 'dry', title: 'Blue Bin · Dry & Plastic', examples: 'Paper, bottles, cardboard, cans' },
  { key: 'sanitary', title: 'Red Bin · Sanitary', examples: 'Tissues, face masks, napkins' },
  { key: 'hazardous', title: 'Yellow / Black · E-Waste', examples: 'Batteries, chargers, bulbs, lab waste' },
];

export const OverviewView: React.FC<OverviewViewProps> = ({
  profile,
  reports,
  bins,
  lang = 'en',
  onNavigate,
  onOpenReportModal,
  onOpenScannerModal,
  onOpenCommandPalette,
}) => {
  const strings = getStrings(lang);
  const [gpsCheck, setGpsCheck] = useState<
    | { status: 'idle' }
    | { status: 'checking' }
    | {
        status: 'ready';
        lat: number;
        lng: number;
        insideCampus: boolean;
        distanceMeters: number;
        nearestZone: string;
        accuracyMeters: number | null;
      }
    | { status: 'error'; message: string }
  >({ status: 'idle' });

  function handleCheckCampusGps() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsCheck({
        status: 'error',
        message: 'Location access is not supported on this device.',
      });
      return;
    }
    setGpsCheck({ status: 'checking' });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        const fence = evaluateScitGeofence(latitude, longitude);
        const nearest = findNearestCampusZone(latitude, longitude);
        setGpsCheck({
          status: 'ready',
          lat: Number(latitude.toFixed(6)),
          lng: Number(longitude.toFixed(6)),
          insideCampus: fence.insideCampus,
          distanceMeters: fence.distanceMeters,
          nearestZone: nearest.zoneName,
          accuracyMeters: Number.isFinite(accuracy) ? Math.round(accuracy) : null,
        });
      },
      (err) => {
        setGpsCheck({
          status: 'error',
          message:
            err.code === err.PERMISSION_DENIED
              ? 'Allow location permission in your browser to verify campus GPS.'
              : 'Unable to lock GPS signal right now. Try again outdoors.',
        });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  }
  const openReports = reports.filter((r) => r.status !== 'verified');
  const myAwaitingChecks = reports.filter(
    (r) => r.status === 'cleaned' && r.reporterUid === profile.uid
  );
  const myOpenReports = reports.filter(
    (r) =>
      r.reporterUid === profile.uid &&
      (r.status === 'reported' || r.status === 'assigned')
  );
  const attentionBins = bins.filter(
    (b) => b.status === 'overflow' || b.status === 'nearly_full'
  );
  const cleanlinessScore = computeCleanlinessScore(reports, bins);

  // SVG circular gauge geometry
  const gaugeRadius = 38;
  const gaugeCircumference = 2 * Math.PI * gaugeRadius;
  const gaugeOffset = gaugeCircumference * (1 - Math.min(100, Math.max(0, cleanlinessScore)) / 100);

  return (
    <div className="swachh-rise space-y-6">
      {/* Architectural Photographic Hero & Live Campus Cleanliness Gauge */}
      <section className="relative overflow-hidden bg-[#071D16] rounded-3xl p-6 sm:p-8 lg:p-10 shadow-lg shadow-emerald-950/15 flex flex-col lg:flex-row lg:items-center justify-between gap-7">
        <img
          src={campusEcoBanner}
          alt="Clean green university campus walkway surrounded by trees and modern buildings"
          className="absolute inset-0 w-full h-full object-cover object-center"
          referrerPolicy="no-referrer"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#041B14]/94 via-[#06261C]/82 to-[#06261C]/58"
        />

        <div className="relative z-10 space-y-4 max-w-2xl">
          <div className="flex flex-wrap items-center gap-3">
            <div className="bg-white/95 rounded-xl p-1.5 shrink-0 shadow-xs">
              <img
                src={COLLEGE_INFO.logoPath}
                alt="SCITR Logo"
                className="h-8 sm:h-9 w-auto object-contain"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="h-6 w-px bg-white/25 hidden sm:block" />
            <SrSwachhLogo size="md" light />
            <span className="text-xs font-medium text-emerald-200/90">
              {COLLEGE_INFO.abbreviation}, {COLLEGE_INFO.locationShort}
            </span>
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl lg:text-[2.15rem] font-bold tracking-tight text-white leading-[1.15]">
              {strings.brandSubtitle}
            </h1>
            <p className="text-sm sm:text-[15px] text-emerald-50/88 leading-relaxed max-w-xl">
              {strings.slogan} — Verified campus cleanliness portal for SCITR Students, Staff &amp; Higher Authority. Photo reports require live GPS within 300m of campus.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
            <button
              type="button"
              onClick={() => onOpenReportModal(undefined)}
              className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#05231B] bg-white hover:bg-emerald-50 active:scale-[0.98] rounded-xl shadow-md transition-all whitespace-nowrap shrink-0"
            >
              <Camera className="w-4 h-4 text-emerald-700" />
              {strings.reportGarbage}
            </button>
            <div className="grid grid-cols-2 sm:flex gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={onOpenScannerModal}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2.5 text-xs sm:text-sm font-medium text-white bg-white/14 hover:bg-white/22 backdrop-blur-md border border-white/25 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <ScanLine className="w-4 h-4 text-emerald-300" />
                {strings.aiScanItem}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('map')}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2.5 text-xs sm:text-sm font-medium text-emerald-100 bg-emerald-600/35 hover:bg-emerald-600/50 backdrop-blur-md border border-emerald-300/30 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <QrCode className="w-4 h-4" />
                {strings.qrSmartReport}
              </button>
            </div>
          </div>
        </div>

        {/* Live Glassmorphic Radial Cleanliness Score Card */}
        <div className="relative z-10 bg-white/12 backdrop-blur-xl border border-white/20 rounded-2xl p-5 min-w-[248px] shrink-0 flex items-center gap-4 shadow-lg">
          <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
            <svg className="w-24 h-24 -rotate-90" viewBox="0 0 96 96" aria-hidden="true">
              <circle
                cx="48"
                cy="48"
                r={gaugeRadius}
                strokeWidth="8"
                fill="none"
                className="stroke-white/20"
              />
              <circle
                cx="48"
                cy="48"
                r={gaugeRadius}
                strokeWidth="8"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={gaugeCircumference}
                strokeDashoffset={gaugeOffset}
                className={
                  cleanlinessScore >= 85
                    ? 'stroke-emerald-300 transition-all duration-500'
                    : 'stroke-amber-300 transition-all duration-500'
                }
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-bold font-mono tabular-nums text-white">
                {cleanlinessScore}%
              </span>
            </div>
          </div>

          <div className="space-y-1 min-w-0">
            <div className="text-xs font-medium text-emerald-100/80">
              {strings.cleanlinessScore}
            </div>
            <div
              className={`text-base font-bold ${
                cleanlinessScore >= 85 ? 'text-emerald-200' : 'text-amber-200'
              }`}
            >
              {cleanlinessScore >= 85 ? 'Clean Campus' : 'Needs Attention'}
            </div>
            <div className="text-xs text-emerald-50/75 leading-snug">
              {APP_BRAND.together}
            </div>
          </div>
        </div>
      </section>

      {/* Live Campus GPS Check & Quick Command Launch Bar */}
      <section className="bg-white/90 dark:bg-[#0B1412]/90 backdrop-blur-md border border-slate-200/85 dark:border-emerald-900/60 rounded-2xl p-4 sm:px-5 sm:py-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3.5">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="relative w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200/80 dark:border-emerald-800/70 flex items-center justify-center shrink-0">
            {gpsCheck.status === 'checking' && (
              <span
                aria-hidden="true"
                className="swachh-radar-ring absolute inset-0 rounded-xl border border-emerald-500/60 pointer-events-none"
              />
            )}
            {gpsCheck.status === 'checking' ? (
              <Loader2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 animate-spin" />
            ) : (
              <Crosshair className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            )}
          </div>

          <div className="min-w-0">
            {gpsCheck.status === 'idle' && (
              <>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Campus GPS &amp; Quick Command
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                  Verify your distance to SCITR (300m zone) or jump anywhere with ⌘K.
                </p>
              </>
            )}
            {gpsCheck.status === 'checking' && (
              <>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Acquiring live GPS fix…
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Calculating distance to SCITR Khammam coordinates.
                </p>
              </>
            )}
            {gpsCheck.status === 'ready' && (
              <>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-2">
                  <span
                    className={
                      gpsCheck.insideCampus
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }
                  >
                    {gpsCheck.insideCampus ? 'Inside SCITR 300m Zone' : 'Outside Campus Range'}
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                    {formatDistance(gpsCheck.distanceMeters)} from center
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatCoordsLabel(gpsCheck.lat, gpsCheck.lng)}
                  </span>
                  {' · '}Nearest: <strong className="text-slate-800 dark:text-slate-200">{gpsCheck.nearestZone}</strong>
                  {gpsCheck.accuracyMeters !== null ? ` · ±${gpsCheck.accuracyMeters}m` : ''}
                </p>
              </>
            )}
            {gpsCheck.status === 'error' && (
              <>
                <div className="text-sm font-semibold text-rose-700 dark:text-rose-400">
                  GPS Check Unavailable
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{gpsCheck.message}</p>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {gpsCheck.status === 'ready' && (
            <>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${gpsCheck.lat},${gpsCheck.lng}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-white/8 hover:bg-slate-200 dark:hover:bg-white/14 border border-slate-200/80 dark:border-white/10 rounded-xl transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                My Map Pin
              </a>
              <button
                type="button"
                onClick={() => onOpenReportModal(gpsCheck.nearestZone)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl transition-colors whitespace-nowrap"
              >
                <Camera className="w-3.5 h-3.5" />
                Report at {gpsCheck.nearestZone.split(' ')[0]}
              </button>
            </>
          )}
          <button
            type="button"
            disabled={gpsCheck.status === 'checking'}
            onClick={handleCheckCampusGps}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200/80 dark:border-emerald-800/70 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap"
          >
            <Crosshair className="w-3.5 h-3.5" />
            {gpsCheck.status === 'ready' ? 'Recheck GPS' : 'Check My GPS'}
          </button>
          {onOpenCommandPalette && (
            <button
              type="button"
              onClick={onOpenCommandPalette}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-white/8 hover:bg-slate-200 dark:hover:bg-white/14 border border-slate-200/80 dark:border-white/10 rounded-xl transition-colors whitespace-nowrap"
            >
              <Command className="w-3.5 h-3.5" />
              <span>Commands</span>
              <span className="hidden sm:inline font-mono text-[10px] text-slate-500 dark:text-slate-400">
                ⌘K
              </span>
            </button>
          )}
        </div>
      </section>

      {/* Pending Cleanup Verification Prompt (Signed-in reporters) */}
      {myAwaitingChecks.length > 0 && (
        <section className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs sm:text-sm text-amber-950 dark:text-amber-200">
            <strong>Verify Cleanup:</strong> Staff uploaded an After photo for {myAwaitingChecks.length} of your report(s). Confirm &amp; rate it (+25 pts) or notify Higher Authority if still dirty.
          </div>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="min-h-[42px] px-4 py-2 text-xs font-medium text-amber-950 dark:text-amber-200 bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/50 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
          >
            Check Photos Now
          </button>
        </section>
      )}

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="swachh-card-hover bg-white dark:bg-[#0B1412] border border-slate-200/80 dark:border-emerald-950/90 rounded-2xl p-5 space-y-1.5 shadow-xs">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{strings.yourPoints}</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {profile.greenPoints} <span className="text-sm font-semibold">pts</span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Redeem in {strings.navProfile}
          </div>
        </div>

        <div className="swachh-card-hover bg-white dark:bg-[#0B1412] border border-slate-200/80 dark:border-emerald-950/90 rounded-2xl p-5 space-y-1.5 shadow-xs">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{strings.yourComplaints}</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {profile.reportsCount} <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">filed</span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {myOpenReports.length} waiting for cleanup
          </div>
        </div>

        <div className="swachh-card-hover bg-white dark:bg-[#0B1412] border border-slate-200/80 dark:border-emerald-950/90 rounded-2xl p-5 space-y-1.5 shadow-xs">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{strings.openIssues}</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {openReports.length} <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">open</span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Live across SCITR blocks
          </div>
        </div>

        <div className="swachh-card-hover bg-white dark:bg-[#0B1412] border border-slate-200/80 dark:border-emerald-950/90 rounded-2xl p-5 space-y-1.5 shadow-xs">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{strings.campusBins}</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {bins.length} <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">stations</span>
          </div>
          <div
            className={`text-xs font-medium tabular-nums ${
              attentionBins.length > 0
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {attentionBins.length > 0
              ? `${attentionBins.length} near full / overflow`
              : 'All bins ready'}
          </div>
        </div>
      </section>

      {/* 4-Bin Quick Color Guide with Editorial Photography */}
      <section className="bg-white dark:bg-[#0B1412] border border-slate-200/80 dark:border-emerald-950/90 rounded-3xl overflow-hidden shadow-xs grid grid-cols-1 lg:grid-cols-[340px_1fr]">
        <div className="relative min-h-[210px] lg:min-h-full bg-slate-100 dark:bg-slate-900 overflow-hidden">
          <img
            src={ecoSegregationVisual}
            alt="Four color-coded campus recycling bins in green, blue, red, and yellow"
            className="w-full h-full object-cover object-center"
            referrerPolicy="no-referrer"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent lg:hidden"
          />
        </div>

        <div className="p-5 sm:p-7 flex flex-col justify-between gap-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {strings.segregationTitle}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Drop waste into the matching colored bin stationed at every SCITR block.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenScannerModal}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <ScanLine className="w-3.5 h-3.5" />
              {strings.aiScanItem} (+2 pts)
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5 divide-y sm:divide-y-0 divide-slate-100 dark:divide-emerald-950/80">
            {SIMPLE_BIN_CARDS.map((item) => {
              const meta = CATEGORY_META[item.key];
              return (
                <div
                  key={item.key}
                  className="pt-4 sm:pt-0 flex items-start gap-3"
                >
                  <span
                    className="w-3 h-8 rounded-full mt-0.5 shrink-0"
                    style={{ backgroundColor: meta.dotColor }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {item.title}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {item.examples}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Real SCITR Campus Hygiene Zones & 1-Tap Reporting */}
      <section className="bg-white dark:bg-[#0B1412] border border-slate-200/80 dark:border-emerald-950/90 rounded-3xl p-5 sm:p-7 space-y-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {strings.zonesTitle}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              Tap any SCITR block below to report an uncleaned spot or overflowing bin.
            </p>
          </div>
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${COLLEGE_INFO.lat},${COLLEGE_INFO.lng}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300 hover:underline shrink-0"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span className="font-mono">{COLLEGE_INFO.plusCode}</span>
            <span>· Ponnekal Campus</span>
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {SCITR_HYGIENE_ZONES.map((z) => {
            const zoneOpenCount = openReports.filter(
              (r) => r.zone === z.zoneName
            ).length;
            const zoneGeo = CAMPUS_ZONES.find((cz) => cz.id === z.id);
            const mapsHref = zoneGeo
              ? `https://www.google.com/maps/search/?api=1&query=${zoneGeo.lat},${zoneGeo.lng}`
              : `https://www.google.com/maps/search/?api=1&query=${COLLEGE_INFO.lat},${COLLEGE_INFO.lng}`;
            return (
              <div
                key={z.id}
                className="swachh-card-hover border border-slate-200/80 dark:border-emerald-950/90 hover:border-emerald-400/70 dark:hover:border-emerald-700 rounded-2xl p-4 sm:p-5 bg-[#F8FAF9] dark:bg-[#07110E]/80 flex flex-col justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                      {z.zoneName}
                    </h3>
                    <span
                      className={`text-[11px] font-mono shrink-0 ${
                        zoneOpenCount > 0
                          ? 'text-amber-700 dark:text-amber-400 font-semibold'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {zoneOpenCount > 0 ? `${zoneOpenCount} open` : ''}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{z.focusArea}</div>
                  {zoneGeo && (
                    <a
                      href={mapsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-700 dark:text-emerald-400 hover:underline tabular-nums"
                    >
                      <span>{zoneGeo.lat.toFixed(4)}° N, {zoneGeo.lng.toFixed(4)}° E</span>
                      <ExternalLink className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                    </a>
                  )}
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed pt-0.5">
                    {z.hygieneStandard}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-200/80 dark:border-emerald-950/90 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    <Clock className="w-3 h-3 shrink-0" />
                    <span className="truncate">{z.cleaningTimes}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenReportModal(z.zoneName)}
                    className="min-h-[36px] inline-flex items-center gap-1 px-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-emerald-300 whitespace-nowrap shrink-0"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    Report
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="pt-4 border-t border-slate-200/80 dark:border-emerald-950/90 grid grid-cols-1 sm:grid-cols-2 gap-3">
          {SCITR_HYGIENE_TIPS.map((tip) => (
            <div
              key={tip}
              className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>{tip}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Recent Campus Complaints */}
      <section className="bg-white dark:bg-[#0B1412] border border-slate-200/80 dark:border-emerald-950/90 rounded-3xl overflow-hidden shadow-xs">
        <div className="px-5 sm:px-7 py-4 border-b border-slate-200/80 dark:border-emerald-950/90 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {strings.recentReports}
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="min-h-[36px] inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 whitespace-nowrap"
          >
            View all reports
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {reports.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400 space-y-2">
            <CheckCircle2 className="w-6 h-6 text-emerald-700 dark:text-emerald-400 mx-auto" />
            <p>Campus clear — no waste issues reported right now.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {reports.slice(0, 4).map((r) => (
              <div
                key={r.id}
                onClick={() => onNavigate('reports')}
                className="px-4 sm:px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer flex items-center justify-between gap-4 min-h-[56px]"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    <span className="font-mono text-xs text-slate-400 dark:text-slate-500 mr-1.5">
                      #{r.id.slice(-5).toUpperCase()}
                    </span>
                    {r.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {(CATEGORY_META[r.wasteCategory] || CATEGORY_META.dry).label} · {r.zone}
                  </div>
                </div>
                <span
                  className={`text-xs font-medium capitalize shrink-0 ${
                    r.status === 'verified'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : r.status === 'escalated'
                        ? 'text-rose-700 dark:text-rose-400'
                        : r.status === 'cleaned'
                          ? 'text-sky-700 dark:text-sky-400'
                          : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {r.status === 'reported'
                    ? 'Staff Notified'
                    : r.status === 'escalated'
                      ? 'Authority Alerted'
                      : r.status === 'cleaned'
                        ? 'Check Photo'
                        : r.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
