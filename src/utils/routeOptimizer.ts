import {
  CAMPUS_ZONES,
  SCIT_CAMPUS_CENTER,
  type WasteReport,
} from '../types.ts';
import { haversineMeters } from './geoUtils.ts';

export interface SmartRouteStop {
  stopNumber: number;
  zoneId: string;
  zoneName: string;
  lat: number;
  lng: number;
  walkFromPrevMeters: number;
  reports: WasteReport[];
  escalatedCount: number;
  emergencyCount: number;
}

export interface SmartChecklistStep {
  stepNumber: number;
  stopNumber: number;
  zoneName: string;
  blockFloor: string;
  report: WasteReport;
  walkFromPrevMeters: number;
}

export interface SmartRoutePlan {
  orderedStops: SmartRouteStop[];
  checklist: SmartChecklistStep[];
  totalOpenIssues: number;
  totalDistanceMeters: number;
  estimatedMinutes: number;
}

const SEVERITY_RANK: Record<WasteReport['severity'], number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

function sortReportsWithinCluster(list: WasteReport[]): WasteReport[] {
  return [...list].sort((a, b) => {
    const escA = a.status === 'escalated' ? 1 : 0;
    const escB = b.status === 'escalated' ? 1 : 0;
    if (escA !== escB) return escB - escA;

    const emA = a.isEmergency ? 1 : 0;
    const emB = b.isEmergency ? 1 : 0;
    if (emA !== emB) return emB - emA;

    return SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
  });
}

/**
 * Clusters all pending/assigned/escalated campus complaints by block/zone
 * and orders stops via priority-weighted nearest-neighbor traversal.
 */
export function buildSmartHousekeepingRoute(
  reports: WasteReport[]
): SmartRoutePlan {
  const open = reports.filter(
    (r) =>
      r.status === 'reported' ||
      r.status === 'assigned' ||
      r.status === 'escalated'
  );

  if (open.length === 0) {
    return {
      orderedStops: [],
      checklist: [],
      totalOpenIssues: 0,
      totalDistanceMeters: 0,
      estimatedMinutes: 0,
    };
  }

  // Group open reports by campus zone
  const clusterMap = new Map<
    string,
    {
      zoneId: string;
      zoneName: string;
      lat: number;
      lng: number;
      reports: WasteReport[];
    }
  >();

  for (const r of open) {
    const matchedZone = CAMPUS_ZONES.find((z) => z.name === r.zone);
    const key = matchedZone ? matchedZone.id : `custom-${r.zone}`;
    const existing = clusterMap.get(key);
    if (existing) {
      existing.reports.push(r);
    } else {
      clusterMap.set(key, {
        zoneId: matchedZone?.id || key,
        zoneName: r.zone,
        lat: matchedZone?.lat ?? r.lat,
        lng: matchedZone?.lng ?? r.lng,
        reports: [r],
      });
    }
  }

  const remaining = Array.from(clusterMap.values());
  const orderedStops: SmartRouteStop[] = [];
  let currentLat = SCIT_CAMPUS_CENTER.lat;
  let currentLng = SCIT_CAMPUS_CENTER.lng;
  let totalDistanceMeters = 0;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestScore = Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const candidate = remaining[i];
      const dist = haversineMeters(
        currentLat,
        currentLng,
        candidate.lat,
        candidate.lng
      );
      const escalatedCount = candidate.reports.filter(
        (r) => r.status === 'escalated'
      ).length;
      const emergencyCount = candidate.reports.filter(
        (r) => r.isEmergency
      ).length;
      // Reward high complaint density, escalations, and emergencies while keeping walking paths compact
      const priorityBonus =
        escalatedCount * 500 + emergencyCount * 350 + candidate.reports.length * 40;
      const score = dist - priorityBonus;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    const chosen = remaining.splice(bestIdx, 1)[0];
    const walkFromPrevMeters = haversineMeters(
      currentLat,
      currentLng,
      chosen.lat,
      chosen.lng
    );
    totalDistanceMeters += walkFromPrevMeters;
    currentLat = chosen.lat;
    currentLng = chosen.lng;

    const sortedReports = sortReportsWithinCluster(chosen.reports);
    orderedStops.push({
      stopNumber: orderedStops.length + 1,
      zoneId: chosen.zoneId,
      zoneName: chosen.zoneName,
      lat: chosen.lat,
      lng: chosen.lng,
      walkFromPrevMeters,
      reports: sortedReports,
      escalatedCount: sortedReports.filter((r) => r.status === 'escalated').length,
      emergencyCount: sortedReports.filter((r) => r.isEmergency).length,
    });
  }

  const checklist: SmartChecklistStep[] = [];
  let stepCounter = 1;
  for (const stop of orderedStops) {
    stop.reports.forEach((rep, idx) => {
      checklist.push({
        stepNumber: stepCounter++,
        stopNumber: stop.stopNumber,
        zoneName: stop.zoneName,
        blockFloor: rep.blockFloor || 'Ground / Common Area',
        report: rep,
        walkFromPrevMeters: idx === 0 ? stop.walkFromPrevMeters : 0,
      });
    });
  }

  const estimatedMinutes = Math.max(
    5,
    Math.round(totalDistanceMeters / 65 + open.length * 6)
  );

  return {
    orderedStops,
    checklist,
    totalOpenIssues: open.length,
    totalDistanceMeters,
    estimatedMinutes,
  };
}
