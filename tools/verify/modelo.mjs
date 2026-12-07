// Close de modelo em headless: abre tools/verify/modelo.html (página de dev
// que monta a vista de um personagem fora da partida) e fotografa a grade
// poses × câmeras. Existe porque no jogo o boneco é minúsculo — arte de
// personagem se confere aqui. Mesmo padrão do headless.mjs: servidor Vite
// próprio, timeout global, sempre termina.
//
// Uso:
//   npm run verify:modelo -- [opções]
//     --personagem capivara|carteiro|churrasqueiro   (padrão capivara)
//     --inimigos todos|id,id,...                     prancha de INIMIGOS (1 linha por tipo;
//                                                    página modelo-inimigos.html) em vez do personagem
//     --fundo asfalto|claro                          (padrão asfalto)
//     --shot caminho.png                             (padrão modelo-<id>.png no cwd)
//     --port 5196   --budget 60
//
// Saída: 0 = ok; 1 = erro de console/pose ou infraestrutura; 2 = orçamento.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright-core';

const opts = { personagem: 'capivara', inimigos: null, fundo: 'asfalto', shot: null, port: 5196, budget: 60 };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 2) {
  const key = argv[i]?.replace(/^--/, '');
  if (key === undefined || !(key in opts) || argv[i + 1] === undefined) {
    console.error(`opção inválida: ${argv[i]}`);
    process.exit(1);
  }
  opts[key] = key === 'port' || key === 'budget' ? Number(argv[i + 1]) : argv[i + 1];
}
opts.shot ??= opts.inimigos !== null ? 'modelo-inimigos.png' : `modelo-${opts.personagem}.png`;

const budgetTimer = setTimeout(() => {
  console.error(`TIMEOUT: orçamento de ${opts.budget}s estourado — abortando.`);
  process.exit(2);
}, opts.budget * 1000);

const cleanup = { server: null, browser: null };
process.on('exit', () => {
  if (cleanup.server !== null) {
    try {
      process.kill(-cleanup.server.pid, 'SIGTERM');
    } catch {
      /* já morreu */
    }
  }
  try {
    cleanup.browser?.process()?.kill('SIGTERM');
  } catch {
    /* já morreu */
  }
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1));

let exitCode = 1;
try {
  exitCode = await run();
} catch (error) {
  console.error(`FALHA: ${error?.message ?? error}`);
} finally {
  clearTimeout(budgetTimer);
  if (cleanup.browser !== null) await cleanup.browser.close().catch(() => {});
}
process.exit(exitCode);

async function run() {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
  const shell = path.join(
    os.homedir(),
    '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
  );
  const extraLibs = path.join(os.homedir(), '.cache/ms-playwright/extra-libs');
  if (!existsSync(shell) || !existsSync(path.join(extraLibs, 'libnspr4.so'))) {
    console.error('Chromium headless ou libs de sistema ausentes (ver tools/verify/headless.mjs).');
    return 1;
  }

  cleanup.server = spawn('npm', ['exec', '--', 'vite', '--port', String(opts.port), '--strictPort'], {
    cwd: root,
    detached: true,
    stdio: 'ignore',
  });
  const base = `http://localhost:${opts.port}/`;
  const deadline = Date.now() + 30_000;
  for (;;) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {
      /* ainda subindo */
    }
    if (Date.now() > deadline) throw new Error('servidor Vite não subiu em 30s');
    await new Promise((resolve) => setTimeout(resolve, 250));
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
  const page = await browser.newPage({ viewport: { width: 2000, height: 1200 } });
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[console] ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e}`));

  const qs =
    opts.inimigos !== null
      ? new URLSearchParams({ inimigos: opts.inimigos, fundo: opts.fundo })
      : new URLSearchParams({ personagem: opts.personagem, fundo: opts.fundo });
  const pageName = opts.inimigos !== null ? 'modelo-inimigos.html' : 'modelo.html';
  await page.goto(`${base}tools/verify/${pageName}?${qs}`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__modelo?.pronto === true, null, { timeout: 20_000 });
  const info = await page.evaluate(() => window.__modelo);
  await page.locator('canvas').screenshot({ path: opts.shot });
  console.log(`grade: colunas = ${info.poses.join(', ')}; linhas = ${info.cameras.join(', ')}`);
  console.log(`screenshot: ${opts.shot}`);

  if (errors.length > 0 || info.falhas.length > 0) {
    for (const line of [...errors, ...info.falhas]) console.error(`  ${line}`);
    console.error('VERIFICAÇÃO: FALHOU');
    return 1;
  }
  console.log('VERIFICAÇÃO: OK');
  return 0;
}
