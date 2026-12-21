import { useEffect, useState } from 'react';
import type { PlayerInfo, WhoSaidState } from '../../../shared/protocol.js';
import { soundEngine } from '../../engine/audio.js';
import { CheckIcon } from '../Icons.js';
import { LeaderboardView } from '../LeaderboardView.js';

interface WhoSaidPlayerProps {
  state: WhoSaidState;
  playerId: string;
  players: PlayerInfo[];
  isCurrentAuthor: boolean;
  onSubmitAnswers: (answers: string[]) => Promise<{ ok: boolean; error?: string }>;
  onVote: (suspectId: string) => Promise<{ ok: boolean; error?: string }>;
}

export function WhoSaidPlayer({
  state,
  playerId,
  players,
  isCurrentAuthor,
  onSubmitAnswers,
  onVote,
}: WhoSaidPlayerProps) {
  const [answers, setAnswers] = useState<string[]>(() => state.prompts.map(() => ''));
  const [selectedSuspect, setSelectedSuspect] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const hasSubmitted = state.submittedPlayerIds.includes(playerId);
  const hasVoted = state.votedPlayerIds.includes(playerId);

  useEffect(() => {
    setAnswers((prev) =>
      prev.length === state.prompts.length ? prev : state.prompts.map(() => ''),
    );
  }, [state.prompts]);

  useEffect(() => {
    setSelectedSuspect(null);
  }, [state.currentCardIndex, state.phase]);

  if (state.phase === 'podium') {
    return <LeaderboardView players={players} podium title="Resultado final" />;
  }

  if (state.phase === 'collecting') {
    if (hasSubmitted) {
      return (
        <div className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-3 px-4 py-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#34D399]/40 bg-[#34D399]/12 text-[#34D399]">
            <CheckIcon className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-semibold text-[#F4F5F7]">Respostas enviadas</h2>
          <p className="text-sm text-[#9BA3B4]">
            Aguarde o apresentador encerrar a coleta no telão para começar a votação.
          </p>
        </div>
      );
    }

    const handleSend = async (e: React.FormEvent) => {
      e.preventDefault();
      setSubmitting(true);
      const res = await onSubmitAnswers(answers);
      setSubmitting(false);
      if (res.ok) soundEngine.playClick();
    };

    return (
      <form
        onSubmit={handleSend}
        className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 px-4 py-6"
      >
        <div>
          <h1 className="text-2xl font-semibold text-[#F4F5F7]">Suas respostas anônimas</h1>
          <p className="mt-1 text-sm text-[#9BA3B4]">
            Responda de forma curta e divertida. Ninguém saberá quem escreveu até a revelação.
          </p>
        </div>

        <div className="space-y-4">
          {state.prompts.map((prompt, idx) => (
            <div key={idx} className="studio-panel rounded-xl p-4">
              <label
                htmlFor={`who-prompt-${idx}`}
                className="mb-2 block text-sm font-medium text-[#F4F5F7]"
              >
                {prompt}
              </label>
              <textarea
                id={`who-prompt-${idx}`}
                rows={2}
                maxLength={120}
                value={answers[idx] || ''}
                onChange={(e) => {
                  const next = [...answers];
                  next[idx] = e.target.value;
                  setAnswers(next);
                }}
                placeholder="Escreva aqui (até 120 caracteres)"
                className="w-full resize-none rounded-lg border border-white/12 bg-[#1A1D26] px-3 py-2.5 text-sm text-[#F4F5F7] placeholder:text-[#666E80]"
              />
            </div>
          ))}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="studio-btn-primary w-full rounded-xl py-3.5 text-sm font-semibold disabled:opacity-50"
        >
          {submitting ? 'Enviando...' : 'Enviar respostas'}
        </button>
      </form>
    );
  }

  if (state.phase === 'reveal' && state.reveal) {
    const earned = state.reveal.deltas[playerId] || 0;
    return (
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 px-4 py-6">
        <div className="studio-panel rounded-2xl p-5">
          <p className="text-xs text-[#9BA3B4]">{state.currentPrompt}</p>
          <p className="mt-2 text-lg font-semibold text-[#F4F5F7]">“{state.currentAnswer}”</p>
          <div className="mt-4 border-t border-white/10 pt-4">
            <p className="text-xs text-[#9BA3B4]">Autor real</p>
            <p className="text-xl font-semibold text-[#E5A93B]">{state.reveal.authorName}</p>
          </div>
          {earned > 0 && (
            <p className="mt-3 font-mono text-sm font-semibold text-[#34D399]">
              Você ganhou +{earned} pts nesta rodada
            </p>
          )}
        </div>
        <p className="text-center text-sm text-[#9BA3B4]">
          Olhe para o telão para a próxima frase.
        </p>
      </div>
    );
  }

  // Voting phase
  const handlePick = async (suspectId: string) => {
    if (hasVoted || submitting) return;
    setSubmitting(true);
    setSelectedSuspect(suspectId);
    const res = await onVote(suspectId);
    setSubmitting(false);
    if (res.ok) soundEngine.playClick();
  };

  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 px-4 py-6">
      <div className="studio-panel rounded-2xl p-5">
        <p className="text-xs text-[#9BA3B4]">{state.currentPrompt}</p>
        <p className="mt-2 text-xl font-semibold leading-snug text-[#F4F5F7]">
          “{state.currentAnswer}”
        </p>
      </div>

      {isCurrentAuthor && (
        <div className="rounded-xl border border-[#E5A93B]/45 bg-[#E5A93B]/12 px-4 py-3 text-xs text-[#F3C969]">
          Esta resposta é sua. Toque em qualquer opção abaixo para disfarçar e não se entregar!
        </div>
      )}

      <div className="grid gap-2.5">
        {state.suspects.map((suspect) => {
          const picked = selectedSuspect === suspect.id;
          return (
            <button
              key={suspect.id}
              type="button"
              disabled={hasVoted || submitting}
              onClick={() => void handlePick(suspect.id)}
              className={`flex items-center justify-between rounded-xl border px-4 py-4 text-left transition ${
                picked
                  ? 'border-[#2E6BFF] bg-[#2E6BFF] text-white'
                  : 'border-white/10 bg-[#141720] text-[#F4F5F7] hover:border-white/25 disabled:opacity-60'
              }`}
            >
              <div>
                <p className="text-base font-semibold">{suspect.name}</p>
                {suspect.squad && (
                  <p className={`text-xs ${picked ? 'text-white/80' : 'text-[#9BA3B4]'}`}>
                    {suspect.squad}
                  </p>
                )}
              </div>
              {picked && <CheckIcon className="h-5 w-5" />}
            </button>
          );
        })}
      </div>

      {hasVoted && (
        <p className="text-center text-sm text-[#9BA3B4]">
          Voto registrado. Aguardando revelação no telão.
        </p>
      )}
    </div>
  );
}
