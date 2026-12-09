# BRonk

Jogo web em TypeScript (Vite, Three.js, Vitest). Fontes da verdade: `docs/GDD.md` (design),
`docs/TECH.md` (arquitetura e convenções) e `docs/DECISIONS.md` (decisões).

## Toda alteração de código

Qualquer pedido que mude código em `src/` passa pelo agente `code-standards`
(`.claude/agents/code-standards.md`) antes de ser dado por pronto: acione-o para implementar a
alteração ou para conferir e ajustar a que foi feita. As regras dele valem também quando você
edita direto, sem delegar. O resumo:

- Procure um helper existente antes de criar outro (`src/core/`, `src/data/rules.ts`,
  `src/ui/dom.ts`, `src/ui/format.ts`, `src/ui/screens/screenTheme.ts`,
  `src/render/canvasTexture.ts`, `src/render/instancing.ts`).
- Respeite o fluxo `core` ← `data` ← `sim` ← (`render`, `audio`, `ui`, `app`, `meta`, `net`) ← `main.ts`.
- Regra de jogo só na sim ou em `src/data`; render e interface leem, não recalculam.
- Constantes com nome; valores de balanceamento nas tabelas de `src/data`.
- Funções de até cerca de 80 linhas, um arquivo por responsabilidade, nomes que dizem a intenção.
- Sem `any`, sem `innerHTML`, sem alocação por frame, sem código morto.

## Comandos

- `npm run typecheck` e `npm test` depois de qualquer alteração; relate o resultado real.
- `npm run build` antes de publicar.
- Não rode `npm run dev`, `vite` nem `vitest` em modo watch em primeiro plano: não retornam.
