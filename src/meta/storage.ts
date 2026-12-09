/**
 * Borda única com o armazenamento do navegador, compartilhada pelo cofre de
 * meta, pelas configurações e pela sincronização de save. Nada aqui lança:
 * storage inacessível ou conteúdo corrompido degradam para "sem dado".
 */

/** Subconjunto de Storage usado para ler e gravar (injetável nos testes). */
export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * localStorage com o ACESSO guardado: em alguns navegadores só tocar na
 * propriedade lança (política de privacidade). null = sem persistência.
 */
export function resolveLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Lê `key` e devolve o objeto JSON gravado. null quando o storage está
 * inacessível, a chave não existe ou o conteúdo não é um objeto JSON — quem
 * chama segue com os padrões, e a próxima gravação regrava são.
 */
export function readJsonRecord(store: KeyValueStorage, key: string): Record<string, unknown> | null {
  let raw: string | null = null;
  try {
    raw = store.getItem(key);
  } catch {
    return null;
  }
  if (raw === null) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  return parsed as Record<string, unknown>;
}
