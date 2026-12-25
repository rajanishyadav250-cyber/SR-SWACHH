import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  APILoadingStatus,
  type MapCameraChangedEvent,
  type MapCameraProps,
} from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Crosshair,
  Download,
  ExternalLink,
  Filter,
  Flame,
  Loader2,
  MapPin,
  Navigation,
  QrCode,
  RefreshCw,
  Route as RouteIcon,
  ScanLine,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  buildSmartHousekeepingRoute,
  type SmartRouteStop,
} from '../utils/routeOptimizer.ts';
import { evaluateScitGeofence, formatDistance } from '../utils/geoUtils.ts';
import { findNearestCampusZone, formatCoordsLabel } from '../utils/geotagWatermark.ts';
import { RoutePlannerView } from './RoutePlannerView.tsx';
import {
  CAMPUS_ZONES,
  CATEGORY_META,
  COLLEGE_INFO,
  SCIT_CAMPUS_CENTER,
  type BinStation,
  type LanguageCode,
  type UserProfile,
  type WasteCategory,
  type WasteReport,
} from '../types.ts';
import { getStrings } from '../i18n.ts';
import { updateBinStatus } from '../services/firestoreService.ts';

const BIN_TYPE_FILTERS: { id: WasteCategory; label: string }[] = [
  { id: 'wet', label: 'Wet' },
  { id: 'dry', label: 'Dry' },
  { id: 'hazardous', label: 'Hazardous' },
  { id: 'sanitary', label: 'Sanitary' },
];

interface CampusMapViewProps {
  bins: BinStation[];
  reports: WasteReport[];
  profile: UserProfile;
  quotaExceeded: boolean;
  onReportZone: (zoneName: string) => void;
  onOpenScannerModal?: () => void;
  onNavigateReports?: () => void;
  readOnly?: boolean;
  lang?: LanguageCode;
}

const MAPS_API_KEY = (import.meta.env?.VITE_GOOGLE_MAPS_API_KEY as string) || '';

class MapCanvasErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    console.warn('Google Map fallback triggered:', error.message);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function CollegeCenterMarker() {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(false);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={SCIT_CAMPUS_CENTER}
        title={`${COLLEGE_INFO.fullName} (${COLLEGE_INFO.coordinatesLabel})`}
        onClick={() => setOpen(true)}
      >
        <Pin
          background="#0F172A"
          borderColor="#FFFFFF"
          glyphColor="#FFFFFF"
          scale={1.25}
        />
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={280}
          onCloseClick={() => setOpen(false)}
        >
          <div className="p-1 space-y-1 text-slate-900">
            <div className="font-semibold text-sm">{COLLEGE_INFO.fullName}</div>
            <div className="text-xs text-slate-600">{COLLEGE_INFO.status}</div>
            <div className="text-xs text-slate-600">{COLLEGE_INFO.address}</div>
            <div className="text-xs font-mono text-emerald-700 pt-0.5">
              {COLLEGE_INFO.coordinatesLabel}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function BinMarker({
  bin,
  onSelect,
}: {
  bin: BinStation;
  onSelect: (bin: BinStation) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(false);

  const pinColor =
    bin.status === 'overflow'
      ? '#DC2626'
      : bin.status === 'nearly_full'
        ? '#D97706'
        : '#15803D';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: bin.lat, lng: bin.lng }}
        title={bin.name}
        onClick={() => {
          setOpen(true);
          onSelect(bin);
        }}
      >
        <Pin
          background={pinColor}
          borderColor="#FFFFFF"
          glyphColor="#FFFFFF"
          scale={1.1}
        />
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={240}
          onCloseClick={() => setOpen(false)}
        >
          <div className="p-1 space-y-1 text-slate-900">
            <div className="font-semibold text-sm">{bin.name}</div>
            <div className="text-xs text-slate-600">{bin.zone}</div>
            <div className="text-xs font-mono tabular-nums pt-1">
              Fill: {bin.fillLevel}% · {bin.status.replace('_', ' ')}
            </div>
            <div className="text-[11px] text-slate-500">
              Streams: {bin.categories.map((c) => (CATEGORY_META[c] || CATEGORY_META.dry).binColor).join(', ')}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function ReportMarker({ report }: { report: WasteReport }) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(false);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: report.lat, lng: report.lng }}
        title={report.title}
        onClick={() => setOpen(true)}
      >
        <div
          className="w-5 h-5 rounded-full border-2 border-white shadow-sm flex items-center justify-center text-[10px] font-bold text-white"
          style={{
            backgroundColor:
              report.status === 'verified' ? '#16A34A' : '#E11D48',
          }}
        >
          !
        </div>
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={260}
          onCloseClick={() => setOpen(false)}
        >
          <div className="p-1 space-y-1.5 text-slate-900">
            <div className="font-semibold text-sm">{report.title}</div>
            <div className="text-xs text-slate-600">
              {(CATEGORY_META[report.wasteCategory] || CATEGORY_META.dry).label} · {report.status}
            </div>
            <div className="text-xs text-slate-700">
              {report.zone} · By {report.reporterName}
            </div>
            <div className="text-[11px] font-mono text-emerald-800">
              Reporter: {formatCoordsLabel(report.lat, report.lng)}
            </div>
            <div className="flex items-center gap-3 pt-0.5 text-xs font-semibold">
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${report.lat},${report.lng}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-700 hover:underline"
              >
                Open Pin
              </a>
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${report.lat},${report.lng}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sky-700 hover:underline"
              >
                Directions
              </a>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface ReporterLiveLocation {
  lat: number;
  lng: number;
  accuracyMeters: number | null;
  distanceMeters: number;
  insideCampus: boolean;
  nearestZone: string;
}

