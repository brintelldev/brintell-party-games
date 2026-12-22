import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type {
  ActionResult,
  CreateRoomResponse,
  DataQuestion,
  JoinRoomResponse,
  RoomSnapshot,
} from '../../shared/protocol.js';
import { soundEngine } from '../engine/audio.js';

const STORAGE_KEY = 'brintell_party_session_v1';
const ACK_TIMEOUT_MS = 8000;

interface SavedSession {
  role: 'host' | 'player';
  roomCode: string;
  hostPin?: string;
  playerToken?: string;
  playerName?: string;
  squad?: string;
}

function loadSession(): SavedSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SavedSession) : null;
  } catch {
    return null;
  }
}

function saveSession(session: SavedSession | null): void {
  try {
    if (!session) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore private-mode restrictions
  }
}

function getRoomCodeFromUrl(): string {
  try {
    return (new URLSearchParams(window.location.search).get('room') || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

export function usePartySocket() {
  const socketRef = useRef<Socket | null>(null);
  const sessionRef = useRef<SavedSession | null>(loadSession());
  const roomRef = useRef<RoomSnapshot | null>(null);

  const [connected, setConnected] = useState(false);
  const [role, setRole] = useState<'lobby' | 'host' | 'player'>('lobby');
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [hostPin, setHostPin] = useState('');
  const [playerId, setPlayerId] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [playerSquad, setPlayerSquad] = useState('');
  const [isCurrentAuthor, setIsCurrentAuthor] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const emitAck = useCallback(
    <T = undefined,>(event: string, payload?: unknown): Promise<ActionResult<T>> =>
      new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket || !socket.connected) {
          resolve({ ok: false, error: 'Sem conexão com o servidor.' });
          return;
        }
        socket.timeout(ACK_TIMEOUT_MS).emit(
          event,
          payload,
          (err: Error | null, res: ActionResult<T>) => {
            if (err) {
              resolve({ ok: false, error: 'Tempo esgotado ao falar com o servidor.' });
              return;
            }
            resolve(res);
          },
        );
      }),
    [],
  );

  const resetLocalState = useCallback(() => {
    sessionRef.current = null;
    roomRef.current = null;
    saveSession(null);
    setRole('lobby');
    setRoom(null);
    setHostPin('');
    setPlayerId('');
    setPlayerName('');
    setPlayerSquad('');
    setIsCurrentAuthor(false);
  }, []);

  const applyRoomUpdate = useCallback((next: RoomSnapshot) => {
    const prev = roomRef.current;
    if (prev && prev.code !== next.code) return;

    // Play subtle audio cues on reveal & podium transitions
    const whoRevealed =
      prev?.whoSaid?.phase !== 'reveal' && next.whoSaid?.phase === 'reveal';
    const dataRevealed =
      prev?.dataDecision?.phase !== 'reveal' && next.dataDecision?.phase === 'reveal';
    const enteredPodium =
      (prev?.whoSaid?.phase !== 'podium' && next.whoSaid?.phase === 'podium') ||
      (prev?.dataDecision?.phase !== 'podium' && next.dataDecision?.phase === 'podium');

    if (enteredPodium) soundEngine.playPodiumFanfare();
    else if (whoRevealed || dataRevealed) soundEngine.playReveal();

    roomRef.current = next;
    setRoom(next);
  }, []);

  useEffect(() => {
    const socket = io({
      transports: ['websocket', 'polling'],
      reconnection: true,
    });
    socketRef.current = socket;

    const restoreSavedSession = () => {
      const saved = sessionRef.current;
      if (!saved) return;
      const urlRoom = getRoomCodeFromUrl();
      if (urlRoom && urlRoom !== saved.roomCode) return;

      if (saved.role === 'host' && saved.hostPin) {
        socket.timeout(ACK_TIMEOUT_MS).emit(
          'host:auth',
          { roomCode: saved.roomCode, hostPin: saved.hostPin },
          (err: Error | null, res: ActionResult<RoomSnapshot>) => {
            if (!err && res?.ok && res.data) {
              roomRef.current = res.data;
              setRole('host');
              setHostPin(saved.hostPin!);
              setRoom(res.data);
            } else if (res?.locked) {
              setError(`${res.error} Depois recarregue a página.`);
            } else if (!err) {
              resetLocalState();
            }
          },
        );
      } else if (saved.role === 'player' && saved.playerToken && saved.playerName) {
        socket.timeout(ACK_TIMEOUT_MS).emit(
          'room:join',
          {
            roomCode: saved.roomCode,
            name: saved.playerName,
            squad: saved.squad || '',
            playerToken: saved.playerToken,
          },
          (err: Error | null, res: ActionResult<JoinRoomResponse>) => {
            if (!err && res?.ok && res.data) {
              roomRef.current = res.data.room;
              setRole('player');
              setRoom(res.data.room);
              setPlayerId(res.data.playerId);
              setPlayerName(res.data.playerName);
              setPlayerSquad(res.data.squad);
              setIsCurrentAuthor(Boolean(res.data.isCurrentAuthor));
            } else if (!err) {
              resetLocalState();
            }
          },
        );
      }
    };

    socket.on('connect', () => {
      setConnected(true);
      restoreSavedSession();
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('room:state', (snapshot: RoomSnapshot) => {
      if (!roomRef.current) return;
      applyRoomUpdate(snapshot);
    });

    socket.on('who:author-status', (payload: { isAuthor: boolean }) => {
      setIsCurrentAuthor(Boolean(payload?.isAuthor));
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [applyRoomUpdate, resetLocalState]);

  const createRoom = useCallback(
    async (customPin?: string) => {
      setBusy(true);
      setError(null);
      const res = await emitAck<CreateRoomResponse>('room:create', {
        hostPin: customPin?.trim() || undefined,
      });
      setBusy(false);
      if (!res.ok || !res.data) {
        setError(res.error || 'Não foi possível criar a sala.');
        return false;
      }
      roomRef.current = res.data.room;
      setRole('host');
      setRoom(res.data.room);
      setHostPin(res.data.hostPin);
      const saved: SavedSession = {
        role: 'host',
        roomCode: res.data.room.code,
        hostPin: res.data.hostPin,
      };
      sessionRef.current = saved;
      saveSession(saved);
      return true;
    },
    [emitAck],
  );

  const rejoinHost = useCallback(
    async (roomCode: string, pin: string) => {
      setBusy(true);
      setError(null);
      const res = await emitAck<RoomSnapshot>('host:auth', {
        roomCode: roomCode.trim().toUpperCase(),
        hostPin: pin.trim(),
      });
      setBusy(false);
      if (!res.ok || !res.data) {
        setError(res.error || 'Não foi possível reconectar ao telão.');
        return false;
      }
      roomRef.current = res.data;
      setRole('host');
      setRoom(res.data);
      setHostPin(pin.trim());
      const saved: SavedSession = {
        role: 'host',
        roomCode: res.data.code,
        hostPin: pin.trim(),
      };
      sessionRef.current = saved;
      saveSession(saved);
      return true;
    },
    [emitAck],
  );

  const joinRoom = useCallback(
    async (roomCode: string, name: string, squad: string) => {
      setBusy(true);
      setError(null);
      const normalized = roomCode.trim().toUpperCase();
      const existingToken =
        sessionRef.current?.role === 'player' && sessionRef.current.roomCode === normalized
          ? sessionRef.current.playerToken
          : undefined;

      const res = await emitAck<JoinRoomResponse>('room:join', {
        roomCode: normalized,
        name,
        squad,
        playerToken: existingToken,
      });
      setBusy(false);
      if (!res.ok || !res.data) {
        setError(res.error || 'Não foi possível entrar na sala.');
        return false;
      }
      roomRef.current = res.data.room;
      setRole('player');
      setRoom(res.data.room);
      setPlayerId(res.data.playerId);
      setPlayerName(res.data.playerName);
      setPlayerSquad(res.data.squad);
      setIsCurrentAuthor(Boolean(res.data.isCurrentAuthor));

      const saved: SavedSession = {
        role: 'player',
        roomCode: res.data.room.code,
        playerToken: res.data.playerToken,
        playerName: res.data.playerName,
        squad: res.data.squad,
      };
      sessionRef.current = saved;
      saveSession(saved);
      return true;
    },
    [emitAck],
  );

  const hostAction = useCallback(
    async <T = RoomSnapshot,>(event: string, extra?: Record<string, unknown>) => {
      const active = roomRef.current;
      if (!active || !hostPin) return false;
      setError(null);
      const res = await emitAck<T>(event, { roomCode: active.code, hostPin, ...extra });
      if (!res.ok) {
        setError(res.error || 'Ação não concluída.');
        return false;
      }
      return true;
    },
    [emitAck, hostPin],
  );

  const playerAction = useCallback(
    async (event: string, extra?: Record<string, unknown>) => {
      const active = roomRef.current;
      const token = sessionRef.current?.playerToken;
      if (!active || !token) return { ok: false, error: 'Sessão inválida.' };
      setError(null);
      const res = await emitAck(event, { roomCode: active.code, playerToken: token, ...extra });
      if (!res.ok && res.error) setError(res.error);
      return res;
    },
    [emitAck],
  );

  const leaveRoom = useCallback(() => {
    socketRef.current?.emit('room:leave');
    resetLocalState();
    setError(null);
  }, [resetLocalState]);

  return {
    connected,
    role,
    room,
    hostPin,
    playerId,
    playerName,
    playerSquad,
    isCurrentAuthor,
    error,
    busy,
    createRoom,
    rejoinHost,
    joinRoom,
    leaveRoom,
    clearError: () => setError(null),
    // Hub controls
    returnToHub: () => hostAction('host:return-hub'),
    resetScores: () => hostAction('host:reset-scores'),
    // Who Said actions
    startWhoSaid: (prompts?: string[]) => hostAction('who:start', { prompts }),
    submitWhoAnswers: (answers: string[]) => playerAction('who:submit-answers', { answers }),
    beginWhoVoting: () => hostAction('who:begin-voting'),
    voteWhoSuspect: (suspectId: string) => playerAction('who:vote', { suspectId }),
    revealWhoRound: () => hostAction('who:reveal'),
    nextWhoRound: () => hostAction('who:next'),
    // Data to Decision actions
    startDataDecision: (roundCount?: number, customQuestions?: DataQuestion[]) =>
      hostAction('data:start', { roundCount, customQuestions }),
    submitDataGuess: (value: number) => playerAction('data:guess', { value }),
    beginDataBetting: () => hostAction('data:begin-betting'),
    submitDataBet: (allocations: Array<{ slotId: string; chips: number }>) =>
      playerAction('data:bet', { allocations }),
    revealDataRound: () => hostAction('data:reveal'),
    nextDataRound: () => hostAction('data:next'),
  };
}
