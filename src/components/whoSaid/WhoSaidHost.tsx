import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { motion } from 'motion/react';
import type { PlayerInfo, WhoSaidState } from '../../../shared/protocol.js';
import { LeaderboardView } from '../LeaderboardView.js';

interface WhoSaidHostProps {
  state: WhoSaidState;
  players: PlayerInfo[];
  onBeginVoting: () => Promise<boolean>;
  onReveal: () => Promise<boolean>;
  onNext: () => Promise<boolean>;
  onReturnHub: () => void;
}

export function WhoSaidHost({
  state,
  players,
  onBeginVoting,
  onReveal,
  onNext,
  onReturnHub,
}: WhoSaidHostProps) {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const quoteRef = useRef<HTMLDivElement | null>(null);
  const onlineCount = players.filter((p) => p.connected).length;

  useEffect(() => {
    if (!state.phaseEndsAt) {
      setSecondsLeft(0);
      return;
    }
    const update = () => {
      setSecondsLeft(Math.max(0, Math.ceil((state.phaseEndsAt! - Date.now()) / 1000)));
    };
    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [state.phaseEndsAt]);

  useEffect(() => {
    if ((state.phase === 'voting' || state.phase === 'reveal') && quoteRef.current) {
      gsap.fromTo(
        quoteRef.current,
        { y: 14, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.45, ease: 'power3.out', clearProps: 'transform' },
      );
    }
  }, [state.phase, state.currentCardIndex]);

  if (state.phase === 'podium') {
    return (
      <LeaderboardView
        players={players}
        podium
        title="Pódio final — Quem Disse Isso?"
        actionLabel="Voltar ao seletor de jogos"
        onAction={onReturnHub}
      />
    );
  }

  if (state.phase === 'collecting') {
    const submitted = state.submittedPlayerIds.length;
    const progress = onlineCount > 0 ? Math.min(100, Math.round((submitted / onlineCount) * 100)) : 0;

    return (
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-8 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <h1 className="text-3xl font-semibold tracking-[-0.03em] text-[#F4F5F7] sm:text-4xl">
              Quem Disse Isso?
            </h1>
            <p className="text-base text-[#9BA3B4]">
              A equipe está enviando respostas anônimas no celular. Você pode avançar assim que
              tiver respostas suficientes.
            </p>
          </div>
          <div className="font-mono text-3xl font-semibold text-[#F4F5F7] tabular-nums">
            {secondsLeft}s
          </div>
        </div>

        <div className="studio-panel rounded-2xl p-6">
          <div className="mb-3 flex items-center justify-between text-sm">
            <span className="font-medium text-[#D1D6E0]">Respostas recebidas</span>
            <span className="font-mono font-semibold text-[#F4F5F7] tabular-nums">
              {submitted} / {Math.max(onlineCount, submitted)} participantes
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#1A1D26]">
            <motion.div
              className="h-full rounded-full bg-[#2E6BFF]"
              initial={{ width: 0 }}
              animate={{ width: `${progress}%` }}
              transition={{ duration: 0.35 }}
            />
          </div>

          <div className="mt-6 space-y-2.5 border-t border-white/8 pt-5">
            <p className="text-xs font-medium text-[#9BA3B4]">Perguntas desta rodada</p>
            {state.prompts.map((prompt, idx) => (
              <p key={idx} className="text-sm text-[#D1D6E0]">
                <span className="mr-2 font-mono text-xs text-[#666E80]">{idx + 1}.</span>
                {prompt}
              </p>
            ))}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={submitted === 0}
            onClick={() => void onBeginVoting()}
            className="studio-btn-primary rounded-xl px-6 py-3.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-45"
          >
            Encerrar coleta e iniciar votação
          </button>
        </div>
      </main>
    );
  }

  // Voting & Reveal Broadcast Stage
  const isReveal = state.phase === 'reveal';
  const totalNonAuthorVotes = state.reveal
    ? state.reveal.breakdown.reduce((sum, b) => sum + b.votes, 0)
    : 0;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-between gap-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-semibold text-[#F4F5F7]">Quem Disse Isso?</h1>
          <span className="font-mono text-xs text-[#9BA3B4] tabular-nums">
            Frase {state.currentCardIndex + 1} de {state.totalCards}
          </span>
        </div>

        <div className="flex items-center gap-4">
          {!isReveal && (
            <>
              <span className="font-mono text-sm text-[#9BA3B4] tabular-nums">
                {state.votedPlayerIds.length} votos
              </span>
              <span className="font-mono text-2xl font-semibold text-[#F4F5F7] tabular-nums">
                {secondsLeft}s
              </span>
            </>
          )}
        </div>
      </div>

      {/* Editorial Quote Centerpiece */}
      <div
        ref={quoteRef}
        className="studio-panel rounded-2xl px-7 py-9 sm:px-10 sm:py-12"
      >
        <p className="text-sm text-[#9BA3B4]">{state.currentPrompt}</p>
        <blockquote className="mt-4 max-w-4xl text-3xl font-semibold leading-snug tracking-[-0.025em] text-[#F4F5F7] sm:text-4xl">
          “{state.currentAnswer}”
        </blockquote>

        {isReveal && state.reveal && (
          <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-white/10 pt-5">
            <span className="text-sm text-[#9BA3B4]">Autor real:</span>
            <span className="text-xl font-semibold text-[#E5A93B]">
              {state.reveal.authorName}
            </span>
            {state.reveal.authorSquad && (
              <span className="rounded-md bg-[#1A1D26] px-2.5 py-0.5 text-xs text-[#D1D6E0]">
                {state.reveal.authorSquad}
              </span>
            )}
            {state.reveal.disguiseBonusAwarded && (
              <span className="rounded-md border border-[#E5A93B]/45 bg-[#E5A93B]/14 px-2.5 py-0.5 text-xs font-medium text-[#F3C969]">
                Mestre do disfarce (+50 pts)
              </span>
            )}
          </div>
        )}
      </div>

      {/* 4 Cross-Squad Suspects */}
      <div className="grid gap-3 sm:grid-cols-2">
        {state.suspects.map((suspect) => {
          const item = state.reveal?.breakdown.find((b) => b.suspectId === suspect.id);
          const pct =
            item && totalNonAuthorVotes > 0
              ? Math.round((item.votes / totalNonAuthorVotes) * 100)
              : 0;
          const isWinner = Boolean(item?.isAuthor);

          return (
            <div
              key={suspect.id}
              className={`relative overflow-hidden rounded-xl border p-4 transition ${
                isWinner
                  ? 'border-[#E5A93B] bg-[#E5A93B]/12'
                  : 'border-white/10 bg-[#12141A]'
              }`}
            >
              {isReveal && (
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={{ duration: 0.6, ease: 'easeOut' }}
                  className={`absolute inset-y-0 left-0 ${
                    isWinner ? 'bg-[#E5A93B]/18' : 'bg-white/5'
                  }`}
                />
              )}
              <div className="relative flex items-center justify-between gap-3">
                <div>
                  <p className="text-base font-semibold text-[#F4F5F7]">{suspect.name}</p>
                  {suspect.squad && (
                    <p className="text-xs text-[#9BA3B4]">{suspect.squad}</p>
                  )}
                </div>
                {isReveal && item && (
                  <span className="font-mono text-sm font-semibold text-[#F4F5F7] tabular-nums">
                    {item.votes} ({pct}%)
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Host Primary Action */}
      <div className="flex justify-end">
        {!isReveal ? (
          <button
            type="button"
            onClick={() => void onReveal()}
            className="studio-btn-gold rounded-xl px-6 py-3.5 text-sm font-semibold"
          >
            Revelar autor
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void onNext()}
            className="studio-btn-primary rounded-xl px-6 py-3.5 text-sm font-semibold"
          >
            {state.currentCardIndex + 1 >= state.totalCards
              ? 'Ver pódio final'
              : 'Próxima frase'}
          </button>
        )}
      </div>
    </main>
  );
}