function ReporterCurrentLocationMarker({
  location,
}: {
  location: ReporterLiveLocation;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(true);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: location.lat, lng: location.lng }}
        title="Reporter Current Location"
        onClick={() => setOpen(true)}
      >
        <div className="relative flex items-center justify-center w-6 h-6">
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-sky-500/30 animate-ping"
          />
          <span className="relative w-4 h-4 rounded-full bg-sky-600 border-2 border-white shadow-md" />
        </div>
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={250}
          onCloseClick={() => setOpen(false)}
        >
          <div className="p-1 space-y-1 text-slate-900">
            <div className="font-semibold text-sm text-sky-900">
              Your Current Location
            </div>
            <div className="text-xs font-mono text-slate-700">
              {formatCoordsLabel(location.lat, location.lng)}
              {location.accuracyMeters !== null ? ` (±${location.accuracyMeters}m)` : ''}
            </div>
            <div className="text-xs text-slate-600">
              {location.insideCampus ? 'Inside SCITR 300m zone' : 'Outside 300m campus zone'} ·{' '}
              {formatDistance(location.distanceMeters)} from center
            </div>
            <div className="text-xs text-slate-700">
              Nearest: {location.nearestZone}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface MapsPolylineInstance {
  setMap: (map: unknown) => void;
}

interface WindowWithGoogleMaps {
  google?: {
    maps?: {
      Polyline?: new (opts: Record<string, unknown>) => MapsPolylineInstance;
    };
  };
}

function SmartRoutePolyline({ stops }: { stops: SmartRouteStop[] }) {
  const map = useMap();

  useEffect(() => {
    const gMaps = (window as unknown as WindowWithGoogleMaps).google?.maps;
    if (!map || stops.length === 0 || !gMaps?.Polyline) {
      return;
    }

    const path = [
      SCIT_CAMPUS_CENTER,
      ...stops.map((s) => ({ lat: s.lat, lng: s.lng })),
    ];

    const polyline = new gMaps.Polyline({
      path,
      geodesic: true,
      strokeColor: '#047857',
      strokeOpacity: 0.9,
      strokeWeight: 4,
    });
    polyline.setMap(map);

    return () => {
      polyline.setMap(null);
    };
  }, [map, stops]);

  return (
    <>
      {stops.map((stop) => (
        <AdvancedMarker
          key={`stop-${stop.zoneId}`}
          position={{ lat: stop.lat, lng: stop.lng }}
          title={`Stop ${stop.stopNumber}: ${stop.zoneName} (${stop.reports.length} issues)`}
        >
          <div className="w-6 h-6 rounded-full bg-emerald-700 border-2 border-white shadow-md flex items-center justify-center text-[11px] font-bold font-mono tabular-nums text-white">
            {stop.stopNumber}
          </div>
        </AdvancedMarker>
      ))}
    </>
  );
}

