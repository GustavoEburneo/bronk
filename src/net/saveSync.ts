/**
 * Sincronização do save (cofre de meta) com a nuvem.
 *
 * O jogo continua lendo e gravando no storage local, como sempre; este módulo
 * fica EM VOLTA dele: `storage` é um decorador que avisa cada gravação, e
 * `signedIn` decide, no login, qual lado vale.
 *
 * Regras:
 * - Cada save local tem um DONO (a conta que o sincronizou por último) e uma
 *   marca de SUJO (mudou e ainda não subiu). Ficam em `SYNC_STORAGE_KEY`.
 * - Login do dono: sujo sobe; limpo desce se a nuvem mudou (outro aparelho).
 * - Login de conta nova neste aparelho: sem save na nuvem, o local sobe; sem
 *   save local, a nuvem desce; com os dois, o progresso SEM DONO pede escolha
 *   ao jogador (`conflict`) e o progresso de OUTRA conta cede para a nuvem.
 * - Adotar a nuvem regrava o storage e chama `onAdopt` (o integrador recarrega
 *   a página: o cofre lê o storage uma vez, no boot).
 * - Entre aparelhos vale a última gravação.
 *
 * Sem rede nada quebra: o erro vira estado, o save segue local e sujo, e sobe
 * na próxima gravação ou no próximo login.
 */

import type { KeyValueStorage } from '../meta/storage';

export const SYNC_STORAGE_KEY = 'bronk.sync.v1';

export type SyncStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface RemoteSave {
  /** Texto JSON do save. */
  raw: string;
  /** Carimbo do servidor (opaco: só comparado por igualdade). */
  updatedAt: string;
}

export interface SaveRemote {
  fetch(userId: string): Promise<RemoteSave | null>;
  /** Grava e devolve o carimbo novo do servidor. */
  push(userId: string, raw: string): Promise<string>;
}

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'conflict' | 'error';

export interface SaveSyncOptions {
  /** Storage real (null = navegador sem storage: a sincronização fica inerte). */
  base: SyncStorage | null;
  /** Chave do save a sincronizar. */
  saveKey: string;
  remote: SaveRemote;
  /** A nuvem foi adotada: o storage mudou por baixo do cofre já carregado. */
  onAdopt(): void;
  onStatus?(status: SyncStatus): void;
  /** Espera entre a gravação local e o envio (ms). */
  debounceMs?: number;
}

export interface SaveSync {
  /** Storage para entregar ao cofre no lugar do real. */
  readonly storage: KeyValueStorage | null;
  readonly status: SyncStatus;
  signedIn(userId: string): Promise<void>;
  signedOut(): void;
  /** Resolve um `conflict`: fica o progresso da conta ou o deste aparelho. */
  resolveConflict(keep: 'cloud' | 'local'): Promise<void>;
  /** Envia agora o que estiver pendente (ex.: ao esconder a aba). */
  flush(): Promise<void>;
}

interface SyncFlags {
  owner: string | null;
  dirty: boolean;
  syncedAt: string | null;
}

