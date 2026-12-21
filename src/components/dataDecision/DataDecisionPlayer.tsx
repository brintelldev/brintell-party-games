import { useEffect, useState } from 'react';
import type { DataDecisionState, PlayerInfo } from '../../../shared/protocol.js';
import { soundEngine } from '../../engine/audio.js';
import { CheckIcon } from '../Icons.js';
import { LeaderboardView } from '../LeaderboardView.js';

interface DataDecisionPlayerProps {
  state: DataDecisionState;
  playerId: string;
  players: PlayerInfo[];
  onSubmitGuess: (value: number) => Promise<{ ok: boolean; error?: string }>;
  onSubmitBet: (
    allocations: Array<{ slotId: string; chips: number }>,
  ) => Promise<{ ok: boolean; error?: string }>;
}

export function DataDecisionPlayer({
  state,
  playerId,
  players,
  onSubmitGuess,
  onSubmitBet,
}: DataDecisionPlayerProps) {
  const [guessText, setGuessText] = useState('');
  const [chipMap, setChipMap] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);

  const hasGuessed = state.guessedPlayerIds.includes(playerId);
  const hasBet = state.betPlayerIds.includes(playerId);
  const totalChips = Object.values(chipMap).reduce((sum, n) => sum + n, 0);

  useEffect(() => {
    setGuessText('');
    setChipMap({});
  }, [state.roundIndex, state.phase]);

  if (state.phase === 'podium') {
    return <LeaderboardView players={players} podium title="Resultado final" />;
  }

  if (state.phase === 'guessing') {
    if (hasGuessed) {
      return (
        <div className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-3 px-4 py-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#34D399]/40 bg-[#34D399]/12 text-[#34D399]">
            <CheckIcon className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-semibold text-[#F4F5F7]">Palpite enviado</h2>
          <p className="text-sm text-[#9BA3B4]">
            Aguarde a régua de palpites abrir no telão para apostar suas 2 fichas.
          </p>
        </div>
      );
    }

    const handleGuessSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      const parsed = Number(guessText.replace(',', '.'));
      if (!Number.isFinite(parsed)) return;
      setSubmitting(true);
      const res = await onSubmitGuess(parsed);
      setSubmitting(false);
      if (res.ok) soundEngine.playClick();
    };

    return (
      <form
        onSubmit={handleGuessSubmit}
        className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 px-4 py-6"
      >
        <div className="studio-panel rounded-2xl p-5">
          <p className="text-xs text-[#9BA3B4]">
            Rodada {state.roundIndex + 1} de {state.totalRounds}
          </p>
          <h1 className="mt-2 text-xl font-semibold leading-snug text-[#F4F5F7]">
            {state.questionText}
          </h1>
        </div>

        <div>
          <label
            htmlFor="guess-input"
            className="mb-1.5 block text-sm font-medium text-[#D1D6E0]"
          >
            Seu palpite ({state.unit})
          </label>
          <input
            id="guess-input"
            type="number"
            step="any"
            required
            value={guessText}
            onChange={(e) => setGuessText(e.target.value)}
            placeholder="Digite um número"
            className="w-full rounded-xl border border-white/12 bg-[#1A1D26] px-4 py-3.5 font-mono text-2xl font-semibold text-[#F4F5F7] placeholder:text-[#666E80]"
          />
        </div>

        <button
          type="submit"
          disabled={submitting || !guessText.trim()}
          className="studio-btn-primary w-full rounded-xl py-3.5 text-sm font-semibold disabled:opacity-50"
        >
          {submitting ? 'Enviando...' : 'Confirmar palpite'}
        </button>
      </form>
    );
  }

  if (state.phase === 'reveal' && state.reveal) {
    const earned = state.reveal.deltas[playerId] || 0;
    return (
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 px-4 py-6">
        <div className="studio-panel rounded-2xl p-5">
          <p className="text-xs text-[#9BA3B4]">Resposta oficial</p>
          <p className="mt-1 font-mono text-3xl font-semibold text-[#E5A93B] tabular-nums">
            {state.reveal.trueAnswer.toLocaleString('pt-BR')} {state.unit}
          </p>
          <p className="mt-1 text-xs text-[#9BA3B4]">Fonte: {state.reveal.source}</p>
          {earned > 0 && (
            <p className="mt-4 font-mono text-sm font-semibold text-[#34D399]">
              Você ganhou +{earned} pts nesta rodada
            </p>
          )}
        </div>
        <p className="text-center text-sm text-[#9BA3B4]">
          Aguardando a próxima pergunta no telão.
        </p>
      </div>
    );
  }

  // Betting phase: allocate 1 or 2 chips across sorted ruler slots
  const adjustChip = (slotId: string, delta: 1 | -1) => {
    setChipMap((prev) => {
      const current = prev[slotId] || 0;
      const total = Object.values(prev).reduce((s, n) => s + n, 0);
      if (delta === 1 && total >= 2) return prev;
      if (delta === -1 && current <= 0) return prev;
      soundEngine.playChip();
      const next = { ...prev, [slotId]: current + delta };
      if (next[slotId] === 0) delete next[slotId];
      return next;
    });
  };

  const handleConfirmBet = async () => {
    const allocations = Object.entries(chipMap)
      .filter(([, chips]) => chips > 0)
      .map(([slotId, chips]) => ({ slotId, chips }));
    if (allocations.length === 0) return;
    setSubmitting(true);
    const res = await onSubmitBet(allocations);
    setSubmitting(false);
    if (res.ok) soundEngine.playClick();
  };

  if (hasBet) {
    return (
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-3 px-4 py-12 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#34D399]/40 bg-[#34D399]/12 text-[#34D399]">
          <CheckIcon className="h-6 w-6" />
        </div>
        <h2 className="text-xl font-semibold text-[#F4F5F7]">Aposta confirmada</h2>
        <p className="text-sm text-[#9BA3B4]">
          Acompanhe no telão a agulha revelar a resposta oficial.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-4 px-4 py-5">
      <div className="flex items-baseline justify-between gap-2">
        <h1 className="text-lg font-semibold text-[#F4F5F7]">Aposte suas fichas</h1>
        <span className="font-mono text-sm font-semibold text-[#E5A93B] tabular-nums">
          {2 - totalChips} de 2 disponíveis
        </span>
      </div>

      <div className="space-y-2">
        {state.rulerSlots.map((slot) => {
          const placed = chipMap[slot.id] || 0;
          return (
            <div
              key={slot.id}
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
                placed > 0
                  ? 'border-[#2E6BFF] bg-[#2E6BFF]/14'
                  : 'border-white/10 bg-[#12141A]'
              }`}
            >
              <div className="min-w-0">
                <p className="font-mono text-lg font-semibold text-[#F4F5F7] tabular-nums">
                  {slot.isAllOver
                    ? 'Todos passaram'
                    : slot.value?.toLocaleString('pt-BR')}
                </p>
                <p className="truncate text-xs text-[#9BA3B4]">
                  {slot.isAllOver
                    ? 'Se todos chutaram alto demais'
                    : slot.authors.map((a) => a.playerName).join(', ')}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  aria-label={`Remover ficha de ${slot.isAllOver ? 'Todos passaram' : slot.value}`}
                  disabled={placed === 0}
                  onClick={() => adjustChip(slot.id, -1)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/12 bg-[#1A1D26] font-mono text-base font-semibold text-[#F4F5F7] disabled:opacity-35"
                >
                  −
                </button>
                <span className="w-5 text-center font-mono text-sm font-semibold text-[#F4F5F7] tabular-nums">
                  {placed}
                </span>
                <button
                  type="button"
                  aria-label={`Adicionar ficha em ${slot.isAllOver ? 'Todos passaram' : slot.value}`}
                  disabled={totalChips >= 2}
                  onClick={() => adjustChip(slot.id, 1)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/12 bg-[#1A1D26] font-mono text-base font-semibold text-[#F4F5F7] disabled:opacity-35"
                >
                  +
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        disabled={totalChips === 0 || submitting}
        onClick={() => void handleConfirmBet()}
        className="studio-btn-gold mt-auto w-full rounded-xl py-3.5 text-sm font-semibold disabled:opacity-45"
      >
        {submitting ? 'Confirmando...' : `Confirmar aposta (${totalChips} ficha${totalChips === 1 ? '' : 's'})`}
      </button>
    </div>
  );
}
