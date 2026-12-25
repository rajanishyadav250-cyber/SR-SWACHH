import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Loader2,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  CATEGORY_META,
  type UserProfile,
  type WasteAnalysisResult,
  type WasteCategory,
} from '../types.ts';
import {
  compressImageToDataUrl,
  compressSourceToDataUrl,
} from '../utils/imageUtils.ts';
import {
  awardScannerPoints,
  getAuthFetchHeaders,
} from '../services/firestoreService.ts';

interface WasteScannerViewProps {
  profile: UserProfile;
  onNavigateReports?: () => void;
  onAwarded?: (msg: string) => void;
}

const BIN_CARD_THEME: Record<
  WasteCategory,
  {
    container: string;
    iconBox: string;
    heading: string;
    subtext: string;
  }
> = {
  wet: {
    container: 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800',
    iconBox: 'bg-emerald-700 text-white',
    heading: 'text-emerald-950 dark:text-emerald-100',
    subtext: 'text-emerald-800 dark:text-emerald-300',
  },
  dry: {
    container: 'bg-sky-50 dark:bg-sky-950/50 border-sky-200 dark:border-sky-800',
    iconBox: 'bg-sky-700 text-white',
    heading: 'text-sky-950 dark:text-sky-100',
    subtext: 'text-sky-800 dark:text-sky-300',
  },
  sanitary: {
    container: 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800',
    iconBox: 'bg-rose-700 text-white',
    heading: 'text-rose-950 dark:text-rose-100',
    subtext: 'text-rose-800 dark:text-rose-300',
  },
  hazardous: {
    container: 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800',
    iconBox: 'bg-amber-700 text-white',
    heading: 'text-amber-950 dark:text-amber-100',
    subtext: 'text-amber-900 dark:text-amber-300',
  },
};

