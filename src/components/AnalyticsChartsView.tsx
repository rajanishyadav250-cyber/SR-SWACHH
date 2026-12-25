import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  BarChart3,
  ClipboardCheck,
  Download,
  FileCheck2,
  MapPin,
  TrendingUp,
} from 'lucide-react';
import {
  CAMPUS_ZONES,
  CATEGORY_META,
  COLLEGE_INFO,
  type BinStation,
  type ComplianceLog,
  type UserProfile,
  type WasteCategory,
  type WasteReport,
} from '../types.ts';
import type { NavTab } from './OverviewView.tsx';

interface AnalyticsChartsViewProps {
  logs: ComplianceLog[];
  reports: WasteReport[];
  bins: BinStation[];
  profile: UserProfile;
  theme: 'light' | 'dark';
  isAdmin?: boolean;
  onNavigate: (tab: NavTab) => void;
}

type DateWindow = '7d' | '14d' | 'all';
type CollectionLayout = 'stacked' | 'grouped';
type TrendMetric = 'segregation' | 'composting';
type BlockChartMode = 'compliance' | 'categories';

const SEGREGATION_TARGET_PCT = 90;

const BLOCK_SHORT_LABELS: Record<string, string> = {
  'Main Academic Block & Admin Wing': 'Academic',
  'Abdul Kalam Block · Labs & Computer Center': 'Kalam Labs',
  'SCITR Central Library & Seminar Hall': 'Library',
  'SCITR Central Canteen & Dining Hall': 'Canteen',
  'Student Hostel & Mess Facility': 'Hostel',
  'SCITR Sports Grounds & Courts': 'Sports',
  'Main Gate, Bus Bay & Parking Zone': 'Main Gate',
  'RO Drinking Water & Composting Bay': 'OWC Bay',
};

const STREAM_COLORS: Record<WasteCategory, string> = {
  wet: '#15803d',
  dry: '#0284c7',
  sanitary: '#dc2626',
  hazardous: '#d97706',
};

interface TooltipPayloadEntry {
  name?: string;
  value?: number | string;
  color?: string;
  unit?: string;
}

