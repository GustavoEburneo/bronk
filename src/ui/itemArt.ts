/**
 * ARTE DOS ITENS — substitui os emojis por desenho próprio, 100% por código.
 *
 * Direção: "cartaz de mercadinho / lambe-lambe" — o impresso barato de rua
 * brasileiro. Três regras fazem o estilo e valem para TODO ícone novo:
 *  1. CONTORNO de pincel atômico: preto, grosso, tremido (filtro de
 *     deslocamento com semente por ícone — nenhum traço sai igual ao outro);
 *  2. COR CHAPADA FORA DE REGISTRO: a tinta colorida é impressa deslocada do
 *     contorno, como serigrafia mal batida;
 *  3. PALETA CURTA de tinta de cartaz (amarelo-ovo, vermelho-oferta, azul-bic,
 *     verde-bandeira...) sobre um selo de fundo com retícula, que diz a
 *     CATEGORIA do item (arma = splash de oferta, relíquia = selo roxo, ...).
 *
 * Cada desenho é uma lista de formas `[tinta, caminho]` numa prancha 48×48; o
 * montador gera as duas camadas (cor deslocada + contorno) a partir da mesma
 * lista. O SVG final vira `background-image` (data URI): o navegador
 * rasteriza uma vez por tamanho, sem custo por frame e sem colisão de ids.
 *
 * As tabelas de dados seguem com o campo `icon` (emoji) como FALLBACK
 * textual: quem não tiver desenho aqui cai nele (ver `artIcon`). O teste
 * `itemArt.test.ts` garante que todo item das tabelas tem desenho.
 *
 * Organização (este arquivo é só o ponto de entrada da API pública):
 *  - `itemArtPaths.ts`: tipos, tintas e a mini-linguagem de caminhos;
 *  - `itemArtData.ts`: a tabela de desenhos;
 *  - `itemArtSvg.ts`: categorias, montador do SVG e caches;
 *  - `richText.ts`: aplicação no DOM e texto com desenho embutido.
 */
export type { ArtCategory } from './itemArtSvg';
export { artSvg, hasArt } from './itemArtSvg';
export { artIcon, paintArt, richSpan, setRichText, upgradeCategory } from './richText';
