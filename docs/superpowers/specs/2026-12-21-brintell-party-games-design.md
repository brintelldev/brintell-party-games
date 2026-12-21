# Brintell Party Games Hub — Design Specification

## 1. Overview
Aplicação web multiplayer em tempo real reunindo dois jogos complementares para a confraternização de fim de ano da **Brintell** (~25 participantes distribuídos entre squads de clientes e time interno):
1. **Quem Disse Isso?** (*Modo Quebra-Gelo Cross-Squad com 4 Suspeitos*)
2. **Do Dado à Decisão** (*Estimativas Numéricas & Apostas estilo Wits & Wagers*)

Os participantes entram **uma única vez** via QR Code ou código da sala (mesmo placar opcional entre os jogos), enquanto o apresentador controla tudo pelo **Telão 16:9** compartilhado na chamada.

## 2. S-Tier Web Stack Selection (`s-tier-web-stack` Skill)
Modo da superfície: **Experience + Operate** (palco de transmissão editorial no telão + controle tátil rápido no celular para 25 pessoas).

Subconjunto intencional escolhido das 20 ferramentas:
- **`Motion` (`motion/react`)**: animações declarativas `layoutId` para ordenação fluida dos palpites na régua numérica, movimentação de fichas de aposta, revelação de cartões de suspeitos e escalada animada do ranking ao vivo.
- **`GSAP`**: timelines precisas para o cronômetro regressivo, varredura dramática da agulha na régua de resposta (*Do Dado à Decisão*) e revelação do autor (*Quem Disse Isso?*).
- **`PixiJS`** *(com fallback CSS/SVG se WebGL indisponível)*: camada 2D WebGL ultraleve para confetes metálicos e celebração do pódio final em 60 FPS sem peso de cena 3D.
- **APIs Nativas (Ponytail):** `node:sqlite` (Node 24, WAL), `node:crypto` e **Web Audio API** (ticks de contagem, clique de ficha, som de revelação e fanfarra).

## 3. Visual Direction (Brintell Broadcast Studio — Anti-AI-Slop)
Continuidade direta do sistema visual refinado em `brintell-bingo-3d`:
- Paleta contida: `#0A0B0E` (canvas), `#12141A` (painéis foscos), `#1A1D26` (controles/cards), `#F4F5F7` (texto primário), `#9BA3B4` (secundário), `#2E6BFF` (ação primária Brintell), `#E5A93B` (ouro para revelações, vencedor e pódio).
- Tipografia: `Instrument Sans` (sentence case, sem eyebrows `ALL CAPS`, sem texto em gradiente) + `IBM Plex Mono` (`tabular-nums` estritamente para códigos, números da régua, cronômetro e placar).
- Ícones SVG autorais com traço uniforme (`1.75px`), zero emojis, zero glassmorphism decorativo e `prefers-reduced-motion` respeitado.

## 4. Game Rules & State Machines

### Shared Room & Hub
- Host cria sala (código de 6 letras sem caracteres ambíguos + PIN) e escolhe qual jogo iniciar: `who_said` ou `data_to_decision`.
- Jogadores entram com **Nome** + **Squad/Grupo** (opcional, ex.: `Interno`, `Cliente A`) e recebem `playerToken` persistido em `localStorage`.
- Placar pode ser mantido acumulado entre jogos ou zerado pelo Host.

### Game 1: Quem Disse Isso? (`who_said`)
1. **`collecting` (Coleta anônima — 90s ou encerramento manual pelo Host):**
   - Host escolhe 3 a 5 prompts do banco curado (ou adiciona prompts customizados).
   - Cada jogador envia respostas curtas (até 120 caracteres) no celular. Telão exibe contador `X / N enviados`.
2. **`voting` (Rodada de 1 resposta por vez — 20s):**
   - Servidor sorteia **4 suspeitos**: o autor real + 3 outros jogadores conectados (priorizando mistura de squads diferentes para funcionar como quebra-gelo).
   - Todos votam no celular em um dos 4 suspeitos. O próprio autor também recebe a interface de voto em modo "blefe" (não pontua votando em si, mas não se entrega olhando para tela parada).
3. **`reveal` (Revelação & Pontos):**
   - Exibe distribuição de votos nos 4 suspeitos e destaca o autor real.
   - Pontuação: **+100 pts** por acerto (+ até **+30 pts** de bônus por rapidez) e **+50 pts** para o autor se menos de 35% dos votantes acertarem (*mestre do disfarce*).
4. **`leaderboard` / `podium`:**
   - Placar animado após cada rodada e pódio final com `PixiJS`.

### Game 2: Do Dado à Decisão (`data_to_decision`)
1. **`guessing` (Palpite numérico — 25s):**
   - Telão exibe pergunta numérica do banco curado (12+ perguntas de tecnologia, IA, Brasil e cultura geral com fonte) ou pergunta criada pelo Host.
   - Cada jogador envia um número no celular.
2. **`betting` (Régua ordenada & Apostas — 25s):**
   - Servidor ordena e agrupa palpites numéricos idênticos em slots únicos na régua (incluindo o slot especial `"Todos passaram"` à esquerda).
   - Cada jogador recebe **2 fichas** para alocar em 1 ou 2 slots da régua.
3. **`reveal` (Varredura GSAP da Régua & Pagamento):**
   - Agulha percorre a régua até a resposta oficial exata (+ exibe curiosidade/fonte).
   - Regra de vitória: maior palpite `<= resposta` vence; se todos ultrapassarem, `"Todos passaram"` vence.
   - Pontuação: **+150 pts** para autor(es) do palpite vencedor; **+100 pts** por ficha acertada (**+150 pts** por ficha se `"Todos passaram"` vencer).
4. **`leaderboard` / `podium`:**
   - Atualização fluida do placar com `Motion` e celebração final com `PixiJS`.

## 5. Infrastructure & VPS Deployment
- Projeto independente em `/Users/caiocouto/.gemini/antigravity/scratch/brintell-party-games`.
- Servidor único Node.js 24 (`Express` + `Socket.IO` + `node:sqlite` WAL) servindo frontend Vite e WebSockets na porta `3001` (configurável via `PORT`).
- `Dockerfile` multi-stage não-root (`node:24-slim`), `docker-compose.yml` com volume `./data:/app/data`, healthcheck `/api/health` e testes automatizados (Vitest + Playwright E2E).
