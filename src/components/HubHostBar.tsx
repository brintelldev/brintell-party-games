import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import type { RoomSnapshot } from '../../shared/protocol.js';
import { soundEngine } from '../engine/audio.js';
import {
  BrintellMark,
  CheckIcon,
  CloseIcon,
  CopyIcon,
  GridHubIcon,
  LogOutIcon,
  QrCodeIcon,
  VolumeOffIcon,
  VolumeOnIcon,
} from './Icons.js';

interface HubHostBarProps {
  room: RoomSnapshot;
  hostPin: string;
  onReturnHub: () => void;
  onResetScores: () => void;
  onLeave: () => void;
}

export function HubHostBar({
  room,
  hostPin,
  onReturnHub,
  onResetScores,
  onLeave,
}: HubHostBarProps) {
  const [muted, setMuted] = useState(() => soundEngine.isMuted());
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [showPin, setShowPin] = useState(false);

  const joinUrl = useMemo(() => {
    const url = new URL(window.location.href);
    url.search = `?room=${room.code}`;
    url.hash = '';
    return url.toString();
  }, [room.code]);

  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(joinUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#0A0B0E', light: '#F4F5F7' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [joinUrl]);

  const onlineCount = room.players.filter((p) => p.connected).length;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  return (
    <>
      <header className="border-b border-white/8 bg-[#0E1015]">
        <div className="mx-auto flex w-full max-w-[1480px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-3.5">
            <div className="flex items-center gap-2.5">
              <BrintellMark className="h-6 w-6 text-[#F4F5F7]" />
              <span className="text-sm font-semibold tracking-tight text-[#F4F5F7]">
                Brintell Games
              </span>
            </div>

            <span className="hidden h-4 w-px bg-white/12 sm:block" />

            <button
              type="button"
              onClick={handleCopy}
              title="Copiar link de convite"
              className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#1A1D26] px-2.5 py-1 text-xs transition hover:border-white/25"
            >
              <span className="text-[#9BA3B4]">Sala</span>
              <span
                data-testid="room-code"
                className="font-mono text-sm font-semibold tracking-[0.16em] text-[#F4F5F7]"
              >
                {room.code}
              </span>
              {copied ? (
                <CheckIcon className="h-3.5 w-3.5 text-[#34D399]" />
              ) : (
                <CopyIcon className="h-3.5 w-3.5 text-[#9BA3B4]" />
              )}
            </button>

            <span className="font-mono text-xs text-[#9BA3B4] tabular-nums">
              {onlineCount} online
            </span>

            <button
              type="button"
              onClick={() => setShowPin((v) => !v)}
              className="font-mono text-xs text-[#666E80] tabular-nums hover:text-[#F4F5F7]"
            >
              {showPin ? 'Ocultar PIN' : 'Mostrar PIN'}
            </button>
            {showPin && (
              <span className="font-mono text-xs text-[#9BA3B4] tabular-nums">PIN {hostPin}</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {room.activeGame !== 'hub' && (
              <button
                type="button"
                onClick={onReturnHub}
                className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#1A1D26] px-3 py-1.5 text-xs font-medium text-[#F4F5F7] hover:border-white/25"
              >
                <GridHubIcon className="h-3.5 w-3.5 text-[#9BA3B4]" />
                <span>Trocar jogo</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowQr(true)}
              className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#1A1D26] px-3 py-1.5 text-xs font-medium text-[#F4F5F7] hover:border-white/25"
            >
              <QrCodeIcon className="h-4 w-4 text-[#9BA3B4]" />
              <span>QR Code</span>
            </button>

            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Ativar som' : 'Silenciar som'}
              className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#1A1D26] px-2.5 py-1.5 text-xs font-medium text-[#D1D6E0] hover:border-white/25"
            >
              {muted ? (
                <VolumeOffIcon className="h-4 w-4 text-[#9BA3B4]" />
              ) : (
                <VolumeOnIcon className="h-4 w-4 text-[#F4F5F7]" />
              )}
              <span className="hidden sm:inline">{muted ? 'Mudo' : 'Som'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (window.confirm('Zerar a pontuação de todos os jogadores da sala?')) {
                  onResetScores();
                }
              }}
              className="rounded-lg border border-white/12 bg-[#1A1D26] px-3 py-1.5 text-xs font-medium text-[#9BA3B4] hover:border-white/25 hover:text-[#F4F5F7]"
            >
              Zerar placar
            </button>

            <button
              type="button"
              onClick={onLeave}
              aria-label="Sair da sala"
              className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-[#9BA3B4] hover:bg-white/6 hover:text-[#F4F5F7]"
            >
              <LogOutIcon className="h-4 w-4" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>
      </header>

      {showQr && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowQr(false)}
        >
          <div
            className="studio-panel relative w-full max-w-sm rounded-2xl p-6 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowQr(false)}
              aria-label="Fechar"
              className="absolute right-4 top-4 rounded-lg p-1.5 text-[#9BA3B4] hover:bg-white/8 hover:text-[#F4F5F7]"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
            <h3 className="text-lg font-semibold text-[#F4F5F7]">Entrar pelo celular</h3>
            <p className="mt-1 text-sm text-[#9BA3B4]">
              Aponte a câmera ou digite o código da sala.
            </p>
            {qrDataUrl && (
              <div className="mx-auto my-5 inline-block rounded-xl bg-[#F4F5F7] p-3">
                <img src={qrDataUrl} alt={`QR Code da sala ${room.code}`} className="h-56 w-56" />
              </div>
            )}
            <div className="rounded-xl border border-white/10 bg-[#1A1D26] px-4 py-2.5">
              <p className="text-xs text-[#9BA3B4]">Código da sala</p>
              <p className="font-mono text-2xl font-semibold tracking-[0.22em] text-[#F4F5F7]">
                {room.code}
              </p>
            </div>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="studio-btn-primary flex-1 rounded-xl py-2.5 text-sm font-semibold"
              >
                {copied ? 'Link copiado' : 'Copiar link'}
              </button>
              <button
                type="button"
                onClick={() => setShowQr(false)}
                className="rounded-xl border border-white/12 bg-[#1A1D26] px-4 py-2.5 text-sm font-medium text-[#D1D6E0]"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