function MapCanvasInner({
  bins,
  reports,
  selectedBin,
  recenterSignal,
  reporterLocation,
  focusReporterSignal,
  showSmartRoute,
  routeStops,
  onSelectBin,
}: {
  bins: BinStation[];
  reports: WasteReport[];
  selectedBin: BinStation | null;
  recenterSignal: number;
  reporterLocation: ReporterLiveLocation | null;
  focusReporterSignal: number;
  showSmartRoute: boolean;
  routeStops: SmartRouteStop[];
  onSelectBin: (bin: BinStation) => void;
}) {
  const status = useApiLoadingStatus();
  const [cameraProps, setCameraProps] = useState<MapCameraProps>({
    center: SCIT_CAMPUS_CENTER,
    zoom: 17,
  });

  useEffect(() => {
    if (selectedBin) {
      setCameraProps((prev) => ({
        ...prev,
        center: { lat: selectedBin.lat, lng: selectedBin.lng },
        zoom: 18,
      }));
    }
  }, [selectedBin]);

  useEffect(() => {
    if (recenterSignal > 0) {
      setCameraProps({
        center: SCIT_CAMPUS_CENTER,
        zoom: 17,
      });
    }
  }, [recenterSignal]);

  useEffect(() => {
    if (focusReporterSignal > 0 && reporterLocation) {
      setCameraProps({
        center: { lat: reporterLocation.lat, lng: reporterLocation.lng },
        zoom: 18,
      });
    }
  }, [focusReporterSignal, reporterLocation]);

  const handleCameraChanged = useCallback((ev: MapCameraChangedEvent) => {
    setCameraProps(ev.detail);
  }, []);

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="h-[340px] sm:h-[500px] w-full bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col items-center justify-center p-6 text-center space-y-2">
        <MapPin className="w-6 h-6 text-slate-400" />
        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
          Map tiles temporarily unavailable
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
          {COLLEGE_INFO.fullName}, {COLLEGE_INFO.locationShort} ({COLLEGE_INFO.coordinatesLabel}). Use the station directory on the right to inspect fill levels or log a zone report.
        </p>
      </div>
    );
  }

  return (
    <div className="h-[340px] sm:h-[500px] w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
      <GoogleMap
        {...cameraProps}
        mapId="DEMO_MAP_ID"
        gestureHandling="greedy"
        onCameraChanged={handleCameraChanged}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100%' }}
      >
        <CollegeCenterMarker />
        {reporterLocation && (
          <ReporterCurrentLocationMarker location={reporterLocation} />
        )}
        {bins.map((bin) => (
          <BinMarker key={bin.id} bin={bin} onSelect={onSelectBin} />
        ))}
        {reports
          .filter((r) => r.status !== 'verified')
          .slice(0, 20)
          .map((report) => (
            <ReportMarker key={report.id} report={report} />
          ))}
        {showSmartRoute && <SmartRoutePolyline stops={routeStops} />}
      </GoogleMap>
    </div>
  );
}

