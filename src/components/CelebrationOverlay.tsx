import React, { useEffect, useMemo } from 'react';
import { Award, Check, Gift, Trophy, X } from 'lucide-react';

export type CelebrationKind = 'badge' | 'reward_unlocked' | 'reward_claimed';

export interface CelebrationUnlockItem {
  id: string;
  kind: CelebrationKind;
  title: string;
  meta: string;
}

export interface CelebrationEvent {
  eventId: string;
  kind: CelebrationKind;
  title: string;
  subtitle: string;
  pointsLabel?: string;
  voucherCode?: string;
  vendor?: string;
  additionalItems?: CelebrationUnlockItem[];
}

interface CelebrationOverlayProps {
  event: CelebrationEvent | null;
  onDismiss: () => void;
  onViewRewards?: () => void;
}

const CONFETTI_COLORS = [
  '#10b981', // emerald-500
  '#059669', // emerald-600
  '#84cc16', // lime-500
  '#f59e0b', // amber-500
  '#fbbf24', // amber-400
  '#0ea5e9', // sky-500
  '#f43f5e', // rose-500
  '#f8fafc', // slate-50
];

const AUTO_DISMISS_MS = 5400;

function seededUnit(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

interface BurstPiece {
  id: number;
  color: string;
  w: number;
  h: number;
  isCircle: boolean;
  cx: number;
  cy: number;
  rot: number;
  delay: number;
  dur: number;
  scale: number;
}

interface FallPiece {
  id: number;
  color: string;
  leftPct: number;
  w: number;
  h: number;
  isCircle: boolean;
  sway: number;
  rot: number;
  delay: number;
  dur: number;
}

export const CelebrationOverlay: React.FC<CelebrationOverlayProps> = ({
  event,
  onDismiss,
  onViewRewards,
}) => {
  useEffect(() => {
    if (!event) return;
    const timer = window.setTimeout(onDismiss, AUTO_DISMISS_MS);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [event, onDismiss]);

  const { burstPieces, fallPieces } = useMemo(() => {
    if (!event) return { burstPieces: [] as BurstPiece[], fallPieces: [] as FallPiece[] };
    const seedBase = event.eventId
      .split('')
      .reduce((acc, ch) => acc + ch.charCodeAt(0), 17);

    const burst: BurstPiece[] = Array.from({ length: 32 }, (_, idx) => {
      const r1 = seededUnit(seedBase + idx * 3.1);
      const r2 = seededUnit(seedBase + idx * 5.7);
      const r3 = seededUnit(seedBase + idx * 7.3);
      const r4 = seededUnit(seedBase + idx * 11.9);
      const angle = (Math.PI * 2 * idx) / 32 + (r1 - 0.5) * 0.35;
      const radius = 120 + r2 * 220;
      const isCircle = idx % 5 === 0;
      const isStreamer = !isCircle && idx % 3 === 0;
      return {
        id: idx,
        color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
        w: isCircle ? 8 : isStreamer ? 6 : 10,
        h: isCircle ? 8 : isStreamer ? 16 : 7,
        isCircle,
        cx: Math.round(Math.cos(angle) * radius),
        cy: Math.round(Math.sin(angle) * radius * 0.72 - 90),
        rot: Math.round((r3 > 0.5 ? 1 : -1) * (320 + r4 * 460)),
        delay: Number((r1 * 0.14).toFixed(3)),
        dur: Number((1.45 + r2 * 0.65).toFixed(2)),
        scale: Number((0.8 + r3 * 0.45).toFixed(2)),
      };
    });

    const fall: FallPiece[] = Array.from({ length: 24 }, (_, idx) => {
      const r1 = seededUnit(seedBase + idx * 13.7 + 40);
      const r2 = seededUnit(seedBase + idx * 17.3 + 40);
      const r3 = seededUnit(seedBase + idx * 19.1 + 40);
      const r4 = seededUnit(seedBase + idx * 23.9 + 40);
      const isCircle = idx % 4 === 0;
      return {
        id: idx,
        color: CONFETTI_COLORS[(idx + 2) % CONFETTI_COLORS.length],
        leftPct: Number((4 + r1 * 92).toFixed(1)),
        w: isCircle ? 7 : 9,
        h: isCircle ? 7 : 5,
        isCircle,
        sway: Math.round((r2 - 0.5) * 110),
        rot: Math.round((r3 > 0.5 ? 1 : -1) * (360 + r4 * 520)),
        delay: Number((0.05 + r2 * 0.75).toFixed(2)),
        dur: Number((2.6 + r3 * 1.35).toFixed(2)),
      };
    });

    return { burstPieces: burst, fallPieces: fall };
  }, [event]);

  if (!event) return null;

  const isBadge = event.kind === 'badge';
  const isClaimed = event.kind === 'reward_claimed';
  const kicker = isBadge
    ? 'Badge Unlocked'
    : isClaimed
      ? 'Reward Claimed'
      : 'Reward Unlocked';

  const Icon = isBadge ? Trophy : isClaimed ? Check : Gift;

  return (
    <div
      key={event.eventId}
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 pointer-events-none"
      role="status"
      aria-live="polite"
    >
      {/* Subtle scrim that lets user tap anywhere outside to close */}
      <button
        type="button"
        aria-label="Close celebration"
        onClick={onDismiss}
        className="absolute inset-0 bg-slate-950/35 backdrop-blur-[1px] pointer-events-auto cursor-default"
      />

      {/* Full-viewport Confetti Shower & Radial Burst */}
      <div
        className="fixed inset-0 overflow-hidden pointer-events-none"
        aria-hidden="true"
      >
        {/* Top drifting confetti pieces */}
        {fallPieces.map((piece) => (
          <span
            key={`fall-${piece.id}`}
            className="celebration-confetti-fall-piece absolute top-0"
            style={
              {
                left: `${piece.leftPct}%`,
                width: `${piece.w}px`,
                height: `${piece.h}px`,
                borderRadius: piece.isCircle ? '9999px' : '2px',
                backgroundColor: piece.color,
                '--sway': `${piece.sway}px`,
                '--rot': `${piece.rot}deg`,
                '--delay': `${piece.delay}s`,
                '--dur': `${piece.dur}s`,
              } as React.CSSProperties
            }
          />
        ))}

        {/* Center radial confetti burst */}
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          {burstPieces.map((piece) => (
            <span
              key={`burst-${piece.id}`}
              className="celebration-confetti-burst-piece absolute left-0 top-0"
              style={
                {
                  width: `${piece.w}px`,
                  height: `${piece.h}px`,
                  borderRadius: piece.isCircle ? '9999px' : '2px',
                  backgroundColor: piece.color,
                  '--cx': `${piece.cx}px`,
                  '--cy': `${piece.cy}px`,
                  '--rot': `${piece.rot}deg`,
                  '--delay': `${piece.delay}s`,
                  '--dur': `${piece.dur}s`,
                  '--scale': piece.scale,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      </div>

      {/* Celebratory Scale-Pop Card */}
      <div className="celebration-card-pop pointer-events-auto relative w-full max-w-sm bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 rounded-2xl shadow-2xl overflow-hidden">
        {/* Auto-dismiss progress rail */}
        <div className="h-1 w-full bg-emerald-100 dark:bg-emerald-950 overflow-hidden">
          <div
            className="celebration-drain h-full w-full bg-emerald-600 dark:bg-emerald-400"
            style={{ '--drain-ms': `${AUTO_DISMISS_MS}ms` } as React.CSSProperties}
          />
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss celebration"
          className="absolute top-3 right-3 min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="px-6 pt-7 pb-6 text-center space-y-4">
          {/* Emblem with expanding ring pulse + spring icon pop */}
          <div className="relative mx-auto w-20 h-20 flex items-center justify-center">
            <span
              className="celebration-ring-pulse absolute inset-0 rounded-2xl border-2 border-emerald-500/70 dark:border-emerald-400/70"
              aria-hidden="true"
            />
            <span
              className={`celebration-icon-pop relative w-20 h-20 rounded-2xl flex items-center justify-center shadow-lg ${
                isBadge
                  ? 'bg-amber-500 text-white shadow-amber-500/30'
                  : 'bg-emerald-600 text-white shadow-emerald-600/30'
              }`}
            >
              <Icon className="w-9 h-9" />
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              {kicker}
              {event.pointsLabel ? ` · ${event.pointsLabel}` : ''}
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 leading-tight">
              {event.title}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {event.subtitle}
            </p>
          </div>

          {event.voucherCode && (
            <div className="px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 space-y-0.5">
              <div className="text-xs text-slate-600 dark:text-slate-400">
                Voucher Code{event.vendor ? ` · ${event.vendor}` : ''}
              </div>
              <div className="text-lg font-mono font-bold tracking-wider text-emerald-800 dark:text-emerald-300 select-all">
                {event.voucherCode}
              </div>
            </div>
          )}

          {event.additionalItems && event.additionalItems.length > 0 && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-left space-y-1.5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Also unlocked
              </div>
              <ul className="space-y-1.5">
                {event.additionalItems.slice(0, 3).map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-2 text-xs text-slate-800 dark:text-slate-200"
                  >
                    <span className="inline-flex items-center gap-1.5 font-medium min-w-0">
                      {item.kind === 'badge' ? (
                        <Award className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      ) : (
                        <Gift className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      )}
                      <span className="truncate">{item.title}</span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                      {item.meta}
                    </span>
                  </li>
                ))}
                {event.additionalItems.length > 3 && (
                  <li className="text-xs text-slate-500 dark:text-slate-400">
                    +{event.additionalItems.length - 3} more in Rewards
                  </li>
                )}
              </ul>
            </div>
          )}

          <div className="pt-1 flex items-center gap-2.5">
            {onViewRewards && !isClaimed && (
              <button
                type="button"
                onClick={() => {
                  onDismiss();
                  onViewRewards();
                }}
                className="flex-1 min-h-[44px] px-4 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                View Rewards
              </button>
            )}
            <button
              type="button"
              onClick={onDismiss}
              className="flex-1 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
            >
              Awesome
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
