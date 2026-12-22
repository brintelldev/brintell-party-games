# Brintell Party Games Hub

Hub multiplayer em tempo real para a confraternização da **Brintell** (~25 participantes de squads de clientes e time interno), reunindo dois jogos em uma única sala e QR Code:

1. **Quem Disse Isso?** — Coleta anônima de respostas rápidas + votação entre **4 suspeitos misturando squads** + modo blefe para o autor + bônus de disfarce.
2. **Do Dado à Decisão** — Estimativas numéricas com régua ordenada animada (`Motion`), apostas de 2 fichas (incluindo *"Todos passaram"*) e revelação com varredura `GSAP` + pódio `PixiJS`.

## Rodando Localmente

Requisito: **Node.js >= 24.0.0**

```bash
npm install
npm run build
npm start
# Acesse http://localhost:3001
```

### Testes Automatizados

```bash
npm test          # Vitest (regras puras + SQLite + Socket.IO)
npm run test:e2e  # Playwright E2E (Chromium Desktop Telão + Mobile)
```

## Subindo na VPS ou OrbStack com Docker Compose

```bash
docker compose up -d --build
curl http://127.0.0.1:8093/api/health
```

*(O Docker Compose publica na porta `8093` para conviver lado a lado com o `brintell-bingo-3d` na porta `3000`.)*