export const CampusMapView: React.FC<CampusMapViewProps> = ({
  bins,
  reports,
  profile,
  quotaExceeded,
  onReportZone,
  onOpenScannerModal,
  onNavigateReports,
  readOnly = false,
  lang = 'en',
}) => {
  const strings = getStrings(lang);
  const [mapMode, setMapMode] = useState<'map' | 'heatmap' | 'qr' | 'route'>('map');
  const [selectedBin, setSelectedBin] = useState<BinStation | null>(null);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [reporterLocation, setReporterLocation] = useState<ReporterLiveLocation | null>(null);
  const [focusReporterSignal, setFocusReporterSignal] = useState(0);
  const [locatingReporter, setLocatingReporter] = useState(false);
  const [reporterLocationError, setReporterLocationError] = useState('');
  const [showSmartRoute, setShowSmartRoute] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [mapActionError, setMapActionError] = useState('');
  const [mapLoadFailed, setMapLoadFailed] = useState(false);
  const [visibleBinTypes, setVisibleBinTypes] = useState<Record<WasteCategory, boolean>>({
    wet: true,
    dry: true,
    hazardous: true,
    sanitary: true,
  });
  const routePlan = useMemo(() => buildSmartHousekeepingRoute(reports), [reports]);
  const showStaffRouteToggle = profile.role === 'admin' || readOnly;

  function handleLocateReporter() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setReporterLocationError('Geolocation is not supported on this device.');
      return;
    }
    setLocatingReporter(true);
    setReporterLocationError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const accuracyMeters = Number.isFinite(pos.coords.accuracy)
          ? Math.round(pos.coords.accuracy)
          : null;
        const fence = evaluateScitGeofence(lat, lng);
        const nearest = findNearestCampusZone(lat, lng);
        setReporterLocation({
          lat,
          lng,
          accuracyMeters,
          distanceMeters: fence.distanceMeters,
          insideCampus: fence.insideCampus,
          nearestZone: nearest.zoneName,
        });
        setSelectedBin(null);
        setFocusReporterSignal((s) => s + 1);
        setLocatingReporter(false);
      },
      (err) => {
        setLocatingReporter(false);
        setReporterLocationError(
          err.code === err.PERMISSION_DENIED
            ? 'Allow location access in your browser to show your current spot.'
            : 'Unable to lock your current GPS location right now.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  }

  const zoneHeatData = useMemo(() => {
    return CAMPUS_ZONES.map((zone) => {
      const zoneReports = reports.filter((r) => r.zone === zone.name);
      const openCount = zoneReports.filter((r) => r.status !== 'verified').length;
      const escalatedCount = zoneReports.filter((r) => r.status === 'escalated').length;
      const overflowBins = bins.filter(
        (b) => b.zone === zone.name && b.status === 'overflow'
      ).length;
      const cleanlinessPct = Math.max(
        35,
        100 - openCount * 12 - escalatedCount * 10 - overflowBins * 8
      );
      const level: 'clean' | 'watch' | 'hotspot' =
        cleanlinessPct >= 85 ? 'clean' : cleanlinessPct >= 65 ? 'watch' : 'hotspot';
      return {
        ...zone,
        totalCount: zoneReports.length,
        openCount,
        escalatedCount,
        cleanlinessPct,
        level,
      };
    });
  }, [reports, bins]);

  const filteredBins = useMemo(
    () => bins.filter((bin) => bin.categories.some((cat) => visibleBinTypes[cat])),
    [bins, visibleBinTypes]
  );

  const allTypesVisible = BIN_TYPE_FILTERS.every((t) => visibleBinTypes[t.id]);

  useEffect(() => {
    if (selectedBin && !filteredBins.some((b) => b.id === selectedBin.id)) {
      setSelectedBin(null);
    }
  }, [filteredBins, selectedBin]);

  function toggleBinType(cat: WasteCategory) {
    setVisibleBinTypes((prev) => ({
      ...prev,
      [cat]: !prev[cat],
    }));
  }

  function showAllBinTypes() {
    setVisibleBinTypes({
      wet: true,
      dry: true,
      hazardous: true,
      sanitary: true,
    });
  }

  async function handleFlagOverflow(bin: BinStation) {
    setBusyId(bin.id);
    setMapActionError('');
    try {
      await updateBinStatus({
        bin,
        fillLevel: 95,
        status: 'overflow',
      });
    } catch (err) {
      setMapActionError(
        err instanceof Error ? err.message : 'Unable to flag bin overflow.'
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkEmptied(bin: BinStation) {
    setBusyId(bin.id);
    setMapActionError('');
    try {
      await updateBinStatus({
        bin,
        fillLevel: 10,
        status: 'normal',
        markEmptied: true,
      });
    } catch (err) {
      setMapActionError(
        err instanceof Error ? err.message : 'Unable to mark bin emptied.'
      );
    } finally {
      setBusyId(null);
    }
  }

  const [copiedQrId, setCopiedQrId] = useState<string | null>(null);

  function handleCopyQrUrl(zoneId: string, qrUrl: string) {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(qrUrl).catch(() => {
        // Ignore iframe clipboard permission rejections
      });
    }
    setCopiedQrId(zoneId);
    setTimeout(() => setCopiedQrId((prev) => (prev === zoneId ? null : prev)), 2500);
  }

  function handleDownloadQr(zoneId: string, zoneName: string) {
    const svg = document.getElementById(`qr-svg-${zoneId}`);
    if (!svg) return;
    const serialized = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sr-swachh-qr-${zoneName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Campus Bin Location Map
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            {COLLEGE_INFO.fullName}, {COLLEGE_INFO.locationShort} · Filter stations by bin type below
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300 shrink-0 max-w-full">
          <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg overflow-x-auto no-scrollbar max-w-full">
            <button
              type="button"
              onClick={() => setMapMode('map')}
              className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mapMode === 'map'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {strings.binMapMode}
            </button>
            <button
              type="button"
              onClick={() => setMapMode('heatmap')}
              className={`min-h-[36px] inline-flex items-center gap-1 px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mapMode === 'heatmap'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Flame className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              {strings.heatmapMode}
            </button>
            <button
              type="button"
              onClick={() => setMapMode('qr')}
              className={`min-h-[36px] inline-flex items-center gap-1 px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mapMode === 'qr'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <QrCode className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              {strings.qrSmartReport}
            </button>
            {showStaffRouteToggle && (
              <button
                type="button"
                onClick={() => setMapMode('route')}
                className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  mapMode === 'route'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {strings.cleanupRouteMode} ({routePlan.totalOpenIssues})
              </button>
            )}
          </div>
          {!showStaffRouteToggle && onOpenScannerModal && (
            <button
              type="button"
              onClick={onOpenScannerModal}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <ScanLine className="w-3.5 h-3.5" />
              {strings.aiScanItem}
            </button>
          )}
          {mapMode === 'map' && routePlan.orderedStops.length > 0 && (
            <button
              type="button"
              onClick={() => setShowSmartRoute((prev) => !prev)}
              className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                showSmartRoute
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <RouteIcon className="w-3.5 h-3.5" />
              {showSmartRoute
                ? `Hide Route (${formatDistance(routePlan.totalDistanceMeters)})`
                : 'Show Smart Route'}
            </button>
          )}
          {mapMode === 'map' && (
            <button
              type="button"
              disabled={locatingReporter}
              onClick={handleLocateReporter}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/60 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {locatingReporter ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Navigation className="w-3.5 h-3.5" />
              )}
              My Location
            </button>
          )}
          {mapMode === 'map' && (
            <button
              type="button"
              onClick={() => {
                setSelectedBin(null);
                setRecenterSignal((s) => s + 1);
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Crosshair className="w-3.5 h-3.5" />
              Center Campus
            </button>
          )}
        </div>
      </div>

      {mapMode === 'route' && showStaffRouteToggle ? (
        <RoutePlannerView
          reports={reports}
          profile={profile}
          onNavigateReports={onNavigateReports}
          readOnly={readOnly}
        />
      ) : mapMode === 'heatmap' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                SCITR Cleanliness Heatmap (Hotspot Detector)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Live zone cleanliness scores based on open issues, escalations, and overflowing bins
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
              <span className="text-emerald-700 dark:text-emerald-400 font-medium">85%+ Clean</span>
              <span className="text-amber-700 dark:text-amber-400 font-medium">65–84% Watch</span>
              <span className="text-rose-700 dark:text-rose-400 font-medium">&lt;65% Hotspot</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {zoneHeatData.map((z) => {
              const barColor =
                z.level === 'clean'
                  ? 'bg-emerald-600'
                  : z.level === 'watch'
                    ? 'bg-amber-500'
                    : 'bg-rose-600';
              const surface =
                z.level === 'clean'
                  ? 'bg-emerald-50/50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800'
                  : z.level === 'watch'
                    ? 'bg-amber-50/50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800'
                    : 'bg-rose-50/60 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800';
              return (
                <div
                  key={z.id}
                  className={`rounded-xl border p-4 space-y-3 ${surface}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {z.name}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
                        {z.openCount} open · {z.escalatedCount} escalated · {z.totalCount} total
                      </div>
                    </div>
                    <span className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                      {z.cleanlinessPct}%
                    </span>
                  </div>
                  <div className="h-2 w-full bg-white/80 dark:bg-slate-900 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700">
                    <div
                      className={`h-full rounded-full ${barColor}`}
                      style={{ width: `${z.cleanlinessPct}%` }}
                    />
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => onReportZone(z.name)}
                      className="min-h-[36px] text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:underline"
                    >
                      Report issue in this zone
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : mapMode === 'qr' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              QR Smart Reporting — SCITR Campus Posters
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Students, faculty, and staff can scan any block&apos;s QR code with their phone camera to open a Direct Report for that spot (sign in with College ID and live GPS within 300m of SCITR campus required).
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {CAMPUS_ZONES.map((z) => {
              const qrUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/?zone=${encodeURIComponent(z.name)}`;
              const isCopied = copiedQrId === z.id;
              return (
                <div
                  key={z.id}
                  className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 bg-slate-50/50 dark:bg-slate-950/60 flex flex-col items-center text-center gap-3"
                >
                  {/* Keep crisp white quiet zone for reliable phone camera QR scanning in dark mode */}
                  <div className="bg-white p-3 rounded-lg border border-slate-200">
                    <QRCodeSVG
                      id={`qr-svg-${z.id}`}
                      value={qrUrl}
                      size={120}
                      level="M"
                      includeMargin
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {z.name}
                    </div>
                    <div className="text-[11px] font-mono text-emerald-800 dark:text-emerald-400">
                      Scan to Report · College ID + 300m GPS
                    </div>
                  </div>
                  <div className="w-full grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyQrUrl(z.id, qrUrl)}
                      className="min-h-[40px] inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {isCopied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {isCopied ? 'Copied' : 'Copy Link'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadQr(z.id, z.name)}
                      className="min-h-[40px] inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download QR
                    </button>
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => onReportZone(z.name)}
                      className="w-full min-h-[42px] py-2 px-3 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
                    >
                      Open Direct Report for Place
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <>

      {/* Bin Type Visibility Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 shrink-0">
          <Filter className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
          <span>Filter Bin Types</span>
          <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            ({filteredBins.length}/{bins.length} stations)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {BIN_TYPE_FILTERS.map((typeItem) => {
            const active = visibleBinTypes[typeItem.id];
            const meta = CATEGORY_META[typeItem.id];
            const count = bins.filter((b) =>
              b.categories.includes(typeItem.id)
            ).length;
            return (
              <button
                key={typeItem.id}
                type="button"
                aria-pressed={active}
                onClick={() => toggleBinType(typeItem.id)}
                className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  active
                    ? `${meta.badgeBg} ${meta.badgeText} shadow-xs`
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 transition-opacity"
                  style={{
                    backgroundColor: meta.dotColor,
                    opacity: active ? 1 : 0.35,
                  }}
                  aria-hidden="true"
                />
                <span>{typeItem.label}</span>
                <span className="font-mono text-[11px] opacity-75 tabular-nums">
                  {count}
                </span>
              </button>
            );
          })}

          {!allTypesVisible && (
            <button
              type="button"
              onClick={showAllBinTypes}
              className="min-h-[38px] px-2.5 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300 hover:text-emerald-950 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 rounded-lg transition-colors whitespace-nowrap"
            >
              Show All
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-3">
          {(reporterLocation || reporterLocationError) && (
            <div className="bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              {reporterLocation ? (
                <>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-800 dark:text-slate-200 min-w-0">
                    <Navigation className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400 shrink-0" />
                    <span className="font-semibold">Your Current Location:</span>
                    <span className="font-mono tabular-nums">
                      {formatCoordsLabel(reporterLocation.lat, reporterLocation.lng)}
                      {reporterLocation.accuracyMeters !== null
                        ? ` (±${reporterLocation.accuracyMeters}m)`
                        : ''}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      · {formatDistance(reporterLocation.distanceMeters)} from SCITR · Nearest: {reporterLocation.nearestZone}
                    </span>
                  </div>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${reporterLocation.lat},${reporterLocation.lng}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-sky-800 dark:text-sky-300 hover:underline whitespace-nowrap shrink-0"
                  >
                    Open in Google Maps
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </>
              ) : (
                <span className="text-rose-700 dark:text-rose-300">
                  {reporterLocationError}
                </span>
              )}
            </div>
          )}

          {MAPS_API_KEY && !quotaExceeded && !mapLoadFailed ? (
            <MapCanvasErrorBoundary
              fallback={
                <div className="h-[340px] sm:h-[500px] w-full bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col items-center justify-center p-6 text-center space-y-2">
                  <MapPin className="w-6 h-6 text-slate-500 dark:text-slate-400" />
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    Interactive map temporarily unavailable — directory active
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
                    {COLLEGE_INFO.fullName} ({COLLEGE_INFO.coordinatesLabel}). All bin GPS coordinates, fill levels, and zone reporting actions remain available in the station panel.
                  </p>
                </div>
              }
            >
              <APIProvider
                apiKey={MAPS_API_KEY}
                libraries={['marker']}
                onError={() => setMapLoadFailed(true)}
              >
                <MapCanvasInner
                  bins={filteredBins}
                  reports={reports}
                  selectedBin={selectedBin}
                  recenterSignal={recenterSignal}
                  reporterLocation={reporterLocation}
                  focusReporterSignal={focusReporterSignal}
                  showSmartRoute={showSmartRoute}
                  routeStops={routePlan.orderedStops}
                  onSelectBin={setSelectedBin}
                />
              </APIProvider>
            </MapCanvasErrorBoundary>
          ) : (
            <div className="h-[340px] sm:h-[500px] w-full bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col items-center justify-center p-6 text-center space-y-2">
              <MapPin className="w-6 h-6 text-slate-500 dark:text-slate-400" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Interactive map offline — directory active
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
                {COLLEGE_INFO.fullName} ({COLLEGE_INFO.coordinatesLabel}). All bin GPS coordinates, fill levels, and zone reporting actions remain available in the station panel.
              </p>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
          <div className="px-4 py-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Smart Bin Stations ({filteredBins.length}
              {!allTypesVisible ? ` of ${bins.length}` : ''})
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {filteredBins.filter((b) => b.status === 'overflow' || b.status === 'nearly_full').length} needing attention
            </span>
          </div>

          {mapActionError && (
            <div className="px-4 py-2.5 bg-rose-50 dark:bg-rose-950/50 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
              <span>{mapActionError}</span>
              <button
                type="button"
                onClick={() => setMapActionError('')}
                className="font-semibold text-rose-800 dark:text-rose-300 shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {bins.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
              No bin stations registered yet. Campus Admins can initialize baseline stations from the Compliance Console.
            </div>
          ) : filteredBins.length === 0 ? (
            <div className="p-6 text-center space-y-3">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No bin stations match the selected bin type filters.
              </p>
              <button
                type="button"
                onClick={showAllBinTypes}
                className="min-h-[40px] inline-flex items-center justify-center px-3.5 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 rounded-lg transition-colors"
              >
                Show All Bin Types
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[452px] overflow-y-auto">
              {filteredBins.map((bin) => {
                const isSelected = selectedBin?.id === bin.id;
                const statusLabel =
                  bin.status === 'overflow'
                    ? 'Overflow'
                    : bin.status === 'nearly_full'
                      ? 'Nearly Full'
                      : bin.status === 'maintenance'
                        ? 'Maintenance'
                        : 'Normal';
                const statusColor =
                  bin.status === 'overflow'
                    ? 'text-rose-700 dark:text-rose-400'
                    : bin.status === 'nearly_full'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400';

                return (
                  <div
                    key={bin.id}
                    onClick={() => setSelectedBin(bin)}
                    className={`p-4 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-slate-50 dark:bg-slate-800/70'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {bin.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {bin.zone} · <span className={statusColor}>{statusLabel}</span>
                        </div>
                      </div>
                      <span className="text-sm font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200 shrink-0">
                        {bin.fillLevel}%
                      </span>
                    </div>

                    {/* Fill Progress Bar */}
                    <div className="mt-2.5 h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${bin.fillLevel}%`,
                          backgroundColor:
                            bin.fillLevel >= 85
                              ? '#DC2626'
                              : bin.fillLevel >= 70
                                ? '#D97706'
                                : '#16A34A',
                        }}
                      />
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        {bin.categories
                          .map((c) => (CATEGORY_META[c] || CATEGORY_META.dry).binColor.replace(' Bin', ''))
                          .join(' / ')}
                      </span>
                      {!readOnly && (
                        <div
                          className="flex items-center gap-3 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => onReportZone(bin.zone)}
                            className="py-1 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white font-medium underline-offset-2 hover:underline whitespace-nowrap"
                          >
                            Report
                          </button>
                          {bin.status !== 'overflow' && (
                            <button
                              type="button"
                              disabled={busyId === bin.id}
                              onClick={() => handleFlagOverflow(bin)}
                              className="py-1 inline-flex items-center gap-1 text-rose-700 dark:text-rose-400 hover:text-rose-800 font-medium whitespace-nowrap"
                            >
                              <AlertCircle className="w-3.5 h-3.5" />
                              Flag Full
                            </button>
                          )}
                          {profile.role === 'admin' && bin.fillLevel > 15 && (
                            <button
                              type="button"
                              disabled={busyId === bin.id}
                              onClick={() => handleMarkEmptied(bin)}
                              className="py-1 inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 font-medium whitespace-nowrap"
                            >
                              {busyId === bin.id ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              Emptied
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
        </>
      )}
    </div>
  );
};
