import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Os cenários de balanceamento simulam minutos de run por personagem e
    // estouravam os 5 s padrão quando a suíte roda em paralelo (falha
    // intermitente até 2026-12-03). O teto é folga de máquina, não de lógica.
    testTimeout: 30_000,
  },
});
