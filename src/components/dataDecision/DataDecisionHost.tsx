import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { motion } from 'motion/react';
import type { DataDecisionState, PlayerInfo } from '../../../shared/protocol.js';
import { LeaderboardView } from '../LeaderboardView.js';

interface DataDecisionHostProps {
  state: DataDecisionState;
  players: PlayerInfo[];
  onBeginBetting: () => Promise<boolean>;
  onReveal: () => Promise<boolean>;
  onNext: () => Promise<boolean>;
  onReturnHub: () => void;
}

export function DataDecisionHost({
  state,
  players,
  onBeginBetting,
  onReveal,
  onNext,
  onReturnHub,
}: DataDecisionHostProps) {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const needleRef = useRef<HTMLDivElement | null>(null);
  const onlineCount = players.filter((p) => p.connected).length;

  useEffect(() => {
    if (!state.phaseEndsAt) {
      setSecondsLeft(0);
      return;
    }
    const tick = () => {
      setSecondsLeft(Math.max(0, Math.ceil((state.phaseEndsAt! - Date.now()) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [state.phaseEndsAt]);

  // GSAP dramatic needle sweep on answer reveal. The ruler wraps into rows, so the
  // target is measured from the winning card, not derived from its index.
  useEffect(() => {
    const needle = needleRef.current;
    const winner = needle?.parentElement?.querySelector<HTMLElement>('[data-winner]');
    if (state.phase !== 'reveal' || !needle || !winner) return;
    const target = () => ({ left: winner.offsetLeft + winner.offsetWidth / 2, top: winner.offsetTop });

    gsap.fromTo(
      needle,
      { left: 0, top: target().top, opacity: 0 },
      { ...target(), opacity: 1, duration: 1.05, ease: 'power3.out' },
    );
    const realign = () => gsap.set(needle, target());
    window.addEventListener('resize', realign);
    return () => window.removeEventListener('resize', realign);
  }, [state.phase, state.reveal, state.rulerSlots]);

  if (state.phase === 'podium') {
    return (
      <LeaderboardView
        players={players}
        podium
        title="Pódio final — Do Dado à Decisão"
        actionLabel="Voltar ao seletor de jogos"
        onAction={onReturnHub}
      />
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-between gap-6 px-4 py-6 sm:px-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-semibold text-[#F4F5F7]">Do Dado à Decisão</h1>
          <span className="font-mono text-xs text-[#9BA3B4] tabular-nums">
            Rodada {state.roundIndex + 1} de {state.totalRounds}
          </span>
        </div>

        {state.phase !== 'reveal' && (
          <div className="flex items-center gap-4">
            <span className="font-mono text-sm text-[#9BA3B4] tabular-nums">
              {state.phase === 'guessing'
                ? `${state.guessedPlayerIds.length} / ${Math.max(onlineCount, state.guessedPlayerIds.length)} palpites`
                : `${state.betPlayerIds.length} / ${Math.max(onlineCount, state.betPlayerIds.length)} apostas`}
            </span>
            <span className="font-mono text-2xl font-semibold text-[#F4F5F7] tabular-nums">
              {secondsLeft}s
            </span>
          </div>
        )}
      </div>

      {/* Question Headline */}
      <section className="studio-panel rounded-2xl px-7 py-8 sm:px-10">
        <p className="text-xs font-medium text-[#9BA3B4]">
          {state.phase === 'guessing'
            ? 'Fase 1: envie seu palpite numérico pelo celular'
            : state.phase === 'betting'
              ? 'Fase 2: aposte 2 fichas no palpite mais próximo sem ultrapassar'
              : 'Resposta oficial'}
        </p>
        <h2 className="mt-3 max-w-4xl text-2xl font-semibold leading-snug tracking-[-0.025em] text-[#F4F5F7] sm:text-4xl">
          {state.questionText}
        </h2>

        {state.phase === 'reveal' && state.reveal && (
          <div className="mt-6 flex flex-wrap items-baseline gap-4 border-t border-white/10 pt-5">
            <span
              data-testid="data-true-answer"
              className="font-mono text-4xl font-semibold text-[#E5A93B] tabular-nums"
            >
              {state.reveal.trueAnswer.toLocaleString('pt-BR')} {state.unit}
            </span>
            <span className="text-sm text-[#9BA3B4]">Fonte: {state.reveal.source}</span>
          </div>
        )}
      </section>

      {/* Guessing Progress OR Live Ordered Decision Ruler */}
      {state.phase === 'guessing' ? (
        <div className="studio-panel flex flex-col items-center justify-center gap-3 rounded-2xl py-12 text-center">
          <p className="font-mono text-4xl font-semibold text-[#F4F5F7] tabular-nums">
            {state.guessedPlayerIds.length}
          </p>
          <p className="text-sm text-[#9BA3B4]">
            {state.guessedPlayerIds.length === 1
              ? 'palpite enviado até agora'
              : 'palpites enviados até agora'}
          </p>
        </div>
      ) : (
        <section className="relative pt-6">
          {/* GSAP Sweep Needle during reveal */}
          {state.phase === 'reveal' && (
            <div
              ref={needleRef}
              data-testid="data-needle"
              className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-md bg-[#E5A93B] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#0A0B0E] tabular-nums opacity-0"
            >
              {state.reveal?.trueAnswer.toLocaleString('pt-BR')}
            </div>
          )}

          {/* Ordered Ruler Slots */}
          <div className="grid gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
            {state.rulerSlots.map((slot) => {
              const chips = state.slotChipCounts[slot.id] || 0;
              const isWinner =
                state.phase === 'reveal' && state.reveal?.winningSlotId === slot.id;

              return (
                <motion.div
                  key={slot.id}
                  layout
                  layoutId={slot.id}
                  data-slot={slot.id}
                  data-winner={isWinner || undefined}
                  transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                  className={`flex flex-col justify-between rounded-xl border p-4 ${
                    isWinner
                      ? 'border-[#E5A93B] bg-[#E5A93B]/15'
                      : slot.isAllOver
                        ? 'border-white/15 bg-[#151822]'
                        : 'border-white/10 bg-[#12141A]'
                  }`}
                >
                  <div>
                    <p
                      className={`font-mono text-2xl font-semibold tabular-nums ${
                        isWinner ? 'text-[#E5A93B]' : 'text-[#F4F5F7]'
                      }`}
                    >
                      {slot.isAllOver
                        ? 'Todos passaram'
                        : slot.value?.toLocaleString('pt-BR')}
                    </p>
                    <p className="mt-1.5 text-xs text-[#9BA3B4]">
                      {slot.isAllOver
                        ? 'Paga 150 pts/ficha'
                        : slot.authors.map((a) => a.playerName).join(', ')}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-white/8 pt-2.5 text-xs">
                    <span className="text-[#9BA3B4]">Fichas</span>
                    <span className="font-mono font-semibold text-[#F4F5F7] tabular-nums">
                      {chips}
                    </span>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </section>
      )}

      {/* Host Controls */}
      <div className="flex justify-end">
        {state.phase === 'guessing' ? (
          <button
            type="button"
            onClick={() => void onBeginBetting()}
            className="studio-btn-primary rounded-xl px-6 py-3.5 text-sm font-semibold"
          >
            Mostrar régua e abrir apostas
          </button>
        ) : state.phase === 'betting' ? (
          <button
            type="button"
            onClick={() => void onReveal()}
            className="studio-btn-gold rounded-xl px-6 py-3.5 text-sm font-semibold"
          >
            Revelar resposta oficial
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void onNext()}
            className="studio-btn-primary rounded-xl px-6 py-3.5 text-sm font-semibold"
          >
            {state.roundIndex + 1 >= state.totalRounds
              ? 'Ver pódio final'
              : 'Próxima pergunta'}
          </button>
        )}
      </div>
    </main>
  );
}
