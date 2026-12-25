import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Award, Check, Loader2, Trophy } from 'lucide-react';
import {
  REWARD_CATALOG,
  type LeaderboardEntry,
  type RewardCatalogItem,
  type UserProfile,
} from '../types.ts';
import { redeemReward } from '../services/firestoreService.ts';
import type { CelebrationEvent } from './CelebrationOverlay.tsx';

interface SidebarRewardsWidgetProps {
  profile: UserProfile;
  leaderboard: LeaderboardEntry[];
  isAdmin?: boolean;
  onOpenRewardsPage: () => void;
  onRewardClaimed: (message: string) => void;
  highlightedRewardIds?: string[];
  onCelebrate?: (event: CelebrationEvent) => void;
}

export const SidebarRewardsWidget: React.FC<SidebarRewardsWidgetProps> = ({
  profile,
  leaderboard,
  isAdmin = false,
  onOpenRewardsPage,
  onRewardClaimed,
  highlightedRewardIds = [],
  onCelebrate,
}) => {
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const [voucherNotice, setVoucherNotice] = useState('');
  const [errorNotice, setErrorNotice] = useState('');
  const [pointsBumpKey, setPointsBumpKey] = useState(0);

  const currentPoints = profile?.greenPoints ?? 0;
  const prevPointsRef = useRef<{ uid: string; points: number }>({
    uid: profile.uid,
    points: currentPoints,
  });

  useEffect(() => {
    const prev = prevPointsRef.current;
    if (prev.uid !== profile.uid) {
      prevPointsRef.current = { uid: profile.uid, points: currentPoints };
      return;
    }
    if (currentPoints > prev.points) {
      setPointsBumpKey((k) => k + 1);
    }
    prevPointsRef.current = { uid: profile.uid, points: currentPoints };
  }, [profile.uid, currentPoints]);
  const smallRewards = REWARD_CATALOG.slice(0, 3);
  const topLeaders = leaderboard.slice(0, 4);
  const currentUserRank = leaderboard.findIndex(
    (entry) => entry.uid === profile?.uid
  );

  const nextReward =
    REWARD_CATALOG.find((item) => item.pointsCost > currentPoints) ||
    REWARD_CATALOG[0];
  const progressPct = Math.min(
    100,
    Math.round((currentPoints / nextReward.pointsCost) * 100)
  );

  async function handleQuickRedeem(item: RewardCatalogItem) {
    setErrorNotice('');
    setVoucherNotice('');
    setRedeemingId(item.id);
    try {
      const code = await redeemReward(profile, item);
      const msg = `Redeemed "${item.title}" — Voucher ${code}`;
      setVoucherNotice(`Code: ${code}`);
      onRewardClaimed(msg);
      onCelebrate?.({
        eventId: `sidebar-claim-${item.id}-${code}-${Date.now()}`,
        kind: 'reward_claimed',
        title: item.title,
        subtitle: `Show this voucher code at ${item.vendor} to collect your reward.`,
        pointsLabel: `${item.pointsCost} pts`,
        voucherCode: code,
        vendor: item.vendor,
      });
    } catch (err) {
      setErrorNotice(
        err instanceof Error ? err.message : 'Unable to redeem reward.'
      );
    } finally {
      setRedeemingId(null);
    }
  }

  return (
    <div className="pt-3 border-t border-white/10 space-y-4 text-xs">
      {/* Small Green Points & Micro-Rewards */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
            <Award className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Green Rewards</span>
          </span>
          <span
            key={`sidebar-pts-${pointsBumpKey}`}
            className={`font-mono font-bold tabular-nums text-emerald-400 whitespace-nowrap ${
              pointsBumpKey > 0 ? 'celebration-points-bump' : ''
            }`}
          >
            {currentPoints} pts
          </span>
        </div>

        <div className="text-[11px] text-slate-400 leading-snug">
          +10 pts Report · +25 pts Verify · +2 pts Scan
        </div>

        {!isAdmin && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
              <span className="truncate pr-2">
                {currentPoints >= nextReward.pointsCost
                  ? `Ready: ${nextReward.title}`
                  : `Next: ${nextReward.title}`}
              </span>
              <span className="font-mono shrink-0">
                {currentPoints}/{nextReward.pointsCost}
              </span>
            </div>
            <div className="h-1.5 w-full bg-white/12 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 to-teal-300 rounded-full transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {voucherNotice && (
          <div className="px-2.5 py-1.5 rounded-lg bg-emerald-950/80 border border-emerald-800 text-emerald-300 font-mono text-[11px] flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{voucherNotice}</span>
          </div>
        )}

        {errorNotice && (
          <div className="px-2.5 py-1.5 rounded-lg bg-rose-950/70 border border-rose-800 text-rose-300 text-[11px]">
            {errorNotice}
          </div>
        )}

        {!isAdmin && (
          <div className="space-y-1.5">
            {smallRewards.map((item) => {
              const canClaim = currentPoints >= item.pointsCost;
              const justUnlocked = highlightedRewardIds.includes(item.id);
              const isBusy = redeemingId === item.id;
              return (
                <div
                  key={item.id}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border transition-colors ${
                    justUnlocked
                      ? 'celebration-item-scale bg-emerald-900/60 border-emerald-400/70 ring-1 ring-emerald-300/60'
                      : 'bg-white/6 border-white/10 hover:bg-white/10'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-100 truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-emerald-400">
                      {item.pointsCost} pts
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy || !canClaim}
                    onClick={() => void handleQuickRedeem(item)}
                    className={`min-h-[32px] px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                      canClaim
                        ? 'bg-emerald-700 hover:bg-emerald-600 text-white'
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {isBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                    {canClaim ? 'Claim' : `${item.pointsCost - currentPoints} left`}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {!isAdmin && (
          <button
            type="button"
            onClick={onOpenRewardsPage}
            className="w-full min-h-[32px] inline-flex items-center justify-between text-[11px] font-medium text-emerald-400 hover:text-emerald-300 transition-colors"
          >
            <span>All rewards &amp; vouchers</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        )}
      </section>

      {/* Compact Live Campus Leaderboard */}
      <section className="pt-3 border-t border-white/10 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
            <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Leaderboard</span>
          </span>
          <span className="text-[11px] font-mono tabular-nums text-slate-400">
            Top {topLeaders.length}
          </span>
        </div>

        {topLeaders.length === 0 ? (
          <p className="text-[11px] text-slate-400 leading-relaxed">
            No points logged yet — verify a cleanup to rank first.
          </p>
        ) : (
          <div className="divide-y divide-slate-800/80">
            {topLeaders.map((entry, idx) => {
              const isMe = entry.uid === profile.uid;
              return (
                <div
                  key={entry.uid}
                  className={`py-1.5 flex items-center justify-between gap-2 ${
                    isMe ? 'text-emerald-300' : 'text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-4 text-[11px] font-mono font-bold tabular-nums shrink-0 ${
                        idx === 0 ? 'text-amber-400' : 'text-slate-400'
                      }`}
                    >
                      {idx + 1}.
                    </span>
                    <span className="truncate font-medium">
                      {entry.displayName}
                      {isMe ? ' (You)' : ''}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] font-semibold tabular-nums text-emerald-400 shrink-0">
                    {entry.greenPoints} pts
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {currentUserRank >= 4 && (
          <div className="pt-1 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-emerald-300">
            <span className="truncate">Your rank #{currentUserRank + 1}</span>
            <span className="font-mono tabular-nums shrink-0">
              {currentPoints} pts
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={onOpenRewardsPage}
          className="w-full min-h-[32px] inline-flex items-center justify-between text-[11px] font-medium text-slate-300 hover:text-white transition-colors"
        >
          <span>{isAdmin ? 'Open Daily Ledger' : 'Full leaderboard'}</span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
        </button>
      </section>
    </div>
  );
};
