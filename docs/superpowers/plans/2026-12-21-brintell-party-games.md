# Brintell Party Games Hub Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir um hub web multiplayer em tempo real para ~25 participantes na confraternização da Brintell contendo os jogos **Quem Disse Isso?** (com 4 suspeitos cross-squad) e **Do Dado à Decisão** (estimativas numéricas e apostas em régua), pronto para rodar em VPS via Docker Compose.

**Architecture:** Repositório TypeScript único com motores puros compartilhados (`shared/`), servidor autoritativo Express + Socket.IO + `node:sqlite` (`server/`), e frontend React + Tailwind v4 + `Motion` + `GSAP` + `PixiJS` (`src/`) seguindo a direção *Brintell Broadcast Studio* (anti-AI-slop).

**Tech Stack:** Node.js 24 (`node:sqlite`, `node:crypto`), TypeScript, Express, Socket.IO, React 19, Vite, Tailwind CSS v4, `motion`, `gsap`, `pixi.js`, `qrcode`, Vitest, Playwright, Docker Compose.

**Spec:** `docs/superpowers/specs/2026-12-21-brintell-party-games-design.md`

## Global Constraints

- Seguir `s-tier-web-stack`: usar exatamente **`motion`**, **`gsap`** e **`pixi.js`** (com fallback gracioso sem WebGL); não adicionar bibliotecas redundantes.
- Seguir `frontend-design` e `impeccable`: paleta `#0A0B0E` / `#12141A` / `#1A1D26` / `#2E6BFF` / `#E5A93B`, `Instrument Sans` + `IBM Plex Mono` (`tabular-nums` só em números/códigos), ícones SVG autorais, zero emojis, zero glassmorphism ou gradientes neon, zero eyebrows `ALL CAPS`.
- Persistência em `node:sqlite` (WAL) com reconexão por `playerToken` e validação 100% autoritativa no servidor.
- Porta padrão `3001` (evita conflito local com `brintell-bingo-3d` na porta `3000` no OrbStack).

## Review Focus

1. **Participantes ausentes/lentos durante coleta, votação ou palpites:** Host pode encerrar qualquer fase manualmente a qualquer momento; jogadores que não responderam não travam o avanço da rodada (testado na Task 4).
2. **Autor se entregando em *Quem Disse Isso?*:** Autor recebe tela de voto em modo blefe, mas nunca pontua ao votar em si mesmo; sempre há no máximo 4 suspeitos incluindo o autor real, priorizando squads diferentes (testado nas Tasks 1 e 4).
3. **Empates numéricos em *Do Dado à Decisão*:** Palpites idênticos são agrupados em um único slot na régua com lista de autores e todos os empatados recebem os 150 pontos (testado na Task 2).
4. **Todos os palpites acima da resposta oficial:** O slot `"Todos passaram"` vence automaticamente e paga +150 pts por ficha apostada nele (testado na Task 2).
5. **Reconexão F5 / queda de Wi-Fi no meio da rodada:** `room:join` com `playerToken` existente restaura papel, pontuação e impede voto/aposta duplicado na mesma rodada (testado nas Tasks 3 e 4).

---

## File Map

| Arquivo | Responsabilidade |
| :--- | :--- |
| `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `index.html` | Scaffold do projeto, TypeScript, Tailwind v4, Vitest e Playwright |
| `shared/protocol.ts` | Contratos TypeScript de sala, jogadores, fases e eventos Socket.IO dos dois jogos |
| `shared/whoSaid.ts` | Motor puro de *Quem Disse Isso?*: prompts curados, seleção de 4 suspeitos cross-squad e pontuação |
| `shared/dataDecision.ts` | Motor puro de *Do Dado à Decisão*: banco de perguntas numéricas, agrupamento/ordenação da régua, vencedor e pagamento de fichas |
| `server/db.ts` | Persistência `node:sqlite` (WAL) para salas, jogadores, submissões, votos, apostas e placar |
| `server/socket.ts` | Orquestrador Socket.IO autoritativo para Hub + máquina de estados dos dois jogos |
| `server/index.ts` | Bootstrap Express + HTTP + Socket.IO + `/api/health` + entrega de `dist/` + shutdown gracioso |
| `src/styles/studio.css`, `src/components/Icons.tsx` | Design tokens *Brintell Broadcast Studio* e ícones SVG autorais |
| `src/engine/audio.ts`, `src/engine/CelebrationCanvas.tsx` | Web Audio API nativa + confetes/fogos 2D WebGL em `PixiJS` com fallback e `destroy()` limpo |
| `src/hooks/usePartySocket.ts` | Conexão Socket.IO, timeout de ack, persistência `localStorage` e prioridade de `?room=` |
| `src/components/LobbyView.tsx`, `src/components/HubHostBar.tsx` | Entrada do jogador (Nome + Squad opcional), criação de sala, modal QR Code e alternância entre jogos |
| `src/components/whoSaid/WhoSaidHost.tsx`, `src/components/whoSaid/WhoSaidPlayer.tsx` | Telão 16:9 e celular de *Quem Disse Isso?* com revelação GSAP e distribuição `Motion` |
| `src/components/dataDecision/DataDecisionHost.tsx`, `src/components/dataDecision/DataDecisionPlayer.tsx` | Telão 16:9 e celular de *Do Dado à Decisão* com régua `Motion` `layoutId`, fichas e varredura GSAP |
| `src/components/LeaderboardView.tsx`, `src/App.tsx`, `src/main.tsx` | Ranking animado, pódio com `PixiJS` e roteamento principal |
| `e2e/party-games.spec.ts` | Testes Playwright E2E cobrindo ambos os jogos com Telão + Celulares simultâneos |
| `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `README.md` | Empacotamento VPS em `node:24-slim` não-root (porta `3001`) e guia de deploy |