const ChartTooltip: React.FC<{
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  label?: string;
  valueSuffix?: string;
}> = ({ active, payload, label, valueSuffix = '' }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 shadow-lg text-xs space-y-1.5 min-w-[165px]">
      {label && (
        <div className="font-semibold text-slate-900 dark:text-slate-100 border-b border-slate-100 dark:border-slate-800 pb-1">
          {label}
        </div>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div
            key={`${entry.name || idx}`}
            className="flex items-center justify-between gap-4"
          >
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span
                className="w-2.5 h-2.5 rounded-xs shrink-0"
                style={{ backgroundColor: entry.color || '#15803d' }}
              />
              <span>{entry.name}</span>
            </span>
            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {typeof entry.value === 'number'
                ? Number.isInteger(entry.value)
                  ? entry.value
                  : entry.value.toFixed(1)
                : entry.value}
              {entry.unit || valueSuffix}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const AnalyticsChartsView: React.FC<AnalyticsChartsViewProps> = ({
  logs,
  reports,
  bins,
  profile,
  theme,
  isAdmin = false,
  onNavigate,
}) => {
  const [dateWindow, setDateWindow] = useState<DateWindow>('7d');
  const [selectedZone, setSelectedZone] = useState<string>('all');
  const [collectionLayout, setCollectionLayout] = useState<CollectionLayout>('stacked');
  const [trendMetric, setTrendMetric] = useState<TrendMetric>('segregation');
  const [blockChartMode, setBlockChartMode] = useState<BlockChartMode>('compliance');

  const isDark = theme === 'dark';
  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const axisTickColor = isDark ? '#94a3b8' : '#475569';

  const scopedLogs = useMemo(() => {
    const sortedAsc = [...logs].sort((a, b) => a.dateStr.localeCompare(b.dateStr));
    if (dateWindow === '7d') return sortedAsc.slice(-7);
    if (dateWindow === '14d') return sortedAsc.slice(-14);
    return sortedAsc;
  }, [logs, dateWindow]);

  const dailySeries = useMemo(() => {
    return scopedLogs.map((l) => {
      const wet = Number(l.wetKg) || 0;
      const dry = Number(l.dryKg) || 0;
      const sanitary = Number(l.sanitaryKg) || 0;
      const hazardous = Number(l.hazardousKg) || 0;
      const totalKg = Number((wet + dry + sanitary + hazardous).toFixed(1));
      return {
        date: String(l.dateStr || '').slice(5),
        fullDate: String(l.dateStr || ''),
        Wet: wet,
        Dry: dry,
        Sanitary: sanitary,
        Hazardous: hazardous,
        totalKg,
        segregationRate: Number(l.segregationRate) || 0,
        compostedKg: Number(l.compostedOnSiteKg) || 0,
        yieldKg: Number(l.compostYieldKg) || 0,
      };
    });
  }, [scopedLogs]);

  const blockMetrics = useMemo(() => {
    return CAMPUS_ZONES.map((zone) => {
      const zoneReports = reports.filter((r) => r.zone === zone.name);
      const zoneBins = bins.filter((b) => b.zone === zone.name);

      const openReports = zoneReports.filter(
        (r) =>
          r.status === 'reported' ||
          r.status === 'assigned' ||
          r.status === 'escalated'
      ).length;
      const escalatedCount = zoneReports.filter(
        (r) => r.status === 'escalated'
      ).length;
      const resolvedReports = zoneReports.filter(
        (r) => r.status === 'verified' || r.status === 'cleaned'
      ).length;

      const avgBinFill =
        zoneBins.length > 0
          ? Math.round(
              zoneBins.reduce((sum, b) => sum + b.fillLevel, 0) / zoneBins.length
            )
          : 0;
      const overflowCount = zoneBins.filter((b) => b.status === 'overflow').length;
      const nearlyFullCount = zoneBins.filter(
        (b) => b.status === 'nearly_full'
      ).length;

      const complianceScore = Math.max(
        0,
        Math.min(
          100,
          100 -
            openReports * 8 -
            escalatedCount * 10 -
            overflowCount * 14 -
            nearlyFullCount * 5
        )
      );

      const wetCount = zoneReports.filter((r) => r.wasteCategory === 'wet').length;
      const dryCount = zoneReports.filter((r) => r.wasteCategory === 'dry').length;
      const sanitaryCount = zoneReports.filter(
        (r) => r.wasteCategory === 'sanitary'
      ).length;
      const hazardousCount = zoneReports.filter(
        (r) => r.wasteCategory === 'hazardous'
      ).length;

      return {
        zoneId: zone.id,
        fullZone: zone.name,
        block: BLOCK_SHORT_LABELS[zone.name] || zone.name.slice(0, 14),
        complianceScore,
        avgBinFill,
        openReports,
        resolvedReports,
        totalReports: zoneReports.length,
        Wet: wetCount,
        Dry: dryCount,
        Sanitary: sanitaryCount,
        Hazardous: hazardousCount,
      };
    });
  }, [reports, bins]);

  const displayedBlocks = useMemo(() => {
    if (selectedZone === 'all') return blockMetrics;
    return blockMetrics.filter((b) => b.fullZone === selectedZone);
  }, [blockMetrics, selectedZone]);

  const kpis = useMemo(() => {
    const totalWet = dailySeries.reduce((s, d) => s + d.Wet, 0);
    const totalDry = dailySeries.reduce((s, d) => s + d.Dry, 0);
    const totalSanitary = dailySeries.reduce((s, d) => s + d.Sanitary, 0);
    const totalHazardous = dailySeries.reduce((s, d) => s + d.Hazardous, 0);
    const totalWasteKg = totalWet + totalDry + totalSanitary + totalHazardous;
    const avgDailyKg =
      dailySeries.length > 0 ? totalWasteKg / dailySeries.length : 0;

    const avgSegregation =
      dailySeries.length > 0
        ? dailySeries.reduce((s, d) => s + d.segregationRate, 0) /
          dailySeries.length
        : 0;

    const totalCompostedKg = dailySeries.reduce((s, d) => s + d.compostedKg, 0);
    const totalYieldKg = dailySeries.reduce((s, d) => s + d.yieldKg, 0);

    const avgBlockCompliance =
      displayedBlocks.length > 0
        ? Math.round(
            displayedBlocks.reduce((s, b) => s + b.complianceScore, 0) /
              displayedBlocks.length
          )
        : 100;

    const totalBlockReports = displayedBlocks.reduce(
      (s, b) => s + b.totalReports,
      0
    );
    const totalBlockResolved = displayedBlocks.reduce(
      (s, b) => s + b.resolvedReports,
      0
    );

    return {
      totalWet,
      totalDry,
      totalSanitary,
      totalHazardous,
      totalWasteKg,
      avgDailyKg,
      avgSegregation,
      totalCompostedKg,
      totalYieldKg,
      avgBlockCompliance,
      totalBlockReports,
      totalBlockResolved,
    };
  }, [dailySeries, displayedBlocks]);

  const streamShareData = useMemo(() => {
    if (kpis.totalWasteKg > 0) {
      return {
        source: 'logs' as const,
        unit: ' kg',
        items: (
          [
            { key: 'wet' as const, name: 'Wet (Green Bin)', value: Number(kpis.totalWet.toFixed(1)) },
            { key: 'dry' as const, name: 'Dry (Blue Bin)', value: Number(kpis.totalDry.toFixed(1)) },
            { key: 'sanitary' as const, name: 'Sanitary (Red Bin)', value: Number(kpis.totalSanitary.toFixed(1)) },
            { key: 'hazardous' as const, name: 'Hazardous (Black/Yellow)', value: Number(kpis.totalHazardous.toFixed(1)) },
          ]
        ).filter((i) => i.value > 0),
      };
    }

    const scopedReports =
      selectedZone === 'all'
        ? reports
        : reports.filter((r) => r.zone === selectedZone);
    const counts: Record<WasteCategory, number> = {
      wet: 0,
      dry: 0,
      sanitary: 0,
      hazardous: 0,
    };
    for (const r of scopedReports) {
      if (counts[r.wasteCategory] !== undefined) {
        counts[r.wasteCategory] += 1;
      }
    }
    return {
      source: 'reports' as const,
      unit: ' reports',
      items: (
        [
          { key: 'wet' as const, name: 'Wet (Green Bin)', value: counts.wet },
          { key: 'dry' as const, name: 'Dry (Blue Bin)', value: counts.dry },
          { key: 'sanitary' as const, name: 'Sanitary (Red Bin)', value: counts.sanitary },
          { key: 'hazardous' as const, name: 'Hazardous (Black/Yellow)', value: counts.hazardous },
        ]
      ).filter((i) => i.value > 0),
    };
  }, [kpis, reports, selectedZone]);

  function handleExportAnalyticsCsv() {
    const todayStr = new Date().toISOString().slice(0, 10);
    const headers = [
      'Block',
      'Compliance_Score_Pct',
      'Avg_Bin_Fill_Pct',
      'Open_Reports',
      'Resolved_Reports',
      'Total_Reports',
      'Wet_Reports',
      'Dry_Reports',
      'Sanitary_Reports',
      'Hazardous_Reports',
    ];
    const rows = blockMetrics.map((b) => [
      `"${b.fullZone.replace(/"/g, '""')}"`,
      b.complianceScore,
      b.avgBinFill,
      b.openReports,
      b.resolvedReports,
      b.totalReports,
      b.Wet,
      b.Dry,
      b.Sanitary,
      b.Hazardous,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sr-swachh-block-analytics-${todayStr}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* Header & Interactive Filters */}
      <header className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Waste Collection &amp; Compliance Charts
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Visualizing daily waste weights, segregation accuracy, and block-wise cleanliness across {COLLEGE_INFO.shortName} Khammam.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Date Window Filter */}
          <div
            role="group"
            aria-label="Date window filter"
            className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
          >
            {(
              [
                { id: '7d', label: '7 Days' },
                { id: '14d', label: '14 Days' },
                { id: 'all', label: 'All Logs' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDateWindow(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  dateWindow === opt.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* SCIT Block Filter */}
          <select
            aria-label="Filter by SCIT block"
            value={selectedZone}
            onChange={(e) => setSelectedZone(e.target.value)}
            className="px-3 py-2 min-h-[38px] text-xs font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
          >
            <option value="all">All SCIT Blocks ({CAMPUS_ZONES.length})</option>
            {CAMPUS_ZONES.map((z) => (
              <option key={z.id} value={z.name}>
                {BLOCK_SHORT_LABELS[z.name] || z.name} — {z.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportAnalyticsCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-medium text-white bg-slate-900 dark:bg-emerald-700 hover:bg-slate-800 dark:hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export Block CSV
          </button>
        </div>
      </header>

      {/* 4-Column KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Total Waste Collected
          </div>
          <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {kpis.totalWasteKg.toFixed(1)} kg
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
            {dailySeries.length > 0
              ? `${kpis.avgDailyKg.toFixed(1)} kg/day avg · ${dailySeries.length}d`
              : 'Awaiting daily log entries'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Avg Segregation Accuracy
          </div>
          <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {dailySeries.length > 0 ? `${kpis.avgSegregation.toFixed(1)}%` : '—'}
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
            SWM 2026 target: {SEGREGATION_TARGET_PCT}%
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            On-Site OWC Composted
          </div>
          <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {kpis.totalCompostedKg.toFixed(0)} kg
          </div>
          <div className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {kpis.totalYieldKg.toFixed(0)} kg compost harvested
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            SCIT Block Compliance
          </div>
          <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {kpis.avgBlockCompliance}%
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
            {kpis.totalBlockResolved}/{kpis.totalBlockReports} block tickets cleared
          </div>
        </div>
      </section>

      {/* Row 1: Daily Waste Collection BarChart + Segregation Compliance Trend */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Daily Waste Collection Metrics */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Daily Waste Collection by Stream (kg)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Daily Wet, Dry, Sanitary, and Hazardous weights recorded for {COLLEGE_INFO.shortName}
              </p>
            </div>

            <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg self-start sm:self-center shrink-0">
              <button
                type="button"
                onClick={() => setCollectionLayout('stacked')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  collectionLayout === 'stacked'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Stacked
              </button>
              <button
                type="button"
                onClick={() => setCollectionLayout('grouped')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  collectionLayout === 'grouped'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Grouped
              </button>
            </div>
          </div>

          {dailySeries.length === 0 ? (
            <div className="h-72 flex flex-col items-center justify-center text-center px-4 space-y-3">
              <BarChart3 className="w-8 h-8 text-slate-400" />
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                No daily waste weight logs recorded yet
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
                Once Admin or Housekeeping logs daily Wet, Dry, Sanitary, and Hazardous weights in the Daily Ledger, daily collection charts will plot here live.
              </p>
              {isAdmin && profile.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => onNavigate('account')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  Log First Collection Entry
                </button>
              )}
            </div>
          ) : (
            <div className="h-72 sm:h-80 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={260}>
                <BarChart
                  data={dailySeries}
                  margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: axisTickColor, fontSize: 11 }}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: axisTickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    unit=" kg"
                  />
                  <Tooltip content={<ChartTooltip valueSuffix=" kg" />} />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Bar
                    dataKey="Wet"
                    name="Wet (Green)"
                    stackId={collectionLayout === 'stacked' ? 'waste' : undefined}
                    fill={STREAM_COLORS.wet}
                    radius={collectionLayout === 'stacked' ? [0, 0, 0, 0] : [4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="Dry"
                    name="Dry (Blue)"
                    stackId={collectionLayout === 'stacked' ? 'waste' : undefined}
                    fill={STREAM_COLORS.dry}
                    radius={collectionLayout === 'stacked' ? [0, 0, 0, 0] : [4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="Sanitary"
                    name="Sanitary (Red)"
                    stackId={collectionLayout === 'stacked' ? 'waste' : undefined}
                    fill={STREAM_COLORS.sanitary}
                    radius={collectionLayout === 'stacked' ? [0, 0, 0, 0] : [4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="Hazardous"
                    name="Hazardous"
                    stackId={collectionLayout === 'stacked' ? 'waste' : undefined}
                    fill={STREAM_COLORS.hazardous}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Segregation Compliance & OWC Trend */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {trendMetric === 'segregation'
                  ? 'Segregation Compliance Trend'
                  : 'On-Site OWC Composting Trend'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {trendMetric === 'segregation'
                  ? `Daily accuracy vs ${SEGREGATION_TARGET_PCT}% SWM 2026 benchmark`
                  : 'Wet waste processed vs compost yield harvested (kg)'}
              </p>
            </div>

            <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg self-start sm:self-center shrink-0">
              <button
                type="button"
                onClick={() => setTrendMetric('segregation')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  trendMetric === 'segregation'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Compliance %
              </button>
              <button
                type="button"
                onClick={() => setTrendMetric('composting')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  trendMetric === 'composting'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                OWC kg
              </button>
            </div>
          </div>

          {dailySeries.length === 0 ? (
            <div className="h-72 flex flex-col items-center justify-center text-center px-4 space-y-2.5">
              <TrendingUp className="w-8 h-8 text-slate-400" />
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Compliance trend awaiting daily logs
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs">
                Daily segregation percentages and OWC composting yields chart here automatically as logs are saved.
              </p>
            </div>
          ) : (
            <div className="h-72 sm:h-80 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={260}>
                {trendMetric === 'segregation' ? (
                  <AreaChart
                    data={dailySeries}
                    margin={{ top: 12, right: 12, left: -16, bottom: 4 }}
                  >
                    <defs>
                      <linearGradient id="segGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#15803d" stopOpacity={0.32} />
                        <stop offset="95%" stopColor="#15803d" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fill: axisTickColor, fontSize: 11 }}
                      axisLine={{ stroke: gridStroke }}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fill: axisTickColor, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      unit="%"
                    />
                    <Tooltip content={<ChartTooltip valueSuffix="%" />} />
                    <ReferenceLine
                      y={SEGREGATION_TARGET_PCT}
                      stroke="#d97706"
                      strokeDasharray="4 4"
                      label={{
                        value: `Target ${SEGREGATION_TARGET_PCT}%`,
                        position: 'insideTopRight',
                        fill: '#d97706',
                        fontSize: 11,
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="segregationRate"
                      name="Segregation Rate"
                      stroke="#15803d"
                      strokeWidth={2.5}
                      fill="url(#segGradient)"
                      dot={{ r: 3.5, fill: '#15803d', strokeWidth: 0 }}
                      activeDot={{ r: 5 }}
                    />
                  </AreaChart>
                ) : (
                  <AreaChart
                    data={dailySeries}
                    margin={{ top: 12, right: 12, left: -12, bottom: 4 }}
                  >
                    <defs>
                      <linearGradient id="owcIntakeGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0284c7" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#0284c7" stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="owcYieldGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#15803d" stopOpacity={0.32} />
                        <stop offset="95%" stopColor="#15803d" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fill: axisTickColor, fontSize: 11 }}
                      axisLine={{ stroke: gridStroke }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: axisTickColor, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      unit=" kg"
                    />
                    <Tooltip content={<ChartTooltip valueSuffix=" kg" />} />
                    <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                    <Area
                      type="monotone"
                      dataKey="compostedKg"
                      name="Composted Intake"
                      stroke="#0284c7"
                      strokeWidth={2}
                      fill="url(#owcIntakeGrad)"
                    />
                    <Area
                      type="monotone"
                      dataKey="yieldKg"
                      name="Compost Yield"
                      stroke="#15803d"
                      strokeWidth={2.5}
                      fill="url(#owcYieldGrad)"
                    />
                  </AreaChart>
                )}
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Row 2: Compliance Across SCIT Blocks + Stream Share Breakdown */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Across SCIT Blocks BarChart */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Compliance &amp; Waste Trends Across SCIT Blocks
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {blockChartMode === 'compliance'
                  ? 'Live block compliance score (%) alongside smart bin fill levels (%)'
                  : 'Reported waste issues categorized by 4-bin stream across SCIT blocks'}
              </p>
            </div>

            <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg self-start sm:self-center shrink-0">
              <button
                type="button"
                onClick={() => setBlockChartMode('compliance')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  blockChartMode === 'compliance'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Compliance &amp; Bins
              </button>
              <button
                type="button"
                onClick={() => setBlockChartMode('categories')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  blockChartMode === 'categories'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Issues by Stream
              </button>
            </div>
          </div>

          <div className="h-72 sm:h-80 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={260}>
              {blockChartMode === 'compliance' ? (
                <BarChart
                  data={displayedBlocks}
                  margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="block"
                    tick={{ fill: axisTickColor, fontSize: 11 }}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fill: axisTickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    unit="%"
                  />
                  <Tooltip content={<ChartTooltip valueSuffix="%" />} />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <ReferenceLine
                    y={SEGREGATION_TARGET_PCT}
                    stroke="#d97706"
                    strokeDasharray="4 4"
                  />
                  <Bar
                    dataKey="complianceScore"
                    name="Compliance Score"
                    fill="#15803d"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="avgBinFill"
                    name="Bin Fill Level"
                    fill="#0284c7"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              ) : (
                <BarChart
                  data={displayedBlocks}
                  margin={{ top: 8, right: 12, left: -16, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="block"
                    tick={{ fill: axisTickColor, fontSize: 11 }}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: axisTickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<ChartTooltip valueSuffix=" issues" />} />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
                  <Bar dataKey="Wet" stackId="cat" fill={STREAM_COLORS.wet} />
                  <Bar dataKey="Dry" stackId="cat" fill={STREAM_COLORS.dry} />
                  <Bar dataKey="Sanitary" stackId="cat" fill={STREAM_COLORS.sanitary} />
                  <Bar
                    dataKey="Hazardous"
                    stackId="cat"
                    fill={STREAM_COLORS.hazardous}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        {/* 4-Stream Share Donut Chart */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between space-y-4">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              4-Bin Stream Distribution
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {streamShareData.source === 'logs'
                ? 'Share of collected kg across SWM 2026 waste streams'
                : 'Share of live campus reports across 4-bin waste streams'}
            </p>
          </div>

          {streamShareData.items.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center px-4 space-y-2.5">
              <FileCheck2 className="w-8 h-8 text-slate-400" />
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                No stream share data yet
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Submit a campus report or daily waste log to see the 4-bin distribution chart.
              </p>
            </div>
          ) : (
            <>
              <div className="h-56 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={200}>
                  <PieChart>
                    <Pie
                      data={streamShareData.items}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {streamShareData.items.map((item) => (
                        <Cell key={item.key} fill={STREAM_COLORS[item.key]} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={<ChartTooltip valueSuffix={streamShareData.unit} />}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-3 text-xs">
                {streamShareData.items.map((item) => {
                  const total = streamShareData.items.reduce(
                    (acc, x) => acc + x.value,
                    0
                  );
                  const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
                  return (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 truncate">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: CATEGORY_META[item.key].dotColor }}
                        />
                        <span className="truncate">{item.name}</span>
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                        {item.value}
                        {streamShareData.unit} ({pct}%)
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Block-Level Compliance Summary Table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              SCIT Block Cleanliness &amp; Bin Compliance Ledger
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Zone-by-zone summary of bin fill capacity, resolved tickets, and active issues
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('map')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap self-start sm:self-center"
          >
            <MapPin className="w-3.5 h-3.5" />
            Inspect Blocks on Campus Map
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400">
                <th className="py-2.5 px-4">SCIT Campus Block</th>
                <th className="py-2.5 px-4 text-right">Compliance</th>
                <th className="py-2.5 px-4 text-right">Bin Fill</th>
                <th className="py-2.5 px-4 text-right">Open Issues</th>
                <th className="py-2.5 px-4 text-right">Resolved</th>
                <th className="py-2.5 px-4 text-right">Total Reports</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs sm:text-sm">
              {displayedBlocks.map((b) => (
                <tr
                  key={b.zoneId}
                  className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                >
                  <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                    {b.fullZone}
                  </td>
                  <td
                    className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${
                      b.complianceScore >= 90
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : b.complianceScore >= 75
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {b.complianceScore}%
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {b.avgBinFill}%
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {b.openReports}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {b.resolvedReports}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {b.totalReports}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
