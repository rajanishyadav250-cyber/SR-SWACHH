import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  ExternalLink,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  Navigation,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Timer,
  X,
} from 'lucide-react';
import {
  CAMPUS_ZONES,
  CATEGORY_META,
  SCIT_CAMPUS_CENTER,
  type CaptureMeta,
  type LanguageCode,
  type ReportSeverity,
  type UserProfile,
  type WasteAnalysisResult,
  type WasteCategory,
} from '../types.ts';
import { getStrings } from '../i18n.ts';
import {
  createWasteReport,
  getAuthFetchHeaders,
} from '../services/firestoreService.ts';
import {
  evaluateScitGeofence,
  formatDistance,
  SCIT_GEOFENCE_RADIUS_METERS,
} from '../utils/geoUtils.ts';
import {
  findNearestCampusZone,
  formatCoordsLabel,
  renderGeotaggedPhoto,
} from '../utils/geotagWatermark.ts';

interface QuickReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: UserProfile | null;
  initialZone?: string;
  isQrDirect?: boolean;
  lang?: LanguageCode;
  onSuccess: (message: string) => void;
}

const FLOOR_OPTIONS = [
  'Ground Floor',
  '1st Floor',
  '2nd Floor',
  '3rd Floor',
  'Outdoor Grounds',
];

const QUICK_CATEGORY_LABELS: Record<WasteCategory, string> = {
  wet: 'Wet',
  dry: 'Dry',
  sanitary: 'Sanitary',
  hazardous: 'E-Waste',
};

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface RawCapturedFrame {
  canvas: HTMLCanvasElement;
  capturedAtIso: string;
  captureSource: 'live_camera' | 'device_camera_fallback';
}

