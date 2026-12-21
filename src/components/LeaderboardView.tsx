import { motion } from 'motion/react';
import type { PlayerInfo } from '../../shared/protocol.js';
import { CelebrationCanvas } from '../engine/CelebrationCanvas.js';
import { AwardIcon } from './Icons.js';

interface LeaderboardViewProps {
  players: PlayerInfo[];
  deltas?: Record<string, number>;
  podium?: boolean;
  title?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function LeaderboardView({
  players,
  deltas,
  podium = false,
  title = 'Placar geral',
  actionLabel,
  onAction,
}: LeaderboardViewProps) {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  const topThree = sorted.slice(0, 3);

  return (
    <div className="relative mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
      <CelebrationCanvas active={podium} />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {podium && (
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#E5A93B]/45 bg-[#E5A93B]/14 text-[#E5A93B]">
              <AwardIcon className="h-6 w-6" />
            </div>
          )}
          <h2 className="text-2xl font-semibold tracking-[-0.02em] text-[#F4F5F7] sm:text-3xl">
            {title}
          </h2>
        </div>

        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="studio-btn-primary rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            {actionLabel}
          </button>
        )}
      </div>

      {podium && topThree.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-3">
          {topThree.map((p, idx) => (
            <motion.div
              key={p.id}
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.1, duration: 0.4 }}
              className={`studio-panel flex flex-col justify-between rounded-2xl p-5 ${
                idx === 0 ? 'border-[#E5A93B]/55 bg-[#171614]' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`font-mono text-xs font-semibold ${
                    idx === 0 ? 'text-[#E5A93B]' : 'text-[#9BA3B4]'
                  }`}
                >
                  #{idx + 1} lugar
                </span>
                {p.squad && <span className="text-xs text-[#9BA3B4]">{p.squad}</span>}
              </div>
              <p className="mt-4 truncate text-xl font-semibold text-[#F4F5F7]">{p.name}</p>
              <p className="mt-2 font-mono text-2xl font-semibold text-[#E5A93B] tabular-nums">
                {p.score} pts
              </p>
            </motion.div>
          ))}
        </div>
      )}

      <div className="studio-panel divide-y divide-white/8 overflow-hidden rounded-2xl">
        {sorted.map((p, idx) => {
          const delta = deltas?.[p.id] || 0;
          return (
            <motion.div
              key={p.id}
              layout
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              className="flex items-center justify-between gap-4 px-5 py-3.5"
            >
              <div className="flex min-w-0 items-center gap-4">
                <span className="w-6 font-mono text-sm font-semibold text-[#9BA3B4] tabular-nums">
                  {idx + 1}
                </span>
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    p.connected ? 'bg-[#34D399]' : 'bg-[#666E80]'
                  }`}
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#F4F5F7]">{p.name}</p>
                  {p.squad && <p className="truncate text-xs text-[#9BA3B4]">{p.squad}</p>}
                </div>
              </div>

              <div className="flex items-center gap-3">
                {delta > 0 && (
                  <span className="rounded-md bg-[#34D399]/15 px-2 py-0.5 font-mono text-xs font-semibold text-[#34D399] tabular-nums">
                    +{delta}
                  </span>
                )}
                <span className="font-mono text-base font-semibold text-[#F4F5F7] tabular-nums">
                  {p.score} pts
                </span>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
