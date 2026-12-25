import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import {
  compressImageToDataUrl,
  compressSourceToDataUrl,
} from '../utils/imageUtils.ts';

export interface CameraCaptureInfo {
  captureSource: 'live_camera' | 'device_camera_fallback';
  capturedAtIso: string;
}

interface CameraCaptureModalProps {
  isOpen: boolean;
  title?: string;
  subtitle?: string;
  liveOnly?: boolean;
  onCapture: (dataUrl: string, mimeType: string, info: CameraCaptureInfo) => void;
  onClose: () => void;
}

export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  isOpen,
  title = 'Live Camera Capture',
  subtitle = 'Point your camera at the area and capture a verification photo.',
  liveOnly = false,
  onCapture,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [starting, setStarting] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [previewDataUrl, setPreviewDataUrl] = useState('');
  const [captureInfo, setCaptureInfo] = useState<CameraCaptureInfo | null>(null);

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
      setStarting(true);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setStarting(false);
        setCameraError(
          'Live browser camera is unavailable in this environment. Use the hardware camera capture picker below.'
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
            'Camera permission was denied. Allow camera access in your browser to capture live proof.'
          );
        } else {
          setCameraError(
            'No live webcam detected. Connect a camera or use the hardware camera fallback below.'
          );
        }
      } finally {
        setStarting(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (!isOpen) {
      stopStream();
      setPreviewDataUrl('');
      setCaptureInfo(null);
      setCameraError('');
      return;
    }

    if (!previewDataUrl) {
      void startCamera(facingMode);
    }

    return () => {
      stopStream();
    };
  }, [isOpen, facingMode, previewDataUrl, startCamera, stopStream]);

  function handleCaptureFrame() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError('Camera stream is not ready yet. Please wait a moment.');
      return;
    }

    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setCameraError('Unable to capture frame from camera.');
        return;
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const { dataUrl } = compressSourceToDataUrl(
        canvas,
        canvas.width,
        canvas.height,
        900,
        0.78
      );
      stopStream();
      setPreviewDataUrl(dataUrl);
      setCaptureInfo({
        captureSource: 'live_camera',
        capturedAtIso: new Date().toISOString(),
      });
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : 'Failed to compress captured photo.'
      );
    }
  }

  async function handleFallbackFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError('');
    try {
      const { dataUrl } = await compressImageToDataUrl(file);
      stopStream();
      setPreviewDataUrl(dataUrl);
      setCaptureInfo({
        captureSource: 'device_camera_fallback',
        capturedAtIso: new Date().toISOString(),
      });
    } catch (err) {
      setCameraError(
        err instanceof Error ? err.message : 'Failed to process selected image.'
      );
    }
  }

  function handleConfirm() {
    if (!previewDataUrl || !captureInfo) return;
    onCapture(previewDataUrl, 'image/jpeg', captureInfo);
    onClose();
  }

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-900/70 dark:bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-capture-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-xl w-full max-w-lg max-h-[92dvh] overflow-y-auto shadow-lg pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3
              id="camera-capture-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              {title}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close camera modal"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {liveOnly && (
            <div className="flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-2">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                Live Camera active — time &amp; campus location are attached automatically.
              </span>
            </div>
          )}

          <input
            ref={fallbackInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFallbackFile}
            className="hidden"
          />

          <div className="relative bg-slate-950 rounded-lg overflow-hidden aspect-[4/3] sm:aspect-video flex items-center justify-center border border-slate-200 dark:border-slate-800">
            {previewDataUrl ? (
              <img
                src={previewDataUrl}
                alt="Captured camera preview"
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
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
                >
                  <Camera className="w-4 h-4" />
                  Take Photo with Phone Camera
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
                {starting && (
                  <div className="absolute inset-0 bg-slate-950/75 flex items-center justify-center gap-2 text-xs text-white">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Starting camera...</span>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            {previewDataUrl ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewDataUrl('');
                    setCaptureInfo(null);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 flex-1 sm:flex-initial"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Retake
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0 flex-1 sm:flex-initial"
                >
                  <Check className="w-3.5 h-3.5" />
                  Use Live Photo
                </button>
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
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Switch Camera
                  </button>
                  {!liveOnly && (
                    <button
                      type="button"
                      onClick={() => fallbackInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Pick File
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  disabled={starting || Boolean(cameraError)}
                  onClick={handleCaptureFrame}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 flex-1 sm:flex-initial"
                >
                  <Camera className="w-4 h-4" />
                  Capture Live Photo
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
