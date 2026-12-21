import { usePartySocket } from './hooks/usePartySocket.js';
import { HubHostBar } from './components/HubHostBar.js';
import {
  BrintellMark,
  ChatQuoteIcon,
  LogOutIcon,
  RulerScaleIcon,
} from './components/Icons.js';
import { LeaderboardView } from './components/LeaderboardView.js';
import { LobbyView } from './components/LobbyView.js';
import { DataDecisionHost } from './components/dataDecision/DataDecisionHost.js';
import { DataDecisionPlayer } from './components/dataDecision/DataDecisionPlayer.js';
import { WhoSaidHost } from './components/whoSaid/WhoSaidHost.js';
import { WhoSaidPlayer } from './components/whoSaid/WhoSaidPlayer.js';

export function App() {
  const party = usePartySocket();

  if (party.role === 'lobby' || !party.room) {
    return (
      <LobbyView
        connected={party.connected}
        busy={party.busy}
        error={party.error}
        onJoinRoom={party.joinRoom}
        onCreateRoom={party.createRoom}
        onRejoinHost={party.rejoinHost}
        onClearError={party.clearError}
      />
    );
  }

  const room = party.room;

  // =========================================================================
  // HOST BROADCAST VIEW (16:9 Telão)
  // =========================================================================
  if (party.role === 'host') {
    return (
      <div className="flex min-h-screen flex-col bg-[#0A0B0E]">
        <HubHostBar
          room={room}
          hostPin={party.hostPin}
          onReturnHub={() => void party.returnToHub()}
          onResetScores={() => void party.resetScores()}
          onLeave={party.leaveRoom}
        />

        {party.error && (
          <div className="mx-auto mt-3 w-full max-w-6xl px-4 sm:px-6">
            <div
              role="alert"
              className="rounded-xl border border-[#F06565]/35 bg-[#F06565]/10 px-4 py-2.5 text-sm text-[#FCA5A5]"
            >
              {party.error}
            </div>
          </div>
        )}

        {room.activeGame === 'who_said' && room.whoSaid ? (
          <WhoSaidHost
            state={room.whoSaid}
            players={room.players}
            onBeginVoting={party.beginWhoVoting}
            onReveal={party.revealWhoRound}
            onNext={party.nextWhoRound}
            onReturnHub={() => void party.returnToHub()}
          />
        ) : room.activeGame === 'data_to_decision' && room.dataDecision ? (
          <DataDecisionHost
            state={room.dataDecision}
            players={room.players}
            onBeginBetting={party.beginDataBetting}
            onReveal={party.revealDataRound}
            onNext={party.nextDataRound}
            onReturnHub={() => void party.returnToHub()}
          />
        ) : (
          /* Hub Game Selector */
          <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 py-8 sm:px-6">
            <div className="space-y-2">
              <h1 className="text-3xl font-semibold tracking-[-0.03em] text-[#F4F5F7]">
                Escolha o jogo da rodada
              </h1>
              <p className="text-base text-[#9BA3B4]">
                Os participantes conectados entram automaticamente quando você iniciar qualquer um
                dos jogos abaixo.
              </p>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              <div className="studio-panel flex flex-col justify-between rounded-2xl p-6">
                <div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-[#1A1D26] text-[#6B9BFF]">
                    <ChatQuoteIcon className="h-5 w-5" />
                  </div>
                  <h2 className="mt-4 text-xl font-semibold text-[#F4F5F7]">
                    Quem Disse Isso?
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[#9BA3B4]">
                    Coleta anônima de 3 frases rápidas e votação entre 4 suspeitos misturando
                    squads. Ideal para quebrar o gelo entre o time interno e os clientes.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void party.startWhoSaid()}
                  className="studio-btn-primary mt-6 w-full rounded-xl py-3 text-sm font-semibold"
                >
                  Iniciar Quem Disse Isso?
                </button>
              </div>

              <div className="studio-panel flex flex-col justify-between rounded-2xl p-6">
                <div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-[#1A1D26] text-[#E5A93B]">
                    <RulerScaleIcon className="h-5 w-5" />
                  </div>
                  <h2 className="mt-4 text-xl font-semibold text-[#F4F5F7]">
                    Do Dado à Decisão
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[#9BA3B4]">
                    5 rodadas de estimativas numéricas com régua ordenada ao vivo e apostas de 2
                    fichas. Todos competem em igualdade, sem depender de piadas internas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void party.startDataDecision(5)}
                  className="studio-btn-gold mt-6 w-full rounded-xl py-3 text-sm font-semibold"
                >
                  Iniciar Do Dado à Decisão
                </button>
              </div>
            </div>

            {room.players.length > 0 && (
              <LeaderboardView players={room.players} title="Participantes conectados" />
            )}
          </main>
        )}
      </div>
    );
  }

  // =========================================================================
  // PLAYER MOBILE VIEW
  // =========================================================================
  const me = room.players.find((p) => p.id === party.playerId);

  return (
    <div className="flex min-h-screen flex-col bg-[#0A0B0E]">
      <header className="border-b border-white/8 bg-[#0E1015]">
        <div className="mx-auto flex w-full max-w-lg items-center justify-between gap-2 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrintellMark className="h-6 w-6 shrink-0 text-[#F4F5F7]" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-semibold text-[#F4F5F7]">
                  {party.playerName}
                </span>
                <span className="rounded bg-[#1A1D26] px-1.5 py-0.5 font-mono text-[11px] text-[#9BA3B4]">
                  {room.code}
                </span>
              </div>
              <p className="font-mono text-xs text-[#9BA3B4] tabular-nums">
                {me?.score ?? 0} pts{party.playerSquad ? ` · ${party.playerSquad}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={party.leaveRoom}
            className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-[#9BA3B4] hover:bg-white/6 hover:text-[#F4F5F7]"
          >
            <LogOutIcon className="h-4 w-4" />
            <span>Sair</span>
          </button>
        </div>
      </header>

      {party.error && (
        <div className="mx-auto mt-3 w-full max-w-lg px-4">
          <div
            role="alert"
            className="rounded-xl border border-[#F06565]/35 bg-[#F06565]/10 px-3.5 py-2 text-xs text-[#FCA5A5]"
          >
            {party.error}
          </div>
        </div>
      )}

      {room.activeGame === 'who_said' && room.whoSaid ? (
        <WhoSaidPlayer
          state={room.whoSaid}
          playerId={party.playerId}
          players={room.players}
          isCurrentAuthor={party.isCurrentAuthor}
          onSubmitAnswers={party.submitWhoAnswers}
          onVote={party.voteWhoSuspect}
        />
      ) : room.activeGame === 'data_to_decision' && room.dataDecision ? (
        <DataDecisionPlayer
          state={room.dataDecision}
          playerId={party.playerId}
          players={room.players}
          onSubmitGuess={party.submitDataGuess}
          onSubmitBet={party.submitDataBet}
        />
      ) : (
        <main className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-3 px-4 py-12 text-center">
          <h1 className="text-2xl font-semibold text-[#F4F5F7]">Você está na sala</h1>
          <p className="max-w-xs text-sm leading-relaxed text-[#9BA3B4]">
            Aguarde o apresentador escolher entre Quem Disse Isso? ou Do Dado à Decisão no telão.
          </p>
        </main>
      )}
    </div>
  );
}

export default App;