---

### Task 1: Scaffold, Protocol & Motor Puro de *Quem Disse Isso?* (TDD)

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `index.html`, `.gitignore`
- Create: `shared/protocol.ts`
- Create: `shared/whoSaid.ts`
- Test: `tests/whoSaid.test.ts`

**Interfaces:**
- Produces in `shared/whoSaid.ts`:
  - `DEFAULT_WHO_SAID_PROMPTS: readonly string[]`
  - `pickSuspects(authorId: string, players: Array<{ id: string; name: string; squad?: string }>, count?: number, randomFn?: () => number): Array<{ id: string; name: string; squad?: string }>`
  - `scoreWhoSaidRound(authorId: string, votes: Array<{ voterId: string; suspectId: string; elapsedMs: number }>, totalDurationMs: number): { deltas: Record<string, number>; correctRate: number; disguiseBonusAwarded: boolean }`

- [ ] **Step 1:** Criar scaffold inicial e instalar dependências (`npm install`).
- [ ] **Step 2:** Escrever testes falhando em `tests/whoSaid.test.ts` cobrindo seleção de até 4 suspeitos sempre incluindo o autor, priorização de squads diferentes, bloqueio de auto-pontuação do autor e cálculo do bônus de disfarce (`< 35%` de acertos).
- [ ] **Step 3:** Rodar `npx vitest run tests/whoSaid.test.ts` e confirmar falha (RED).
- [ ] **Step 4:** Implementar `shared/protocol.ts` e `shared/whoSaid.ts` e validar PASS (GREEN).
- [ ] **Step 5:** Commit.

---

### Task 2: Motor Puro de *Do Dado à Decisão* (TDD)

**Files:**
- Create: `shared/dataDecision.ts`
- Test: `tests/dataDecision.test.ts`

**Interfaces:**
- Produces in `shared/dataDecision.ts`:
  - `DEFAULT_DATA_QUESTIONS: readonly DataQuestion[]` (mínimo 12 perguntas verificadas com `answer`, `unit`, `source`)
  - `buildRulerSlots(guesses: Array<{ playerId: string; playerName: string; value: number }>): RulerSlot[]` (slot 0 = `"all_over"`, demais ordenados crescentemente agrupando valores iguais)
  - `resolveRulerWinner(slots: RulerSlot[], trueAnswer: number): { winningSlotId: string; winningAuthorIds: string[]; allOverWon: boolean }`
  - `scoreDataDecisionRound(slots: RulerSlot[], trueAnswer: number, bets: Array<{ playerId: string; slotId: string; chips: number }>): { winningSlotId: string; deltas: Record<string, number>; allOverWon: boolean }`

- [ ] **Step 1:** Escrever testes falhando em `tests/dataDecision.test.ts` cobrindo ordenação crescente, agrupamento de empates, seleção do maior palpite `<= resposta`, vitória de `"Todos passaram"` quando todos estouram, e distribuição exata de pontos (150 autor, 100/150 por ficha).
- [ ] **Step 2:** Rodar `npx vitest run tests/dataDecision.test.ts` e confirmar falha (RED).
- [ ] **Step 3:** Implementar `shared/dataDecision.ts` e validar PASS (GREEN).
- [ ] **Step 4:** Commit.

---

### Task 3: Persistência SQLite (`node:sqlite`)

**Files:**
- Create: `server/db.ts`
- Test: `tests/db.test.ts`

**Interfaces:**
- Produces in `server/db.ts`: `SqlitePartyStore` com tabelas `rooms`, `players` (com `squad` e `score`), `round_entries` (respostas/votos/palpites/apostas com `UNIQUE` anti-duplicação) e suporte a reconexão idempotente por `token`.

