# Contrato da arte — MUNDO (objetos, coletáveis, armas, veículos, props)

> Mantido pelo artista técnico. Vale para tudo que NÃO é personagem nem inimigo.
> Origem: passe de arte de 2026-12-07 (a receita da capivara de 2026-12-06 levada ao mundo).
> Direção atual: "Brasil de rua, encardido" (2026-12-09, GDD e DECISIONS). As seções "Banho de encardido"
> e "Olhos e rostos" valem também para personagens e inimigos.
> Arte 100% por código; nenhum asset externo. Estilo e motor vêm do GDD/TECH.

## Estilo
- Paleta encardida (tinta desbotada, papel amarelado): as mesmas de `src/theme/tokens.ts`, copiadas em `INK`
  (`src/render/worldTextures.ts`, string) e `INK_HEX` (`src/render/palette.ts`, número).
  O render não importa de `theme/`/`ui/`; mudou uma, mude as três.

  | Tinta | Cor | Tinta | Cor |
  |---|---|---|---|
  | preto | `#1a1612` | amarelo | `#e0b021` |
  | papel | `#e4d6b0` | azul | `#2f4a9c` |
  | verde | `#3f8a4a` | vermelho | `#c2291f` |
  | verde fundo | `#2c5a36` | laranja | `#d9691e` |
- Textura de canvas "pintada mal", com detalhe de história (remendo, fita zebrada, adesivo, lambe-lambe, pichação).
- O tosco fica na forma; a sujeira vem por cima. Nada de cor berrante de desenho animado.
- Texto de placa: português, original, engraçado, **sem marca, sem nome de pessoa real** (GDD, "Diretrizes de tema").
- Letra: `brushText` (alfabeto de traços próprio, A–Z, 0–9, acentos). **Não usar `ctx.font`**: as fontes da UI
  podem não estar carregadas na criação da textura e o headless não as tem.

## Banho de encardido
- `toCrudeTexture` (`src/render/canvasTexture.ts`) passa `washWithGrime` em toda textura pintada: uma demão rala de
  poeira marrom (`GRIME_WASH`), em `source-atop` — o que é transparente continua transparente.
- Pinte com as tintas da paleta e deixe o banho sujar: **não escureça a cor à mão** para "encardir" nem crie
  outro banho por arquivo. `toPlainTexture` (partículas, halos) não leva o banho.
- A luz compensa o banho: hemisfério mais forte em `DEFAULT_LIGHT` (`src/render/palette.ts`) e céu/luz por mapa
  dessaturados em `src/render/sky.ts` (sol de mormaço, azul cansado). Textura nova que escurecer a leitura de
  inimigo se resolve na luz do mapa, não tirando o banho.

## Lambe-lambe e pichação
- `pasteStreetPoster(ctx, rnd, cx, cy, largura, altura, index)`: papel de gráfica barata colado torto, canto
  arrancado, barra em serrilha, cola escorrida. O dizer sai de `STREET_POSTERS` (original, genérico, erro de
  português de propósito); `index` escolhe dizer e papel.
- `sprayTag(ctx, rnd, x, y, largura, altura, cor)`: pichação **ilegível** por construção — parece escrita, não diz
  nada. Nunca sigla, nome ou símbolo real.
- Os dois pintam DENTRO de uma textura existente (placas do atlas, fachada, lateral de veículo, orelhão): custo
  zero de draw call. No atlas, o lambe-lambe só entra em placa com 2ª linha curta (até 7 letras) e a pichação é
  traço fino: sujeira não tampa a piada.
- Fachada de prédio: 96×128 (`createBuildingTexture`, `src/render/jankTextures.ts`); as janelas seguem na grade
  de 48×64 e só a sujeira do térreo usa o pixel novo.

## Olhos e rostos (personagens, inimigos e veículos)
- Regra: rosto **feio, não fofo** (GDD, "Rostos"): olho torto ou desalinhado, olheira, dente faltando, barba
  por fazer. Nada de olho grande, redondo e brilhante; nada de simetria.
- O olho é um só: `createTiredEyeTexture` (`src/render/eyeTexture.ts`, 64×64) — branco amarelado com veias,
  pálpebra pesada em cima e olheira roxa embaixo — no `map` do material branco (`EYE_WHITE_HEX`). Não crie
  outro material de olho.
- Inimigo e chefe: `createEnemyEyeMaterials`, `eyeball`, `pupil` e `vehicleEyes` (`src/render/enemyParts.ts`).
  Cada olho sorteia a própria queda de pálpebra pelo lugar dele; a pupila sai miúda e vesga, com sobrancelha
  torta no mesmo material preto.
- Personagem: `createEyeWhiteMaterial`, `createDroopyEye`, `addBipedEyes`, `LEFT_LID`/`RIGHT_LID`
  (`src/render/player/shared.ts`) — o olho esquerdo é o caído.
- Entorte o olho com `droopEyeGeometry` ANTES de transladar a esfera. Peça que reusa o material branco sem ser
  olho (dente, sola, tufo de pelo) passa por `paintEyeWhitePlain`, senão sai com veia.
- O humor mira o cansaço e o perrengue, nunca um traço de pessoa ou grupo real (GDD, "Diretrizes de tema").

## Onde mora cada coisa
| O quê | Arquivo |
|---|---|
| Texturas do mundo + atlas de placas + `brushText` + lambe-lambe e pichação | `src/render/worldTextures.ts` |
| Banho de encardido / olho cansado | `src/render/canvasTexture.ts` / `src/render/eyeTexture.ts` |
| Orbe de XP ("bala de troco") | `src/render/orbInstances.ts` |
| Raspadinha, baú | `src/render/pickupView.ts` |
| Pião, rojão, capotão, dendê, coco | `src/render/weaponView.ts` |
| Veículo da cidade | `src/render/hazardView.ts` |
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
  grupo entorta — desfaça a escala no Mesh (ver as rodas em `hazardView.ts`).

## Legibilidade (vem antes do enfeite)
- Coletável tem emissivo e disco/halo no chão. Formas distintas: bala (XP) ≠ bilhete que gira (raspadinha) ≠ baú
  de tampa batendo.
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