export const WasteScannerView: React.FC<WasteScannerViewProps> = ({
  profile,
  onNavigateReports,
  onAwarded,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [startingCamera, setStartingCamera] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [capturedDataUrl, setCapturedDataUrl] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [scanError, setScanError] = useState('');
  const [result, setResult] = useState<WasteAnalysisResult | null>(null);
  const [awardedForScan, setAwardedForScan] = useState(false);
  const [totalSessionScans, setTotalSessionScans] = useState(0);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setCameraError('');
      setStartingCamera(true);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setStartingCamera(false);
        setCameraError(
          'Live browser camera is unavailable in this environment. Use the hardware camera button below to snap an item.'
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
        if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('denied')) {
          setCameraError(
            'Camera permission denied. Allow camera access or use the device camera capture button below.'
          );
        } else {
          setCameraError(
            'No live webcam stream detected. Connect a camera or snap using the device camera button below.'
          );
        }
      } finally {
        setStartingCamera(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (!capturedDataUrl) {
      void startCamera(facingMode);
    }
    return () => {
      stopStream();
    };
  }, [facingMode, capturedDataUrl, startCamera, stopStream]);

  async function classifyImage(dataUrl: string, mimeType: string) {
    setAnalyzing(true);
    setScanError('');
    setResult(null);
    setAwardedForScan(false);

    try {
      const headers = await getAuthFetchHeaders(true);
      const res = await fetch('/api/analyze-waste', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          imageBase64: dataUrl,
          mimeType,
          mode: 'scanner',
        }),
      });
      const data = (await res.json()) as WasteAnalysisResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'AI waste classification failed.');
      }

      setResult(data);
      setTotalSessionScans((c) => c + 1);

      if (!awardedForScan) {
        setAwardedForScan(true);
        if (profile.uid === 'public-guest') {
          onAwarded?.(
            `Scanned "${data.detectedObject || data.title}" → ${CATEGORY_META[data.wasteCategory].binColor}. Sign in free to earn Green Points!`
          );
        } else {
          try {
            await awardScannerPoints(profile, 2);
            onAwarded?.(
              `Scanned "${data.detectedObject || data.title}" → ${CATEGORY_META[data.wasteCategory].binColor}. +2 Green Points credited.`
            );
          } catch {
            // Non-fatal if points update fails in read-restricted environment
          }
        }
      }
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Unable to classify waste item.'
      );
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleScanLiveFrame() {
    if (analyzing) return;
    if (capturedDataUrl) {
      await classifyImage(capturedDataUrl, 'image/jpeg');
      return;
    }

    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setScanError('Camera viewfinder is still initializing. Please wait a moment.');
      return;
    }

    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setScanError('Unable to capture image frame from viewfinder.');
        return;
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const { dataUrl, mimeType } = compressSourceToDataUrl(
        canvas,
        canvas.width,
        canvas.height,
        900,
        0.78
      );
      stopStream();
      setCapturedDataUrl(dataUrl);
      await classifyImage(dataUrl, mimeType);
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Failed to capture camera frame.'
      );
    }
  }

  async function handleFallbackSnap(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || analyzing) return;
    setCameraError('');
    setScanError('');

    try {
      const { dataUrl, mimeType } = await compressImageToDataUrl(file);
      stopStream();
      setCapturedDataUrl(dataUrl);
      await classifyImage(dataUrl, mimeType);
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : 'Failed to read captured photo.'
      );
    }
  }

  function handleResetScan() {
    setCapturedDataUrl('');
    setResult(null);
    setScanError('');
    setAwardedForScan(false);
  }

  const activeTheme = result ? BIN_CARD_THEME[result.wasteCategory] : null;
  const activeCategoryMeta = result ? CATEGORY_META[result.wasteCategory] : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Which Bin? (AI Waste Scanner)
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Point your camera at any trash item to see which colored bin to use and earn{' '}
            <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
              +2 Green Pts
            </span>
            .
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums">
            Session scans: {totalSessionScans}
          </span>
          {onNavigateReports && (
            <button
              type="button"
              onClick={onNavigateReports}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] sm:min-h-0 text-xs font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Verify Loop
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
        {/* Live Scanner Viewfinder */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ScanLine className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Live Object Viewfinder
              </h2>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {capturedDataUrl ? 'Frame frozen for inspection' : 'Live camera stream'}
            </span>
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            <input
              ref={fallbackInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFallbackSnap}
              className="hidden"
            />

            <div className="relative bg-slate-950 rounded-lg overflow-hidden aspect-[4/3] sm:aspect-video flex items-center justify-center border border-slate-200 dark:border-slate-700">
              {capturedDataUrl ? (
                <img
                  src={capturedDataUrl}
                  alt="Scanned waste item frame"
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : cameraError ? (
                <div className="p-6 text-center space-y-3 max-w-sm">
                  <Camera className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {cameraError}
                  </p>
                  <button
                    type="button"
                    onClick={() => fallbackInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] sm:min-h-0 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Snap Item with Camera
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
                  {startingCamera && (
                    <div className="absolute inset-0 bg-slate-950/75 flex items-center justify-center gap-2 text-xs text-white">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Starting scanner camera...</span>
                    </div>
                  )}
                </>
              )}

              {!cameraError && !startingCamera && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-4 sm:inset-6"
                >
                  <span className="absolute top-0 left-0 w-7 h-7 border-t-2 border-l-2 border-emerald-400/85 rounded-tl-md" />
                  <span className="absolute top-0 right-0 w-7 h-7 border-t-2 border-r-2 border-emerald-400/85 rounded-tr-md" />
                  <span className="absolute bottom-0 left-0 w-7 h-7 border-b-2 border-l-2 border-emerald-400/85 rounded-bl-md" />
                  <span className="absolute bottom-0 right-0 w-7 h-7 border-b-2 border-r-2 border-emerald-400/85 rounded-br-md" />
                  {(!capturedDataUrl || analyzing) && (
                    <div className="swachh-scan-sweep absolute inset-x-1 top-0 bottom-0">
                      <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-emerald-300 to-transparent shadow-[0_0_12px_rgba(52,211,153,0.9)]" />
                    </div>
                  )}
                </div>
              )}

              {analyzing && (
                <div className="absolute inset-0 bg-[#041410]/70 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2 text-xs text-white">
                  <Loader2 className="w-5 h-5 animate-spin text-emerald-300" />
                  <span className="font-medium tracking-wide">
                    Analyzing object &amp; matching SWM 2026 bin...
                  </span>
                </div>
              )}
            </div>

            {scanError && (
              <div className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-lg px-3.5 py-2.5">
                {scanError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              {capturedDataUrl ? (
                <>
                  <button
                    type="button"
                    disabled={analyzing}
                    onClick={handleResetScan}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] sm:min-h-0 text-xs font-medium text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Scan Another Item
                  </button>
                  {!result && !analyzing && (
                    <button
                      type="button"
                      onClick={handleScanLiveFrame}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] sm:min-h-0 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Retry Classification
                    </button>
                  )}
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setFacingMode((prev) =>
                          prev === 'environment' ? 'user' : 'environment'
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] sm:min-h-0 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Switch Camera
                    </button>
                    <button
                      type="button"
                      onClick={() => fallbackInputRef.current?.click()}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[44px] sm:min-h-0 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Snap Photo
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={startingCamera || Boolean(cameraError) || analyzing}
                    onClick={handleScanLiveFrame}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] sm:min-h-0 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <ScanLine className="w-4 h-4" />
                    Scan &amp; Classify Item
                  </button>
                </>
              )}
            </div>
          </div>
        </section>

        {/* AI Bin Result Panel */}
        <section className="lg:col-span-5 space-y-4">
          {result && activeTheme && activeCategoryMeta ? (
            <div className={`border rounded-xl p-5 space-y-4 ${activeTheme.container}`}>
              <div className="flex items-start gap-3.5">
                <div
                  className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${activeTheme.iconBox}`}
                >
                  <Trash2 className="w-6 h-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className={`text-xs font-semibold uppercase tracking-wide ${activeTheme.subtext}`}>
                    {activeCategoryMeta.label} · {activeCategoryMeta.binColor}
                  </div>
                  <h2 className={`text-xl font-bold mt-0.5 ${activeTheme.heading}`}>
                    {result.detectedObject || result.title}
                  </h2>
                  <div className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums mt-0.5">
                    Confidence: {result.confidence}%
                  </div>
                </div>
              </div>

              <div className="bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 rounded-lg p-3.5 space-y-1.5">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Disposal Instruction
                </div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                  {result.binInstruction ||
                    `Please dispose of this in the ${activeCategoryMeta.binColor}.`}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {result.recommendedAction}
                </p>
              </div>

              {result.detectedItems.length > 0 && (
                <div className="text-xs text-slate-700 dark:text-slate-300">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">AI Labels: </span>
                  {result.detectedItems.join(' · ')}
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-700/70 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {awardedForScan ? '+2 Green Points awarded' : 'Classification complete'}
                </span>
                <button
                  type="button"
                  onClick={handleResetScan}
                  className="px-3.5 py-2 min-h-[40px] sm:min-h-0 text-xs font-medium text-white bg-slate-900 dark:bg-emerald-700 hover:bg-slate-800 dark:hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Scan Another Item
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Sparkles className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                How the AI Segregation Scanner Works
              </div>
              <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed list-decimal pl-4">
                <li>Hold the waste item (e.g., banana peel, PET bottle, battery) clearly in the viewfinder.</li>
                <li>Click <strong>Scan &amp; Classify Item</strong> to identify the object via Gemini Vision.</li>
                <li>Follow the color-coded <strong>SWM 2026 Bin</strong> prompt and earn <strong>+2 Green Points</strong>.</li>
              </ol>
            </div>
          )}

          {/* Quick 4-Bin SWM 2026 Reference */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                4-Category SWM 2026 Bin Guide
              </h3>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {(['wet', 'dry', 'sanitary', 'hazardous'] as WasteCategory[]).map(
                (cat) => {
                  const meta = CATEGORY_META[cat];
                  return (
                    <div key={cat} className="px-4 py-3 flex items-start gap-3">
                      <span
                        className="w-3 h-3 rounded-sm mt-1 shrink-0"
                        style={{ backgroundColor: meta.dotColor }}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {meta.binColor} — {meta.label}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                          {meta.examples}
                        </div>
                      </div>
                    </div>
                  );
                }
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
