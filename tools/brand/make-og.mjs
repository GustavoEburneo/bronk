// Gera as imagens de divulgação em public/:
//   og.png (1200×630)            preview do link no WhatsApp/Discord/X
//   apple-touch-icon.png (180²)  ícone ao salvar na tela inicial do celular
//
// A og.png é uma captura REAL do jogo (capivara no meio da horda) com o título
// por cima, na fonte e nas cores do tema. Rode de novo quando o visual mudar:
//   npm run brand:og
//
// Mesmo padrão do tools/verify: servidor Vite próprio, sempre derrubado, e
// orçamento global de tempo.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = fileURLToPath(new URL('../..', import.meta.url));
const port = 5198;
const BUDGET_MS = 120_000;
/** Segundos de jogo antes da foto (a horda precisa chegar perto). */
const PLAY_SECONDS = 20;

const shell = path.join(
  os.homedir(),
  '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
);
const extraLibs = path.join(os.homedir(), '.cache/ms-playwright/extra-libs');
if (!existsSync(shell)) {
  console.error('Chromium headless ausente: npx playwright-core install chromium-headless-shell');
  process.exit(1);
}

const cleanup = { server: null, browser: null };
process.on('exit', () => {
  try {
    if (cleanup.server !== null) process.kill(-cleanup.server.pid, 'SIGTERM');
  } catch {
    /* já morreu */
  }
  try {
    cleanup.browser?.process()?.kill('SIGTERM');
  } catch {
    /* já morreu */
  }
});
const budget = setTimeout(() => {
  console.error('TIMEOUT: orçamento estourado.');
  process.exit(2);
}, BUDGET_MS);

cleanup.server = spawn('npm', ['exec', '--', 'vite', '--port', String(port), '--strictPort'], {
  cwd: root,
  detached: true,
  stdio: 'ignore',
});
const base = `http://localhost:${port}/`;
for (let i = 0; ; i++) {
  try {
    if ((await fetch(base)).ok) break;
  } catch {
    /* ainda subindo */
  }
  if (i > 60) throw new Error('servidor Vite não subiu');
  await new Promise((resolve) => setTimeout(resolve, 500));
}

const browser = await chromium.launch({
  executablePath: shell,
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
  env: {
    ...process.env,
    LD_LIBRARY_PATH: [extraLibs, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':'),
  },
});
cleanup.browser = browser;

// --- apple-touch-icon.png: o favicon sobre o fundo do jogo ------------------
const icon = await browser.newPage({ viewport: { width: 180, height: 180 } });
const svg = readFileSync(path.join(root, 'public/favicon.svg'), 'utf8');
await icon.setContent(
  `<body style="margin:0;background:#0c1118;display:grid;place-items:center;height:100vh">` +
    `<div style="width:140px;height:140px">${svg}</div></body>`,
);
await icon.screenshot({ path: path.join(root, 'public/apple-touch-icon.png') });
console.log('public/apple-touch-icon.png');

await icon.close();

// --- og.png: partida real + título -----------------------------------------
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
// Horda densa e semente fixa: a foto sai igual a cada execução.
await page.goto(`${base}?personagem=capivara&seed=42&spawn=60&melhorias=marmita,marmita,marmita,marmita,marmita,capacete,capacete`, {
  waitUntil: 'networkidle',
});
await page.waitForTimeout(PLAY_SECONDS * 1000);
await page.evaluate(() => {
  const style = document.createElement('style');
  style.textContent = `
    #hud, .controls-hint, #upgrade-overlay, #death-overlay { display: none !important; }
    .og { position: fixed; inset: 0; z-index: 9999; display: flex; flex-direction: column;
      justify-content: flex-end; padding: 0 64px 54px; box-sizing: border-box;
      background: linear-gradient(180deg, rgba(12,17,24,0) 38%, rgba(12,17,24,0.9) 90%);
      font-family: 'Barlow Condensed', 'Arial Narrow', sans-serif; color: #f2f5f8; }
    .og::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 14px;
      background: repeating-linear-gradient(135deg,
        #009b3a 0 28px, #ffd400 28px 52px, #0b4ea2 52px 64px); }
    .og-title { font-size: 190px; line-height: 0.86; font-weight: 700; font-style: italic;
      color: #ffd400; text-shadow: 0 6px 0 #10231a, 0 0 40px rgba(0,0,0,0.6); }
    .og-tag { margin-top: 14px; font-size: 50px; font-weight: 700; font-style: italic;
      text-transform: uppercase; letter-spacing: 0.01em; }
    .og-sub { margin-top: 6px; font-size: 32px; font-weight: 600; text-transform: uppercase;
      color: rgba(242,245,248,0.82); }
    .og-sub b { color: #ffd400; }
  `;
  document.head.append(style);
  const layer = document.createElement('div');
  layer.className = 'og';
  layer.innerHTML =
    '<div class="og-title">BRonk</div>' +
    '<div class="og-tag">Sobreviva ao caos brasileiro</div>' +
    '<div class="og-sub">Grátis · direto no navegador · <b>PC e celular</b></div>';
  document.body.append(layer);
});
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(root, 'public/og.png') });
console.log('public/og.png');
await page.close();

clearTimeout(budget);
await browser.close();
process.exit(0);
