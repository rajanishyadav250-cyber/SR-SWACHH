import { CAMPUS_ZONES } from '../types.ts';
import { formatDistance, haversineMeters } from './geoUtils.ts';

export interface GeotagStampOptions {
  zone: string;
  lat: number | null;
  lng: number | null;
  accuracyMeters: number | null;
  distanceMeters: number | null;
  insideCampus: boolean;
  capturedAtIso: string;
  maxDimension?: number;
  quality?: number;
}

/**
 * Formats coordinates as a concise human-readable WGS84 string.
 */
export function formatCoordsLabel(lat: number, lng: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lngDir = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(5)}° ${latDir}, ${Math.abs(lng).toFixed(5)}° ${lngDir}`;
}

/**
 * Finds the nearest SCITR campus block / zone to the supplied GPS coordinates.
 */
export function findNearestCampusZone(lat: number, lng: number): {
  zoneName: string;
  distanceMeters: number;
} {
  let bestZone: string = CAMPUS_ZONES[0].name;
  let bestDist = Infinity;
  for (const z of CAMPUS_ZONES) {
    const d = haversineMeters(lat, lng, z.lat, z.lng);
    if (d < bestDist) {
      bestDist = d;
      bestZone = z.name;
    }
  }
  return { zoneName: bestZone, distanceMeters: bestDist };
}

/**
 * Draws a captured video frame / image onto a canvas, burns a crisp bottom
 * geotag watermark bar (zone, GPS coordinates, accuracy, distance, timestamp),
 * and compresses it to a JPEG data URL safely under Firestore's 450KB field limit.
 */
export function renderGeotaggedPhoto(
  source: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement,
  sourceWidth: number,
  sourceHeight: number,
  options: GeotagStampOptions
): { dataUrl: string; mimeType: string } {
  const maxDimension = options.maxDimension ?? 1280;
  const initialQuality = options.quality ?? 0.8;

  const safeW = Math.max(1, sourceWidth);
  const safeH = Math.max(1, sourceHeight);
  const scale = Math.min(1, maxDimension / Math.max(safeW, safeH));
  const targetW = Math.max(1, Math.round(safeW * scale));
  const targetH = Math.max(1, Math.round(safeH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas context unavailable.');
  }

  ctx.drawImage(source, 0, 0, targetW, targetH);

  // Compute responsive watermark metrics based on image dimensions
  const barHeight = Math.max(54, Math.min(82, Math.round(targetH * 0.14)));
  const padX = Math.max(10, Math.round(targetW * 0.025));
  const topY = targetH - barHeight;

  // Translucent dark scrim at bottom for high-contrast legibility on any photo
  const gradient = ctx.createLinearGradient(0, topY - 16, 0, targetH);
  gradient.addColorStop(0, 'rgba(2, 6, 23, 0)');
  gradient.addColorStop(0.28, 'rgba(2, 6, 23, 0.74)');
  gradient.addColorStop(1, 'rgba(2, 6, 23, 0.90)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, topY - 16, targetW, barHeight + 16);

  // Accent rule on left edge indicating geofence verification state
  const accentColor =
    options.lat === null || options.lng === null
      ? '#f59e0b'
      : options.insideCampus
        ? '#10b981'
        : '#f43f5e';
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, topY + 6, 4, barHeight - 12);

  const fontPrimary = Math.max(11, Math.min(15, Math.round(barHeight * 0.23)));
  const fontSecondary = Math.max(10, Math.min(13, Math.round(barHeight * 0.19)));

  const dateObj = new Date(options.capturedAtIso);
  const timeText = Number.isNaN(dateObj.getTime())
    ? options.capturedAtIso
    : dateObj.toLocaleString([], {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

  const line1 = `SR SWACHH  ·  ${options.zone.slice(0, 34)}  ·  ${timeText}`;
  const gpsText =
    options.lat !== null && options.lng !== null
      ? `${formatCoordsLabel(options.lat, options.lng)}${
          options.accuracyMeters !== null ? ` (±${options.accuracyMeters}m)` : ''
        }${
          options.distanceMeters !== null
            ? `  ·  ${formatDistance(options.distanceMeters)} from SCIT`
            : ''
        }`
      : 'GPS Pending — Enable device location for geotag verification';

  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.font = `600 ${fontPrimary}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
  ctx.fillText(line1, padX + 4, topY + Math.round(barHeight * 0.34), targetW - padX * 2 - 90);

  ctx.fillStyle = options.insideCampus ? '#6ee7b7' : '#fda4af';
  if (options.lat === null || options.lng === null) {
    ctx.fillStyle = '#fde68a';
  }
  ctx.font = `500 ${fontSecondary}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(gpsText, padX + 4, topY + Math.round(barHeight * 0.72), targetW - padX * 2 - 90);

  // Right-hand status marker
  const badgeText =
    options.lat === null || options.lng === null
      ? 'NO GPS'
      : options.insideCampus
        ? 'VERIFIED'
        : 'OUTSIDE';
  ctx.font = `700 ${Math.max(9, fontSecondary - 1)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  const badgeW = ctx.measureText(badgeText).width + 14;
  const badgeH = Math.max(20, Math.round(barHeight * 0.36));
  const badgeX = targetW - padX - badgeW;
  const badgeY = topY + Math.round((barHeight - badgeH) / 2);

  ctx.fillStyle =
    options.lat === null || options.lng === null
      ? 'rgba(245, 158, 11, 0.22)'
      : options.insideCampus
        ? 'rgba(16, 185, 129, 0.22)'
        : 'rgba(244, 63, 94, 0.24)';
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 5);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = accentColor;
  ctx.textAlign = 'center';
  ctx.fillText(badgeText, badgeX + badgeW / 2, badgeY + badgeH / 2 + 0.5);
  ctx.textAlign = 'left';

  let currentQuality = initialQuality;
  let dataUrl = canvas.toDataURL('image/jpeg', currentQuality);
  while (dataUrl.length > 445_000 && currentQuality > 0.5) {
    currentQuality -= 0.08;
    dataUrl = canvas.toDataURL('image/jpeg', currentQuality);
  }

  if (dataUrl.length > 28_000_000) {
    throw new Error('Image exceeds the 20MB data limit. Please recapture or choose a smaller photo.');
  }

  return { dataUrl, mimeType: 'image/jpeg' };
}

/**
 * Loads a fallback captured File (e.g. from mobile hardware camera) and burns
 * the geotag watermark onto it.
 */
export async function renderGeotaggedFile(
  file: File,
  options: GeotagStampOptions
): Promise<{ dataUrl: string; mimeType: string }> {
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('Image file exceeds the 20MB limit. Please choose a smaller photo.');
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read captured image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format.'));
      img.onload = () => {
        try {
          resolve(renderGeotaggedPhoto(img, img.width, img.height, options));
        } catch (err) {
          reject(err);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