- [ ] **Step 1:** Escrever testes falhando em `tests/db.test.ts` em `:memory:` cobrindo criação de sala, reconexão idempotente de jogador mantendo score, incremento atômico de pontos e limpeza ao trocar/reiniciar jogo.
- [ ] **Step 2:** Rodar `npx vitest run tests/db.test.ts` e confirmar falha (RED).
- [ ] **Step 3:** Implementar `server/db.ts` e validar PASS (GREEN).
- [ ] **Step 4:** Commit.

---

### Task 4: Servidor Realtime Autoritativo (Express + Socket.IO)

**Files:**
- Create: `server/socket.ts`
- Create: `server/index.ts`
- Test: `tests/socket.test.ts`

- [ ] **Step 1:** Escrever testes de integração multi-cliente em `tests/socket.test.ts` cobrindo:
  - Ciclo completo de *Quem Disse Isso?* (coleta parcial + avanço manual pelo Host + 4 suspeitos + voto + blefe do autor + pontuação + revelação).
  - Ciclo completo de *Do Dado à Decisão* (palpites + agrupamento na régua + apostas de 2 fichas + bloqueio de excesso de fichas + revelação + pontuação).
  - Reconexão com `playerToken` e `room:leave` limpo.
- [ ] **Step 2:** Rodar `npx vitest run tests/socket.test.ts` e confirmar falha (RED).
- [ ] **Step 3:** Implementar `server/socket.ts` e `server/index.ts` (com shutdown gracioso `SIGTERM` e `/api/health`) e validar PASS (GREEN).
- [ ] **Step 4:** Commit.

---

### Task 5: Design System, Áudio Web Audio, Celebração `PixiJS` & Telas dos Dois Jogos

**Files:**
- Create: `src/styles/studio.css`, `src/components/Icons.tsx`
- Create: `src/engine/audio.ts`, `src/engine/CelebrationCanvas.tsx`
- Create: `src/hooks/usePartySocket.ts`
- Create: `src/components/LobbyView.tsx`, `src/components/HubHostBar.tsx`
- Create: `src/components/whoSaid/WhoSaidHost.tsx`, `src/components/whoSaid/WhoSaidPlayer.tsx`
- Create: `src/components/dataDecision/DataDecisionHost.tsx`, `src/components/dataDecision/DataDecisionPlayer.tsx`
- Create: `src/components/LeaderboardView.tsx`, `src/App.tsx`, `src/main.tsx`

- [ ] **Step 1:** Criar tokens CSS *Brintell Broadcast Studio*, ícones SVG autorais, `SoundEngine` (Web Audio API) e `CelebrationCanvas` (`PixiJS` com `destroy()` completo e fallback seguro).
- [ ] **Step 2:** Implementar `usePartySocket.ts`, `LobbyView.tsx` (Nome + Squad opcional + `?room=`) e `HubHostBar.tsx` (seletor de jogo, QR Code, som, reset de placar).
- [ ] **Step 3:** Implementar *Quem Disse Isso?* (`WhoSaidHost` + `WhoSaidPlayer`) com revelação GSAP e barras de voto animadas em `Motion`.
- [ ] **Step 4:** Implementar *Do Dado à Decisão* (`DataDecisionHost` + `DataDecisionPlayer`) com régua ordenada animada (`Motion` `layoutId`), alocação tátil de 2 fichas e varredura GSAP da agulha na revelação.
- [ ] **Step 5:** Implementar `LeaderboardView.tsx` (ranking + pódio com `PixiJS`) e montar `App.tsx`; validar `npm run build` sem erros.
- [ ] **Step 6:** Commit.

---

### Task 6: Testes Playwright E2E, Empacotamento Docker (VPS/OrbStack) & Verificação Visual

**Files:**
- Create: `playwright.config.ts`, `e2e/party-games.spec.ts`
- Create: `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `README.md`

- [ ] **Step 1:** Criar `playwright.config.ts` e `e2e/party-games.spec.ts` testando em Chromium real (Desktop Telão + múltiplos contextos Mobile):
  - Entrada via QR Code (`/?room=`), fluxo completo de *Quem Disse Isso?* (envio + votação de 4 suspeitos + revelação + placar).
  - Alternância na mesma sala para *Do Dado à Decisão* (palpites + régua ordenada + apostas de fichas + revelação da agulha + pódio).
  - Reconexão `F5` e verificação de zero erros de página e zero overflow horizontal no mobile.
- [ ] **Step 2:** Criar `Dockerfile` (`node:24-slim`, `USER node`), `docker-compose.yml` (`127.0.0.1:3001:3001`, volume `./data:/app/data`) e `README.md`.
- [ ] **Step 3:** Rodar `npm test && npm run build && npm run test:e2e`, inspecionar screenshots para garantir zero *AI slop*, e subir opcionalmente no OrbStack.
- [ ] **Step 4:** Commit final.
