import type * as THREE from 'three';
import type { EnemyTypeDef } from '../data/enemies';
import type { EnemyTypeModel } from './enemyParts';
import { createBritadeiraModel, createConeModel, createPomboModel, createRatoModel } from './enemyModelsAvenida';
import { createBetoneiraModel, createCarroOvoModel, createTrioModel } from './enemyModelsChefes';
import { createAbacaxiModel, createCarrinhoModel, createGalinhaModel, createMaritacaModel } from './enemyModelsFeira';
import { createBolaModel, createCocoModel, createSaguiModel, createUrubuModel } from './enemyModelsRio';

// Peças e contratos moram em enemyParts.ts; os modelos, num arquivo por mapa
// (enemyModelsAvenida/Feira/Rio/Chefes.ts). Aqui fica só o despacho por id.
export type { EnemyAnimStyle, EnemyTypeModel } from './enemyParts';
export { createEnemyEyeMaterials } from './enemyParts';


/**
 * Modelo por id de tipo (mesmo padrão do createPlayerView: visual novo = ramo
 * novo aqui; tipo sem visual é erro claro no boot, não cone silencioso).
 * TODAS as dimensões derivam de `type.radius` — nada espelha a tabela.
 */
export function createEnemyTypeModel(
  type: EnemyTypeDef,
  eyeWhite: THREE.Material,
  eyeBlack: THREE.Material,
): EnemyTypeModel {
  const r = type.radius;
  switch (type.id) {
    case 'cone':
      return createConeModel(r, eyeWhite, eyeBlack);
    case 'rato':
      return createRatoModel(r, eyeWhite, eyeBlack);
    case 'britadeira':
      return createBritadeiraModel(r, eyeWhite, eyeBlack);
    case 'pombo':
      return createPomboModel(r, eyeBlack);
    case 'galinha':
      return createGalinhaModel(r, eyeWhite, eyeBlack);
    case 'carrinho':
      return createCarrinhoModel(r, type.moveSpeed, eyeWhite, eyeBlack);
    case 'abacaxi':
      return createAbacaxiModel(r, eyeWhite, eyeBlack);
    case 'maritaca':
      return createMaritacaModel(r, eyeBlack);
    case 'sagui':
      return createSaguiModel(r, eyeWhite, eyeBlack);
    case 'bola':
      return createBolaModel(r, type.moveSpeed, eyeWhite, eyeBlack);
    case 'coco':
      return createCocoModel(r, eyeWhite, eyeBlack);
    case 'urubu':
      return createUrubuModel(r, eyeBlack);
    case 'betoneira':
      return createBetoneiraModel(r, type.moveSpeed, eyeWhite, eyeBlack);
    case 'carroovo':
      return createCarroOvoModel(r, type.moveSpeed, eyeWhite, eyeBlack);
    case 'trio':
      return createTrioModel(r, type.moveSpeed, eyeWhite, eyeBlack);
    default:
      throw new Error(`tipo de inimigo sem modelo de render: ${type.id}`);
  }
}

