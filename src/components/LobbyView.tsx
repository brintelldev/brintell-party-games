import { useState } from 'react';
import { BrintellMark, ChatQuoteIcon, RulerScaleIcon } from './Icons.js';

interface LobbyViewProps {
  connected: boolean;
  busy: boolean;
  error: string | null;
  onJoinRoom: (roomCode: string, name: string, squad: string) => Promise<boolean>;
  onCreateRoom: (hostPin?: string) => Promise<boolean>;
  onRejoinHost: (roomCode: string, hostPin: string) => Promise<boolean>;
  onClearError: () => void;
}

export function LobbyView({
  connected,
  busy,
  error,
  onJoinRoom,
  onCreateRoom,
  onRejoinHost,
  onClearError,
}: LobbyViewProps) {
  const initialRoomFromUrl = (() => {
    try {
      return (new URLSearchParams(window.location.search).get('room') || '')
        .trim()
        .toUpperCase();
    } catch {
      return '';
    }
  })();

  const [tab, setTab] = useState<'join' | 'host'>('join');
  const [roomCode, setRoomCode] = useState(initialRoomFromUrl);
  const [name, setName] = useState('');
  const [squad, setSquad] = useState('');
  const [hostPin, setHostPin] = useState('');
  const [hostRejoinMode, setHostRejoinMode] = useState(false);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    await onJoinRoom(roomCode, name, squad);
  };

  const handleHost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hostRejoinMode) await onRejoinHost(roomCode, hostPin);
    else await onCreateRoom(hostPin);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#0A0B0E]">
      <header className="border-b border-white/8">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <BrintellMark className="h-7 w-7 text-[#F4F5F7]" />
            <span className="text-base font-semibold tracking-tight text-[#F4F5F7]">
              Brintell
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-[#9BA3B4]">
            <span
              className={`h-2 w-2 rounded-full ${
                connected ? 'bg-[#34D399]' : 'bg-[#E5A93B]'
              }`}
            />
            <span>{connected ? 'Servidor conectado' : 'Reconectando'}</span>
          </div>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 px-5 py-10 sm:px-8 lg:grid-cols-12 lg:gap-14">
        {/* Left: Editorial Overview of the 2 Games */}
        <section className="space-y-8 lg:col-span-7">
          <div className="max-w-xl space-y-3">
            <h1 className="text-4xl font-semibold tracking-[-0.03em] text-[#F4F5F7] sm:text-5xl">
              Jogos da confraternização
            </h1>
            <p className="text-base leading-relaxed text-[#9BA3B4]">
              Entre uma única vez pelo celular e participe dos dois jogos ao vivo no telão da
              reunião, conectando todo o time interno e os squads alocados.
            </p>
          </div>

          <div className="divide-y divide-white/8 border-y border-white/8">
            <div className="flex items-start gap-4 py-5">
              <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#12141A] text-[#6B9BFF]">
                <ChatQuoteIcon className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#F4F5F7]">Quem Disse Isso?</h2>
                <p className="mt-1 text-sm leading-relaxed text-[#9BA3B4]">
                  Respostas anônimas rápidas e votação entre 4 suspeitos misturando squads —
                  ninguém fica de fora mesmo sem conhecer todos os colegas.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-4 py-5">
              <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#12141A] text-[#E5A93B]">
                <RulerScaleIcon className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#F4F5F7]">Do Dado à Decisão</h2>
                <p className="mt-1 text-sm leading-relaxed text-[#9BA3B4]">
                  Envie seu palpite numérico, analise a régua ordenada do time e aposte 2 fichas
                  na estimativa mais próxima da resposta real sem estourar.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Right: Join or Host Panel */}
        <section className="lg:col-span-5">
          <div className="studio-panel rounded-2xl p-6 sm:p-7">
            <div className="mb-6 flex border-b border-white/10">
              <button
                type="button"
                onClick={() => {
                  setTab('join');
                  onClearError();
                }}
                className={`flex-1 border-b-2 pb-3 text-sm font-medium transition ${
                  tab === 'join'
                    ? 'border-[#2E6BFF] text-[#F4F5F7]'
                    : 'border-transparent text-[#9BA3B4] hover:text-[#F4F5F7]'
                }`}
              >
                Entrar na sala
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('host');
                  onClearError();
                }}
                className={`flex-1 border-b-2 pb-3 text-sm font-medium transition ${
                  tab === 'host'
                    ? 'border-[#2E6BFF] text-[#F4F5F7]'
                    : 'border-transparent text-[#9BA3B4] hover:text-[#F4F5F7]'
                }`}
              >
                Abrir telão
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-5 rounded-xl border border-[#F06565]/35 bg-[#F06565]/10 px-3.5 py-2.5 text-sm text-[#FCA5A5]"
              >
                {error}
              </div>
            )}

            {tab === 'join' ? (
              <form onSubmit={handleJoin} className="space-y-4">
                <div>
                  <label
                    htmlFor="join-code"
                    className="mb-1.5 block text-sm font-medium text-[#D1D6E0]"
                  >
                    Código da sala
                  </label>
                  <input
                    id="join-code"
                    type="text"
                    required
                    maxLength={8}
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                    placeholder="BR7K2X"
                    className="w-full rounded-xl border border-white/12 bg-[#1A1D26] px-4 py-3 font-mono text-base uppercase tracking-[0.18em] text-[#F4F5F7] placeholder:text-[#666E80]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="join-name"
                    className="mb-1.5 block text-sm font-medium text-[#D1D6E0]"
                  >
                    Seu nome
                  </label>
                  <input
                    id="join-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={28}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Como aparecerá no telão"
                    className="w-full rounded-xl border border-white/12 bg-[#1A1D26] px-4 py-3 text-base text-[#F4F5F7] placeholder:text-[#666E80]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="join-squad"
                    className="mb-1.5 block text-sm font-medium text-[#D1D6E0]"
                  >
                    Squad ou cliente{' '}
                    <span className="font-normal text-[#9BA3B4]">(opcional)</span>
                  </label>
                  <input
                    id="join-squad"
                    type="text"
                    maxLength={24}
                    value={squad}
                    onChange={(e) => setSquad(e.target.value)}
                    placeholder="Ex: Interno, Cliente A"
                    className="w-full rounded-xl border border-white/12 bg-[#1A1D26] px-4 py-3 text-base text-[#F4F5F7] placeholder:text-[#666E80]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={!connected || busy}
                  className="studio-btn-primary mt-2 w-full rounded-xl py-3.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy ? 'Entrando...' : 'Entrar na sala'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleHost} className="space-y-4">
                <div className="flex items-center justify-between gap-2 text-sm text-[#9BA3B4]">
                  <span>
                    {hostRejoinMode
                      ? 'Retome uma sala existente com seu PIN.'
                      : 'Crie a sala para compartilhar na chamada.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setHostRejoinMode((v) => !v);
                      onClearError();
                    }}
                    className="shrink-0 font-medium text-[#6B9BFF] underline-offset-4 hover:underline"
                  >
                    {hostRejoinMode ? 'Criar nova' : 'Retomar sala'}
                  </button>
                </div>

                {hostRejoinMode && (
                  <div>
                    <label
                      htmlFor="host-room"
                      className="mb-1.5 block text-sm font-medium text-[#D1D6E0]"
                    >
                      Código da sala
                    </label>
                    <input
                      id="host-room"
                      type="text"
                      required
                      maxLength={8}
                      value={roomCode}
                      onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                      placeholder="BR7K2X"
                      className="w-full rounded-xl border border-white/12 bg-[#1A1D26] px-4 py-3 font-mono text-base uppercase tracking-[0.18em] text-[#F4F5F7] placeholder:text-[#666E80]"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="host-pin"
                    className="mb-1.5 block text-sm font-medium text-[#D1D6E0]"
                  >
                    PIN do apresentador{' '}
                    <span className="font-normal text-[#9BA3B4]">
                      {hostRejoinMode ? '(obrigatório)' : '(opcional)'}
                    </span>
                  </label>
                  <input
                    id="host-pin"
                    type="text"
                    required={hostRejoinMode}
                    maxLength={10}
                    value={hostPin}
                    onChange={(e) => setHostPin(e.target.value)}
                    placeholder="2026"
                    className="w-full rounded-xl border border-white/12 bg-[#1A1D26] px-4 py-3 font-mono text-base text-[#F4F5F7] placeholder:text-[#666E80]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={!connected || busy}
                  className="studio-btn-primary mt-2 w-full rounded-xl py-3.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy
                    ? 'Preparando...'
                    : hostRejoinMode
                      ? 'Reconectar ao telão'
                      : 'Abrir sala no telão'}
                </button>
              </form>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
