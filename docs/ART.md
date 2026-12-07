# Contrato da arte — MUNDO (objetos, coletáveis, armas, veículos, props)

> Mantido pelo artista técnico. Vale para tudo que NÃO é personagem nem inimigo.
> Origem: passe de arte de 2026-12-07 (a receita da capivara de 2026-12-06 levada ao mundo).
> Arte 100% por código; nenhum asset externo. Estilo e motor vêm do GDD/TECH.

## Estilo
- Tinta de cartaz saturada: as mesmas de `src/theme/tokens.ts`, copiadas em `INK` (`src/render/worldTextures.ts`).
  O render não importa de `theme/`/`ui/`; mudou um token, mude o `INK`.
- Textura de canvas "pintada mal", com detalhe de história (remendo, fita zebrada, adesivo, pichação).
- Texto de placa: português, original, engraçado, **sem marca, sem nome de pessoa real** (GDD, "Diretrizes de tema").
- Letra: `brushText` (alfabeto de traços próprio, A–Z, 0–9, acentos). **Não usar `ctx.font`**: as fontes da UI
  podem não estar carregadas na criação da textura e o headless não as tem.

## Onde mora cada coisa
| O quê | Arquivo |
|---|---|
| Texturas do mundo + atlas de placas + `brushText` | `src/render/worldTextures.ts` |
| Orbe de XP ("bala de troco") | `src/render/orbInstances.ts` |
| Raspadinha, baú, caixote | `src/render/pickupView.ts` |
| Pião, rojão, capotão, dendê, coco | `src/render/weaponView.ts` |
| Caminhão da entrega / veículo da cidade | `src/render/deliveryView.ts` / `hazardView.ts` |
| Orelhão / botijão e oratório | `src/render/orelhaoView.ts` / `worldObjectsView.ts` |
| Props de mapa (lote estático) | `src/render/mapProps.ts` |

## Regras de custo (orçamento do TECH)
- **Prop estático** entra no lote (`staticBatch.ts`). Cor chapada = zero draw call a mais. Textura = +1 draw call por
  célula de 80 u em que o material aparece. Por isso **toda placa do cenário sai do atlas único**
  (`createWorldAtlasTexture`, 512×512, 12 placas de 256×80 + fita zebrada) com UM material.
  Não pôr placa do atlas em prop que existe em toda célula do mapa (ex.: poste).
- Emissivo não sobrevive ao lote de cor chapada: acento aceso em prop estático usa `MeshBasicMaterial` chapado
  ou o material do atlas.
- **Objeto instanciado continua instanciado** (orbes: 1 geometria, cor por instância; a textura é em tons de branco).
- Objeto dinâmico: peças de mesma tinta fundidas com `mergeGeometries`; nada alocado por frame.
- Veículos são modelados com comprimento unitário no X (o grupo é esticado por `length`): peça girada dentro do
  grupo entorta — desfaça a escala no Mesh (ver a carga do caminhão).

## Legibilidade (vem antes do enfeite)
- Coletável tem emissivo e disco/halo no chão. Formas distintas: bala (XP) ≠ bilhete que gira (raspadinha) ≠ baú
  de tampa batendo ≠ caixote aberto parado.
- Faixa de valor do XP: verde / azul / dourado, também pelo tamanho.
- A mancha do dendê fica entre 88% e 100% do raio de acerto; anéis de alvo/explosão não mudaram.

## Como conferir
- Close: `tools/verify/modelo-mundo.html?set=coletaveis|armas|interativos|veiculos|cidade|feira|rio`
  (linhas = câmera perto / costas / jogo), `?atlas=1` (o atlas em 2D) e `?cena=cidade|feira|rio`
  (mapa de verdade com a câmera do jogo; `window.__modelo.draws` traz lotes do atlas e draw calls por quadro).
- Jogo: `npm run verify:headless` por mapa (TECH, "Verificação jogável").

## Placa nova
1. Acrescente a entrada em `SIGNS` (o atlas tem 12 vagas, todas ocupadas: trocar uma ou ampliar o atlas).
2. Use `sign(node, id, largura, x, y, z)` em `mapProps.ts` (duas faces; proporção 3,2:1).
3. Rode `?atlas=1` e o `?set=` do mapa; confira o texto na linha "jogo".