export function createSaveSync(options: SaveSyncOptions): SaveSync {
  const { base, saveKey, remote, onAdopt } = options;
  const debounceMs = options.debounceMs ?? 2000;

  let userId: string | null = null;
  let status: SyncStatus = 'idle';
  let pendingConflict: RemoteSave | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** Conta as gravações locais: um envio só limpa o "sujo" se nada mudou no meio. */
  let writes = 0;
  /** Envios em série: dois ao mesmo tempo poderiam chegar fora de ordem. */
  let queue: Promise<void> = Promise.resolve();

  function setStatus(next: SyncStatus): void {
    if (status === next) return;
    status = next;
    options.onStatus?.(next);
  }

  function readFlags(): SyncFlags {
    const empty: SyncFlags = { owner: null, dirty: false, syncedAt: null };
    if (base === null) return empty;
    try {
      const parsed: unknown = JSON.parse(base.getItem(SYNC_STORAGE_KEY) ?? 'null');
      if (typeof parsed !== 'object' || parsed === null) return empty;
      const record = parsed as Record<string, unknown>;
      return {
        owner: typeof record['owner'] === 'string' ? record['owner'] : null,
        dirty: record['dirty'] === true,
        syncedAt: typeof record['syncedAt'] === 'string' ? record['syncedAt'] : null,
      };
    } catch {
      return empty;
    }
  }

  function writeFlags(flags: SyncFlags): void {
    try {
      base?.setItem(SYNC_STORAGE_KEY, JSON.stringify(flags));
    } catch {
      // storage cheio/negado: a sincronização só fica menos esperta
    }
  }

  function readLocal(): string | null {
    try {
      return base?.getItem(saveKey) ?? null;
    } catch {
      return null;
    }
  }

  function adopt(user: string, save: RemoteSave): void {
    if (base === null) return;
    try {
      base.setItem(saveKey, save.raw);
    } catch {
      setStatus('error');
      return;
    }
    writeFlags({ owner: user, dirty: false, syncedAt: save.updatedAt });
    setStatus('synced');
    onAdopt();
  }

  /** Sobe o save local da conta `user`. Lança em falha de rede. */
  async function upload(user: string): Promise<void> {
    const raw = readLocal();
    if (raw === null) {
      writeFlags({ owner: user, dirty: false, syncedAt: null });
      return;
    }
    const writesBefore = writes;
    writeFlags({ ...readFlags(), owner: user, dirty: true });
    const updatedAt = await remote.push(user, raw);
    // Saiu da conta no meio do envio: as marcas já não são desta sessão.
    if (userId !== user) return;
    writeFlags({ owner: user, dirty: writes !== writesBefore, syncedAt: updatedAt });
  }

  function enqueue(task: () => Promise<void>): Promise<void> {
    queue = queue.then(async () => {
      try {
        await task();
      } catch {
        setStatus('error');
      }
    });
    return queue;
  }

  function pushPending(): Promise<void> {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    return enqueue(async () => {
      const user = userId;
      if (user === null || status === 'conflict') return;
      const flags = readFlags();
      if (flags.owner !== user || !flags.dirty) return;
      setStatus('syncing');
      await upload(user);
      if (userId === user) setStatus('synced');
    });
  }

  function onLocalWrite(): void {
    writes += 1;
    const flags = readFlags();
    // Save sem dono (jogando sem conta) não tem para onde subir.
    if (flags.owner === null) return;
    if (!flags.dirty) writeFlags({ ...flags, dirty: true });
    if (userId === null || userId !== flags.owner) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void pushPending();
    }, debounceMs);
  }

  const storage: KeyValueStorage | null =
    base === null
      ? null
      : {
          getItem: (key) => base.getItem(key),
          setItem(key, value) {
            base.setItem(key, value);
            if (key === saveKey) onLocalWrite();
          },
        };

  return {
    storage,
    get status(): SyncStatus {
      return status;
    },
    signedIn(user: string): Promise<void> {
      userId = user;
      pendingConflict = null;
      if (base === null) return Promise.resolve();
      return enqueue(async () => {
        if (userId !== user) return;
        setStatus('syncing');
        const cloud = await remote.fetch(user);
        if (userId !== user) return;
        const flags = readFlags();
        const local = readLocal();

        if (flags.owner === user) {
          if (flags.dirty || cloud === null) {
            await upload(user);
          } else if (cloud.updatedAt !== flags.syncedAt) {
            adopt(user, cloud);
            return;
          }
        } else if (cloud === null) {
          if (flags.owner !== null && local !== null) {
            // Aparelho com progresso de OUTRA conta e esta ainda sem save:
            // começa do zero em vez de herdar o que não é dela.
            base.removeItem(saveKey);
            writeFlags({ owner: user, dirty: false, syncedAt: null });
            setStatus('synced');
            onAdopt();
            return;
          }
          await upload(user);
        } else if (local === null || flags.owner !== null) {
          adopt(user, cloud);
          return;
        } else {
          pendingConflict = cloud;
          setStatus('conflict');
          return;
        }
        if (userId === user) setStatus('synced');
      });
    },
    signedOut(): void {
      userId = null;
      pendingConflict = null;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      setStatus('idle');
    },
    resolveConflict(keep: 'cloud' | 'local'): Promise<void> {
      const cloud = pendingConflict;
      const user = userId;
      if (cloud === null || user === null) return Promise.resolve();
      pendingConflict = null;
      if (keep === 'cloud') {
        adopt(user, cloud);
        return Promise.resolve();
      }
      setStatus('syncing');
      return enqueue(async () => {
        await upload(user);
        if (userId === user) setStatus('synced');
      });
    },
    flush(): Promise<void> {
      return timer === null ? queue : pushPending();
    },
  };
}
