import { expect, test, type Page } from '@playwright/test';
import { io } from 'socket.io-client';

function trackPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

test.describe('Brintell Party Games Hub — E2E', () => {
  test('plays Quem Disse Isso? end-to-end across Host Telão and 2 Mobile Players, then switches to Do Dado à Decisão in the same room', async ({
    browser,
    baseURL,
  }) => {
    const hostCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const p1Ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p2Ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });

    const host = await hostCtx.newPage();
    const p1 = await p1Ctx.newPage();
    const p2 = await p2Ctx.newPage();

    const errors = [
      ...trackPageErrors(host),
      ...trackPageErrors(p1),
      ...trackPageErrors(p2),
    ];

    try {
      // 1. Host creates room & checks QR modal
      await host.goto('/');
      await expect(host.getByText('Servidor conectado')).toBeVisible();
      await host.getByRole('button', { name: 'Abrir telão' }).click();
      await host.locator('#host-pin').fill('2026');
      await host.getByRole('button', { name: 'Abrir sala no telão' }).click();

      await expect(host.getByText('Escolha o jogo da rodada')).toBeVisible();
      // PIN stays off the projected screen until the host asks for it
      await expect(host.getByText('2026')).toHaveCount(0);
      await host.getByRole('button', { name: 'Mostrar PIN' }).click();
      await expect(host.getByText('PIN 2026')).toBeVisible();
      await host.getByRole('button', { name: 'Ocultar PIN' }).click();
      const roomCode = (await host.getByTestId('room-code').innerText()).trim();
      expect(roomCode).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);

      await host.getByRole('button', { name: 'QR Code' }).click();
      await expect(host.getByAltText(`QR Code da sala ${roomCode}`)).toBeVisible();
      await host.getByRole('button', { name: 'Fechar' }).last().click();

      // 2. Two cross-squad mobile players join via QR URL
      await p1.goto(`${baseURL}/?room=${roomCode}`);
      await expect(p1.locator('#join-code')).toHaveValue(roomCode);
      await p1.locator('#join-name').fill('Ana Silva');
      await p1.locator('#join-squad').fill('Interno');
      await p1.locator('form').getByRole('button', { name: 'Entrar na sala' }).click();
      await expect(p1.getByText('Você está na sala')).toBeVisible();

      await p2.goto(`${baseURL}/?room=${roomCode}`);
      await p2.locator('#join-name').fill('Bruno Costa');
      await p2.locator('#join-squad').fill('Cliente Alpha');
      await p2.locator('form').getByRole('button', { name: 'Entrar na sala' }).click();
      await expect(p2.getByText('Você está na sala')).toBeVisible();

      // Verify zero horizontal overflow on mobile
      const hasOverflow = await p1.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(hasOverflow).toBe(false);

      await expect(host.getByText('2 online')).toBeVisible();

      // 3. GAME 1: Quem Disse Isso?
      await host.getByRole('button', { name: 'Iniciar Quem Disse Isso?' }).click();
      await expect(host.getByText('Respostas recebidas')).toBeVisible();
      await expect(p1.getByText('Suas respostas anônimas')).toBeVisible();

      // Only Ana submits 1 answer; Bruno does not -> Host can still advance!
      await p1.locator('#who-prompt-0').fill('Já mergulhei com tubarões em Noronha');
      await p1.getByRole('button', { name: 'Enviar respostas' }).click();
      await expect(p1.getByText('Respostas enviadas')).toBeVisible();

      await host.getByRole('button', { name: 'Encerrar coleta e iniciar votação' }).click();
      await expect(host.getByText('Já mergulhei com tubarões em Noronha')).toBeVisible();

      // Ana sees author bluff notice; Bruno votes for Ana
      await expect(p1.getByText(/Esta resposta é sua/i)).toBeVisible();
      await p2.getByRole('button', { name: /Ana Silva/i }).click();
      await expect(p2.getByText(/Voto registrado/i)).toBeVisible();

      await host.getByRole('button', { name: 'Revelar autor' }).click();
      await expect(host.getByText('Autor real:')).toBeVisible();
      await expect(p2.getByText(/Você ganhou \+\d+ pts/)).toBeVisible();

      await host.getByRole('button', { name: 'Ver pódio final' }).click();
      await expect(host.getByText('Pódio final — Quem Disse Isso?')).toBeVisible();

      // 4. Switch to GAME 2: Do Dado à Decisão in the exact same room (accumulated score!)
      await host.getByRole('button', { name: 'Voltar ao seletor de jogos' }).click();
      await host.getByRole('button', { name: 'Iniciar Do Dado à Decisão' }).click();

      await expect(p1.getByText('Confirmar palpite')).toBeVisible();
      await p1.locator('#guess-input').fill('1970');
      await p1.getByRole('button', { name: 'Confirmar palpite' }).click();
      await expect(p1.getByText('Palpite enviado')).toBeVisible();

      await p2.locator('#guess-input').fill('2000');
      await p2.getByRole('button', { name: 'Confirmar palpite' }).click();
      await expect(p2.getByText('Palpite enviado')).toBeVisible();

      await host.getByRole('button', { name: 'Mostrar régua e abrir apostas' }).click();
      await expect(host.getByText('Todos passaram')).toBeVisible();
      await expect(p1.getByText('Aposte suas fichas')).toBeVisible();

      // P1 places 2 chips on first numeric slot
      const addBtns = p1.locator('button[aria-label^="Adicionar ficha"]');
      await addBtns.nth(1).click();
      await addBtns.nth(1).click();
      await p1.getByRole('button', { name: /Confirmar aposta \(2 fichas\)/i }).click();
      await expect(p1.getByText('Aposta confirmada')).toBeVisible();

      await host.getByRole('button', { name: 'Revelar resposta oficial' }).click();
      await expect(host.getByTestId('data-true-answer')).toBeVisible();

      // F5 Reload on P1 keeps session and score seamlessly
      await p1.reload();
      await expect(p1.getByText('Resposta oficial')).toBeVisible();

      expect(errors).toEqual([]);
    } finally {
      await hostCtx.close();
      await p1Ctx.close();
      await p2Ctx.close();
    }
  });

  test('needle lands on the winning card when the ruler wraps into several rows', async ({ page, baseURL }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Abrir telão' }).click();
    await page.getByRole('button', { name: 'Abrir sala no telão' }).click();
    const roomCode = (await page.getByTestId('room-code').innerText()).trim();

    const bots = Array.from({ length: 8 }, () => io(baseURL!, { transports: ['websocket'] }));
    try {
      const tokens = await Promise.all(
        bots.map(async (bot, i) => (await bot.emitWithAck('room:join', { roomCode, name: `Bot ${i}` })).data.playerToken),
      );
      await page.getByRole('button', { name: 'Iniciar Do Dado à Decisão' }).click();
      await expect(page.getByText('palpites enviados até agora')).toBeVisible();
      // all guesses below every real answer, so the winner is the last card (second row)
      await Promise.all(
        bots.map((bot, i) => bot.emitWithAck('data:guess', { roomCode, playerToken: tokens[i], value: (i + 1) / 100 })),
      );
      await page.getByRole('button', { name: 'Mostrar régua e abrir apostas' }).click();
      await page.getByRole('button', { name: 'Revelar resposta oficial' }).click();

      await expect
        .poll(async () => {
          const needle = (await page.getByTestId('data-needle').boundingBox())!;
          const card = (await page.locator('[data-winner]').boundingBox())!;
          const dx = Math.abs(needle.x + needle.width / 2 - (card.x + card.width / 2));
          const dy = Math.abs(needle.y + needle.height / 2 - card.y);
          return Math.max(dx, dy);
        })
        .toBeLessThan(20);
    } finally {
      bots.forEach((bot) => bot.disconnect());
    }
  });
});