export const QuickReportModal: React.FC<QuickReportModalProps> = ({
  isOpen,
  onClose,
  profile,
  initialZone,
  isQrDirect = false,
  lang = 'en',
  onSuccess,
}) => {
  const strings = getStrings(lang);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);
  const rawFrameRef = useRef<RawCapturedFrame | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const startedAtRef = useRef<number>(0);
  const userTouchedCategoryRef = useRef(false);
  const userTouchedTitleRef = useRef(false);
  const userTouchedZoneRef = useRef(false);
  const userTouchedDescRef = useRef(false);
  const zoneRef = useRef(initialZone || CAMPUS_ZONES[0].name);
  const isEmergencyRef = useRef(false);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [shutterFlash, setShutterFlash] = useState(false);

  const [zone, setZone] = useState(initialZone || CAMPUS_ZONES[0].name);
  const [blockFloor, setBlockFloor] = useState(FLOOR_OPTIONS[0]);
  const [isEmergency, setIsEmergency] = useState(false);

  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [gpsAccuracyMeters, setGpsAccuracyMeters] = useState<number | null>(null);
  const [gpsSource, setGpsSource] = useState<'detecting' | 'gps' | 'unavailable'>('detecting');
  const [gpsErrorReason, setGpsErrorReason] = useState<
    'denied' | 'unavailable' | 'timeout' | 'unsupported' | null
  >(null);

  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [capturedAtIso, setCapturedAtIso] = useState('');
  const [captureSource, setCaptureSource] = useState<'live_camera' | 'device_camera_fallback'>(
    'live_camera'
  );
  const [analyzing, setAnalyzing] = useState(false);
  const [aiResult, setAiResult] = useState<WasteAnalysisResult | null>(null);
  const [aiNote, setAiNote] = useState('');

  const [wasteCategory, setWasteCategory] = useState<WasteCategory>('dry');
  const [severity, setSeverity] = useState<ReportSeverity>('medium');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [showDetails, setShowDetails] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const geofence =
    lat !== null && lng !== null ? evaluateScitGeofence(lat, lng) : null;
  const geofenceAllowed = gpsSource === 'gps' && Boolean(geofence?.insideCampus);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const stopGpsWatch = useCallback(() => {
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const restampFromRawFrame = useCallback(
    (
      nextZone: string,
      nextLat: number | null,
      nextLng: number | null,
      nextAcc: number | null
    ) => {
      const raw = rawFrameRef.current;
      if (!raw) return;
      const evalGeo =
        nextLat !== null && nextLng !== null
          ? evaluateScitGeofence(nextLat, nextLng)
          : null;
      try {
        const stamped = renderGeotaggedPhoto(
          raw.canvas,
          raw.canvas.width,
          raw.canvas.height,
          {
            zone: nextZone,
            lat: nextLat,
            lng: nextLng,
            accuracyMeters: nextAcc,
            distanceMeters: evalGeo ? evalGeo.distanceMeters : null,
            insideCampus: Boolean(evalGeo?.insideCampus),
            capturedAtIso: raw.capturedAtIso,
          }
        );
        setPhotoDataUrl(stamped.dataUrl);
      } catch {
        // Keep existing preview if re-stamp fails
      }
    },
    []
  );

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setCameraError('');
      setCameraStarting(true);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraStarting(false);
        setCameraError(
          'Live browser camera is unavailable. Tap Phone Camera below to snap a geotagged photo.'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (
          msg.toLowerCase().includes('permission') ||
          msg.toLowerCase().includes('denied')
        ) {
          setCameraError(
            'Camera permission denied. Allow camera access or tap Phone Camera below.'
          );
        } else {
          setCameraError(
            'No live webcam detected. Tap Phone Camera below to capture waste directly.'
          );
        }
      } finally {
        setCameraStarting(false);
      }
    },
    [stopStream]
  );

  const startGpsTracking = useCallback(() => {
    stopGpsWatch();
    if (!('geolocation' in navigator)) {
      setGpsSource('unavailable');
      setGpsErrorReason('unsupported');
      return;
    }

    setGpsSource('detecting');
    setGpsErrorReason(null);

    const handlePos = (pos: GeolocationPosition) => {
      const nextLat = Number(pos.coords.latitude.toFixed(6));
      const nextLng = Number(pos.coords.longitude.toFixed(6));
      const nextAcc =
        typeof pos.coords.accuracy === 'number' && Number.isFinite(pos.coords.accuracy)
          ? Math.round(pos.coords.accuracy)
          : null;

      setLat(nextLat);
      setLng(nextLng);
      setGpsAccuracyMeters(nextAcc);
      setGpsSource('gps');
      setGpsErrorReason(null);

      let chosenZone = zoneRef.current;
      if (!initialZone && !userTouchedZoneRef.current) {
        const nearest = findNearestCampusZone(nextLat, nextLng);
        chosenZone = nearest.zoneName;
        zoneRef.current = nearest.zoneName;
        setZone(nearest.zoneName);
      }

      if (rawFrameRef.current) {
        restampFromRawFrame(chosenZone, nextLat, nextLng, nextAcc);
      }
    };

    const handleErr = (err: GeolocationPositionError) => {
      setGpsSource((prev) => (prev === 'gps' ? prev : 'unavailable'));
      if (err.code === 1) setGpsErrorReason('denied');
      else if (err.code === 3) setGpsErrorReason('timeout');
      else setGpsErrorReason('unavailable');
    };

    // Instant cached/fast fix first for sub-2s lock
    navigator.geolocation.getCurrentPosition(handlePos, handleErr, {
      enableHighAccuracy: true,
      maximumAge: 15000,
      timeout: 8000,
    });

    // Live continuous refinement
    watchIdRef.current = navigator.geolocation.watchPosition(handlePos, handleErr, {
      enableHighAccuracy: true,
      maximumAge: 5000,
      timeout: 12000,
    });
  }, [initialZone, restampFromRawFrame, stopGpsWatch]);

  // Reset & launch camera + GPS + elapsed timer in parallel on open
  useEffect(() => {
    if (!isOpen) {
      stopStream();
      stopGpsWatch();
      recognitionRef.current?.stop();
      setListening(false);
      rawFrameRef.current = null;
      return;
    }

    startedAtRef.current = performance.now();
    userTouchedCategoryRef.current = false;
    userTouchedTitleRef.current = false;
    userTouchedDescRef.current = false;
    userTouchedZoneRef.current = Boolean(initialZone);
    const startZone = initialZone || CAMPUS_ZONES[0].name;
    zoneRef.current = startZone;
    isEmergencyRef.current = false;
    rawFrameRef.current = null;

    setElapsedSeconds(0);
    setPhotoDataUrl('');
    setCapturedAtIso('');
    setAiResult(null);
    setAiNote('');
    setAnalyzing(false);
    setTitle('');
    setDescription('');
    setWasteCategory('dry');
    setSeverity('medium');
    setIsEmergency(false);
    setShowDetails(false);
    setSubmitError('');
    setVoiceNote('');
    setLat(null);
    setLng(null);
    setGpsAccuracyMeters(null);
    setGpsErrorReason(null);
    setZone(startZone);

    startGpsTracking();
    void startCamera(facingMode);

    const timer = window.setInterval(() => {
      setElapsedSeconds((performance.now() - startedAtRef.current) / 1000);
    }, 100);

    return () => {
      window.clearInterval(timer);
      stopStream();
      stopGpsWatch();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialZone]);

  // Restart camera only when flipping front/rear while live viewfinder is visible
  useEffect(() => {
    if (!isOpen || photoDataUrl) return;
    void startCamera(facingMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facingMode]);

  async function runBackgroundAiTag(dataUrl: string, mimeType: string, targetZone: string) {
    setAnalyzing(true);
    setAiNote('');
    try {
      const headers = await getAuthFetchHeaders(true);
      const res = await fetch('/api/analyze-waste', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          imageBase64: dataUrl,
          mimeType,
          zoneHint: `${targetZone} (${blockFloor})`,
          mode: 'report',
        }),
      });
      const payload = (await res.json()) as WasteAnalysisResult & { error?: string };
      if (!res.ok) {
        setAiNote('Manual category ready');
        return;
      }
      setAiResult(payload);
      if (!userTouchedCategoryRef.current) {
        setWasteCategory(payload.wasteCategory);
      }
      if (!isEmergencyRef.current) {
        setSeverity(payload.severity);
      }
      if (!userTouchedTitleRef.current && payload.title) {
        setTitle((prev) => (prev.trim() ? prev : payload.title));
      }
      if (!userTouchedDescRef.current) {
        const itemsLine =
          payload.detectedItems.length > 0
            ? `Detected: ${payload.detectedItems.join(', ')}. `
            : '';
        setDescription((prev) =>
          prev.trim() ? prev : `${itemsLine}${payload.recommendedAction}`.slice(0, 2000)
        );
      }
    } catch {
      setAiNote('Auto-tag skipped — ready to send');
    } finally {
      setAnalyzing(false);
    }
  }

  function finalizeCapture(
    canvas: HTMLCanvasElement,
    source: 'live_camera' | 'device_camera_fallback'
  ) {
    const nowIso = new Date().toISOString();
    rawFrameRef.current = {
      canvas,
      capturedAtIso: nowIso,
      captureSource: source,
    };

    const evalGeo =
      lat !== null && lng !== null ? evaluateScitGeofence(lat, lng) : null;

    const stamped = renderGeotaggedPhoto(canvas, canvas.width, canvas.height, {
      zone,
      lat,
      lng,
      accuracyMeters: gpsAccuracyMeters,
      distanceMeters: evalGeo ? evalGeo.distanceMeters : null,
      insideCampus: Boolean(evalGeo?.insideCampus),
      capturedAtIso: nowIso,
    });

    setShutterFlash(true);
    window.setTimeout(() => setShutterFlash(false), 180);

    stopStream();
    setPhotoDataUrl(stamped.dataUrl);
    setCapturedAtIso(nowIso);
    setCaptureSource(source);
    setSubmitError('');

    // Non-blocking AI identification runs in parallel while user can immediately tap Submit
    void runBackgroundAiTag(stamped.dataUrl, stamped.mimeType, zone);
  }

  function handleInstantShutter() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError('Camera is still warming up. Wait a moment or tap Phone Camera.');
      return;
    }

    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setCameraError('Unable to grab camera frame.');
        return;
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      finalizeCapture(canvas, 'live_camera');
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : 'Unable to capture geotagged photo.'
      );
    }
  }

  function handleFallbackFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError('');
    const reader = new FileReader();
    reader.onerror = () => setCameraError('Failed to read captured photo.');
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => setCameraError('Invalid image format.');
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas unavailable.');
          ctx.drawImage(img, 0, 0);
          finalizeCapture(canvas, 'device_camera_fallback');
        } catch (err) {
          setCameraError(
            err instanceof Error ? err.message : 'Unable to stamp geotagged photo.'
          );
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function handleRetake() {
    rawFrameRef.current = null;
    setPhotoDataUrl('');
    setCapturedAtIso('');
    setAiResult(null);
    setAiNote('');
    setSubmitError('');
    void startCamera(facingMode);
  }

  function handleZoneChange(nextZoneName: string) {
    userTouchedZoneRef.current = true;
    zoneRef.current = nextZoneName;
    setZone(nextZoneName);
    if (rawFrameRef.current) {
      restampFromRawFrame(nextZoneName, lat, lng, gpsAccuracyMeters);
    }
  }

  function toggleVoiceComplaint() {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceNote('Voice input is not supported in this browser.');
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = lang === 'te' ? 'te-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() || '';
        if (transcript) {
          userTouchedTitleRef.current = true;
          setTitle((prev) => (prev.trim() ? prev : transcript.slice(0, 110)));
          setDescription((prev) =>
            prev.trim()
              ? `${prev.trim()} ${transcript}`.slice(0, 2000)
              : transcript.slice(0, 2000)
          );
          setVoiceNote(`Captured: "${transcript}"`);
        }
      };
      rec.onerror = () => {
        setVoiceNote('Could not capture voice clearly. Try again.');
        setListening(false);
      };
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setVoiceNote('');
      setListening(true);
      rec.start();
    } catch {
      setVoiceNote('Unable to start microphone.');
      setListening(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) {
      setSubmitError('Please sign in first to submit a report.');
      return;
    }
    if (!photoDataUrl || !rawFrameRef.current) {
      setSubmitError('Tap the shutter button to capture a live geotagged photo.');
      return;
    }
    if (!geofenceAllowed || lat === null || lng === null || !geofence) {
      setSubmitError(
        gpsSource === 'gps' && geofence
          ? `Location outside SCIT campus (${formatDistance(geofence.distanceMeters)} away). You must be within ${SCIT_GEOFENCE_RADIUS_METERS}m to submit.`
          : `Acquiring live GPS. Enable device location to verify you are within ${SCIT_GEOFENCE_RADIUS_METERS}m of SCIT campus.`
      );
      return;
    }

    setSubmitting(true);
    setSubmitError('');
    try {
      const catLabel = CATEGORY_META[wasteCategory].label;
      const finalTitle =
        title.trim().length >= 3
          ? title.trim().slice(0, 120)
          : `${catLabel} waste near ${zone}`.slice(0, 120);

      const finalDescription =
        description.trim() ||
        `Geotagged ${catLabel.toLowerCase()} waste photo captured at ${zone} (${formatCoordsLabel(lat, lng)}).`;

      const aiSummary = aiResult
        ? `${aiResult.confidence}% confidence · ${aiResult.detectedItems.join(', ')} — ${aiResult.recommendedAction}`
        : `Geotagged live photo (${gpsAccuracyMeters !== null ? `±${gpsAccuracyMeters}m GPS` : 'GPS verified'})`;

      const captureMeta: CaptureMeta = {
        captureSource,
        capturedAtIso: capturedAtIso || new Date().toISOString(),
        distanceMeters: geofence.distanceMeters,
        geofenceStatus: 'inside_campus',
      };

      await createWasteReport({
        profile,
        zone,
        blockFloor,
        isEmergency,
        captureMeta,
        title: finalTitle,
        description: finalDescription.slice(0, 2000),
        wasteCategory,
        severity: isEmergency ? 'critical' : severity,
        lat,
        lng,
        photoDataUrl,
        aiAnalysis: aiSummary.slice(0, 1200),
      });

      const totalSec = ((performance.now() - startedAtRef.current) / 1000).toFixed(1);
      onSuccess(
        `Geotagged report submitted in ${totalSec}s (+10 Green Points). Staff notified immediately.`
      );
      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Failed to submit geotagged report.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (!isOpen) return null;

  const canSubmit = Boolean(photoDataUrl) && geofenceAllowed && !submitting;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-report-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl w-full max-w-xl max-h-[95dvh] flex flex-col overflow-hidden shadow-2xl">
        {/* Compact Top Bar with Live Timer */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">
              <Camera className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="quick-report-title"
                className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate"
              >
                {isQrDirect ? `Snap · ${zone}` : 'Quick Geotagged Report'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Snap waste → auto-attach GPS → send in &lt;10s
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1 font-mono text-xs tabular-nums font-semibold ${
                elapsedSeconds <= 10
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
              title="Time since report opened"
            >
              <Timer className="w-3.5 h-3.5" />
              {elapsedSeconds.toFixed(1)}s
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close report dialog"
              className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto flex flex-col">
          <input
            ref={fallbackInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFallbackFile}
            className="hidden"
          />

          {/* 1. Full-Bleed Live Camera Viewfinder / Stamped Geotagged Preview */}
          <div className="relative bg-slate-950 aspect-[4/3] sm:aspect-[16/10] w-full shrink-0 overflow-hidden select-none">
            {photoDataUrl ? (
              <img
                src={photoDataUrl}
                alt="Geotagged waste capture preview"
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : cameraError ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center gap-3">
                <Camera className="w-9 h-9 text-slate-400" />
                <p className="text-xs text-slate-200 max-w-xs leading-relaxed">
                  {cameraError}
                </p>
                <button
                  type="button"
                  onClick={() => fallbackInputRef.current?.click()}
                  className="min-h-[46px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-600 rounded-xl transition-colors"
                >
                  <Camera className="w-4 h-4" />
                  Open Phone Camera
                </button>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                {cameraStarting && (
                  <div className="absolute inset-0 bg-slate-950/75 flex items-center justify-center gap-2 text-xs text-white">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Starting camera...</span>
                  </div>
                )}
              </>
            )}

            {/* Shutter Flash Feedback */}
            {shutterFlash && (
              <div className="absolute inset-0 bg-white/85 pointer-events-none transition-opacity" />
            )}

            {/* Top Live Geotag HUD Overlay */}
            <div className="absolute top-0 inset-x-0 p-2.5 sm:p-3 bg-gradient-to-b from-slate-950/85 via-slate-950/45 to-transparent flex items-start justify-between gap-2 text-white">
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                  {gpsSource === 'detecting' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-300 shrink-0" />
                      <span className="text-amber-200 truncate">Locking live GPS...</span>
                    </>
                  ) : geofenceAllowed && geofence ? (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span className="text-emerald-300 truncate">
                        GPS Verified · {formatDistance(geofence.distanceMeters)} from SCIT
                      </span>
                    </>
                  ) : gpsSource === 'gps' && geofence ? (
                    <>
                      <ShieldAlert className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      <span className="text-rose-200 truncate">
                        Outside 300m ({formatDistance(geofence.distanceMeters)} away)
                      </span>
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span className="text-amber-200 truncate">
                        {gpsErrorReason === 'denied'
                          ? 'Location blocked — enable GPS'
                          : gpsErrorReason === 'timeout'
                            ? 'GPS timed out — retry'
                            : 'GPS unavailable'}
                      </span>
                    </>
                  )}
                </div>
                <div className="font-mono text-[10px] sm:text-[11px] text-slate-200 tabular-nums truncate">
                  {lat !== null && lng !== null
                    ? `${formatCoordsLabel(lat, lng)}${gpsAccuracyMeters !== null ? ` (±${gpsAccuracyMeters}m)` : ''}`
                    : `SCIT Center ${SCIT_CAMPUS_CENTER.lat.toFixed(4)}° N, ${SCIT_CAMPUS_CENTER.lng.toFixed(4)}° E`}
                </div>
              </div>

              <button
                type="button"
                onClick={startGpsTracking}
                className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-slate-900/75 hover:bg-slate-900 border border-white/20 rounded-lg backdrop-blur-xs shrink-0"
              >
                <Crosshair className="w-3 h-3" />
                <span>GPS</span>
              </button>
            </div>

            {/* Bottom Shutter Bar (Live Viewfinder Mode) */}
            {!photoDataUrl && !cameraError && (
              <div className="absolute bottom-0 inset-x-0 px-4 pb-3.5 pt-8 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-transparent flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => fallbackInputRef.current?.click()}
                  className="min-h-[44px] min-w-[44px] px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-white bg-slate-900/75 hover:bg-slate-800 border border-white/20 rounded-xl backdrop-blur-xs"
                  title="Use phone hardware camera"
                >
                  <Camera className="w-4 h-4" />
                  <span className="hidden sm:inline">Phone Cam</span>
                </button>

                <button
                  type="button"
                  disabled={cameraStarting}
                  onClick={handleInstantShutter}
                  aria-label="Capture geotagged waste photo"
                  className="w-16 h-16 rounded-full bg-white p-1 shadow-lg active:scale-95 transition-transform disabled:opacity-50 flex items-center justify-center"
                >
                  <span className="w-full h-full rounded-full bg-emerald-600 hover:bg-emerald-500 border-2 border-white flex items-center justify-center transition-colors">
                    <Camera className="w-6 h-6 text-white" />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setFacingMode((prev) =>
                      prev === 'environment' ? 'user' : 'environment'
                    )
                  }
                  className="min-h-[44px] min-w-[44px] px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-white bg-slate-900/75 hover:bg-slate-800 border border-white/20 rounded-xl backdrop-blur-xs"
                  title="Flip camera"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span className="hidden sm:inline">Flip</span>
                </button>
              </div>
            )}

            {/* Retake Floating Button (Preview Mode) */}
            {photoDataUrl && (
              <div className="absolute top-12 right-2.5 sm:right-3 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRetake}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-950/80 hover:bg-slate-900 border border-white/20 rounded-lg backdrop-blur-xs"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Retake
                </button>
              </div>
            )}
          </div>

          {/* 2. Fast-Path Metadata (Category + Nearest Zone + Non-blocking AI status) */}
          <div className="p-4 space-y-3.5">
            {photoDataUrl && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 min-w-0">
                  {analyzing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 animate-spin shrink-0" />
                      <span className="text-slate-600 dark:text-slate-300 truncate">
                        Auto-detecting waste type (you can submit now)...
                      </span>
                    </>
                  ) : aiResult ? (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                      <span className="font-medium text-emerald-800 dark:text-emerald-300 truncate">
                        AI tagged: {CATEGORY_META[aiResult.wasteCategory].label} ({aiResult.confidence}%)
                      </span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                      <span className="text-emerald-800 dark:text-emerald-300 truncate">
                        {aiNote || 'Geotag watermark stamped on photo'}
                      </span>
                    </>
                  )}
                </div>
                {capturedAtIso && (
                  <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                    {new Date(capturedAtIso).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                )}
              </div>
            )}

            {/* 1-Tap Waste Stream Selector */}
            <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
              {(['wet', 'dry', 'sanitary', 'hazardous'] as WasteCategory[]).map(
                (cat) => {
                  const active = wasteCategory === cat;
                  const meta = CATEGORY_META[cat];
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        userTouchedCategoryRef.current = true;
                        setWasteCategory(cat);
                      }}
                      className={`min-h-[46px] px-2 py-2 rounded-lg border text-center transition-colors flex flex-col items-center justify-center gap-0.5 ${
                        active
                          ? 'border-emerald-700 dark:border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 text-slate-900 dark:text-slate-100'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: meta.dotColor }}
                        />
                        {QUICK_CATEGORY_LABELS[cat]}
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-full">
                        {meta.binColor.replace(' Bin', '')}
                      </span>
                    </button>
                  );
                }
              )}
            </div>

            {/* Reporter's Live Current Location Card */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/70 px-3 py-2.5 flex items-center justify-between gap-2.5">
              <div className="flex items-start gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                    gpsSource === 'detecting'
                      ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/80 dark:text-amber-300'
                      : geofenceAllowed
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300'
                        : 'bg-rose-100 text-rose-700 dark:bg-rose-950/80 dark:text-rose-300'
                  }`}
                >
                  {gpsSource === 'detecting' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Navigation className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-1.5">
                    <span>Reporter Current Location</span>
                    {gpsSource === 'gps' && gpsAccuracyMeters !== null && (
                      <span className="font-mono text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                        ±{gpsAccuracyMeters}m
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums truncate">
                    {lat !== null && lng !== null
                      ? `${formatCoordsLabel(lat, lng)}${geofence ? ` · ${formatDistance(geofence.distanceMeters)} from SCITR` : ''}`
                      : gpsSource === 'detecting'
                        ? 'Detecting your live GPS position…'
                        : gpsErrorReason === 'denied'
                          ? 'Location blocked — allow GPS in browser'
                          : 'Waiting for device GPS signal'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {lat !== null && lng !== null && (
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 rounded-lg transition-colors whitespace-nowrap"
                    title="Open reporter's current location in Google Maps"
                  >
                    <span>Map</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={startGpsTracking}
                  title="Refresh reporter GPS"
                  className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Auto-Detected Campus Block */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <MapPin className="w-4 h-4 text-emerald-700 dark:text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="report-zone"
                  aria-label="Campus Block or Zone"
                  value={zone}
                  onChange={(e) => handleZoneChange(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 min-h-[44px] text-sm font-medium bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  {CAMPUS_ZONES.map((z) => (
                    <option key={z.id} value={z.name}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => setShowDetails((prev) => !prev)}
                className="min-h-[44px] inline-flex items-center gap-1 px-3 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg whitespace-nowrap shrink-0"
              >
                <span>Details</span>
                {showDetails ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {/* Optional Expanded Details (kept closed for <10s reporting) */}
            {showDetails && (
              <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="report-title"
                      className="text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Custom Issue Summary (Optional)
                    </label>
                    <button
                      type="button"
                      onClick={toggleVoiceComplaint}
                      className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1 text-xs font-medium rounded-md border transition-colors ${
                        listening
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      }`}
                    >
                      {listening ? (
                        <MicOff className="w-3.5 h-3.5" />
                      ) : (
                        <Mic className="w-3.5 h-3.5" />
                      )}
                      {listening ? strings.listening : strings.voiceComplaint}
                    </button>
                  </div>
                  <input
                    id="report-title"
                    type="text"
                    maxLength={120}
                    value={title}
                    onChange={(e) => {
                      userTouchedTitleRef.current = true;
                      setTitle(e.target.value);
                    }}
                    placeholder={`Auto: ${CATEGORY_META[wasteCategory].label} waste near ${zone}`}
                    className="w-full px-3 py-2 min-h-[42px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  {voiceNote && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                      {voiceNote}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="report-floor"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Floor / Wing
                    </label>
                    <select
                      id="report-floor"
                      value={blockFloor}
                      onChange={(e) => setBlockFloor(e.target.value)}
                      className="w-full px-3 py-2 min-h-[42px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    >
                      {FLOOR_OPTIONS.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="report-severity"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Urgency
                    </label>
                    <select
                      id="report-severity"
                      value={isEmergency ? 'critical' : severity}
                      disabled={isEmergency}
                      onChange={(e) => setSeverity(e.target.value as ReportSeverity)}
                      className="w-full px-3 py-2 min-h-[42px] text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:opacity-60"
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="critical">Critical</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center justify-between gap-3 p-3 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50/60 dark:bg-rose-950/35 cursor-pointer">
                  <span className="flex items-center gap-2 text-xs font-semibold text-rose-900 dark:text-rose-200">
                    <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                    Emergency / Biohazard Priority
                  </span>
                  <input
                    type="checkbox"
                    checked={isEmergency}
                    onChange={(e) => {
                      isEmergencyRef.current = e.target.checked;
                      setIsEmergency(e.target.checked);
                    }}
                    className="rounded border-rose-300 dark:border-rose-700 text-rose-700 focus:ring-rose-600 w-4 h-4"
                  />
                </label>

                <textarea
                  id="report-desc"
                  rows={2}
                  maxLength={2000}
                  value={description}
                  onChange={(e) => {
                    userTouchedDescRef.current = true;
                    setDescription(e.target.value);
                  }}
                  placeholder="Optional landmark or cleanup note..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            )}

            {/* Compact Compulsory Geofence Warning (only when blocked) */}
            {gpsSource !== 'detecting' && !geofenceAllowed && (
              <div className="flex items-start justify-between gap-2.5 text-xs text-rose-800 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2.5">
                <div className="flex items-start gap-2 min-w-0">
                  <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <span>
                    {gpsSource === 'gps' && geofence
                      ? `You are ${formatDistance(geofence.distanceMeters)} away. Reporting is locked outside SCIT's ${SCIT_GEOFENCE_RADIUS_METERS}m campus boundary.`
                      : `Live GPS is required to verify you are within ${SCIT_GEOFENCE_RADIUS_METERS}m of SCIT campus.`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={startGpsTracking}
                  className="font-semibold underline shrink-0"
                >
                  Retry
                </button>
              </div>
            )}

            {submitError && (
              <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-lg px-3 py-2">
                {submitError}
              </div>
            )}
          </div>

          {/* Sticky Bottom Action Bar */}
          <div className="sticky bottom-0 z-10 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 flex items-center gap-2.5 shrink-0">
            {!photoDataUrl ? (
              <button
                type="button"
                onClick={cameraError ? () => fallbackInputRef.current?.click() : handleInstantShutter}
                disabled={cameraStarting && !cameraError}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-xl transition-colors"
              >
                <Camera className="w-4 h-4" />
                {cameraError
                  ? 'Capture with Phone Camera'
                  : cameraStarting
                    ? 'Starting Camera...'
                    : 'Capture Geotagged Photo'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleRetake}
                  className="min-h-[48px] px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors whitespace-nowrap shrink-0"
                >
                  Retake
                </button>
                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  {submitting
                    ? 'Submitting...'
                    : !geofenceAllowed
                      ? gpsSource === 'detecting'
                        ? 'Waiting for GPS...'
                        : `Locked (${SCIT_GEOFENCE_RADIUS_METERS}m rule)`
                      : 'Submit Report (+10 pts)'}
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
