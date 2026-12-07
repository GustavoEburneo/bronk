/**
 * Sincronização do save: quem vence em cada situação de login e quando a
 * gravação local sobe. Storage e nuvem falsos em memória.
 */
import { describe, expect, it, vi } from 'vitest';
import type { RemoteSave, SaveRemote, SyncStatus, SyncStorage } from './saveSync';
import { createSaveSync, SYNC_STORAGE_KEY } from './saveSync';

const KEY = 'save';

function fakeStorage(entries: Record<string, string> = {}): SyncStorage & { map: Map<string, string> } {
  const map = new Map(Object.entries(entries));
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
}

function fakeRemote(initial: Record<string, RemoteSave> = {}) {
  const saves = new Map(Object.entries(initial));
  let stamp = 100;
  let failing = false;
  const remote: SaveRemote = {
    async fetch(userId) {
      if (failing) throw new Error('sem rede');
      return saves.get(userId) ?? null;
    },
    async push(userId, raw) {
      if (failing) throw new Error('sem rede');
      const updatedAt = `t${stamp++}`;
      saves.set(userId, { raw, updatedAt });
      return updatedAt;
    },
  };
  return { remote, saves, fail: (on: boolean) => void (failing = on) };
}

function flags(owner: string | null, dirty: boolean, syncedAt: string | null): string {
  return JSON.stringify({ owner, dirty, syncedAt });
}

function setup(storage: ReturnType<typeof fakeStorage>, cloud: ReturnType<typeof fakeRemote>) {
  const onAdopt = vi.fn();
  const statuses: SyncStatus[] = [];
  const sync = createSaveSync({
    base: storage,
    saveKey: KEY,
    remote: cloud.remote,
    onAdopt,
    onStatus: (status) => statuses.push(status),
    debounceMs: 0,
  });
  return { sync, onAdopt, statuses };
}

describe('createSaveSync — login', () => {
  it('sobe o progresso local quando a conta ainda não tem save', async () => {
    const storage = fakeStorage({ [KEY]: '{"bananas":5}' });
    const cloud = fakeRemote();
    const { sync, onAdopt } = setup(storage, cloud);

    await sync.signedIn('ana');

    expect(cloud.saves.get('ana')?.raw).toBe('{"bananas":5}');
    expect(storage.map.get(SYNC_STORAGE_KEY)).toBe(flags('ana', false, 't100'));
    expect(onAdopt).not.toHaveBeenCalled();
    expect(sync.status).toBe('synced');
  });

  it('desce o save da conta em aparelho sem progresso', async () => {
    const storage = fakeStorage();
    const cloud = fakeRemote({ ana: { raw: '{"bananas":9}', updatedAt: 't1' } });
    const { sync, onAdopt } = setup(storage, cloud);

    await sync.signedIn('ana');

    expect(storage.map.get(KEY)).toBe('{"bananas":9}');
    expect(storage.map.get(SYNC_STORAGE_KEY)).toBe(flags('ana', false, 't1'));
    expect(onAdopt).toHaveBeenCalledOnce();
  });

  it('pede escolha quando há progresso sem dono E save na conta', async () => {
    const storage = fakeStorage({ [KEY]: '{"bananas":5}' });
    const cloud = fakeRemote({ ana: { raw: '{"bananas":9}', updatedAt: 't1' } });
    const { sync, onAdopt } = setup(storage, cloud);

    await sync.signedIn('ana');
    expect(sync.status).toBe('conflict');
    expect(storage.map.get(KEY)).toBe('{"bananas":5}');
    expect(cloud.saves.get('ana')?.raw).toBe('{"bananas":9}');

    await sync.resolveConflict('local');
    expect(cloud.saves.get('ana')?.raw).toBe('{"bananas":5}');
    expect(onAdopt).not.toHaveBeenCalled();
    expect(sync.status).toBe('synced');
  });

  it('conflito resolvido para a conta adota a nuvem', async () => {
    const storage = fakeStorage({ [KEY]: '{"bananas":5}' });
    const cloud = fakeRemote({ ana: { raw: '{"bananas":9}', updatedAt: 't1' } });
    const { sync, onAdopt } = setup(storage, cloud);

    await sync.signedIn('ana');
    await sync.resolveConflict('cloud');

    expect(storage.map.get(KEY)).toBe('{"bananas":9}');
    expect(onAdopt).toHaveBeenCalledOnce();
  });

  it('não mexe em nada quando o dono volta e a nuvem não mudou', async () => {
    const storage = fakeStorage({ [KEY]: '{"bananas":9}', [SYNC_STORAGE_KEY]: flags('ana', false, 't1') });
    const cloud = fakeRemote({ ana: { raw: '{"bananas":9}', updatedAt: 't1' } });
    const { sync, onAdopt } = setup(storage, cloud);

    await sync.signedIn('ana');

    expect(onAdopt).not.toHaveBeenCalled();
    expect(cloud.saves.get('ana')?.updatedAt).toBe('t1');
    expect(sync.status).toBe('synced');
  });

  it('desce a nuvem quando outro aparelho gravou e o local está limpo', async () => {
    const storage = fakeStorage({ [KEY]: '{"bananas":9}', [SYNC_STORAGE_KEY]: flags('ana', false, 't1') });
    const cloud = fakeRemote({ ana: { raw: '{"bananas":20}', updatedAt: 't2' } });
    const { sync, onAdopt } = setup(storage, cloud);

    await sync.signedIn('ana');

    expect(storage.map.get(KEY)).toBe('{"bananas":20}');
    expect(onAdopt).toHaveBeenCalledOnce();
  });

  it('sobe o local sujo do dono (jogou deslogado ou sem rede)', async () => {
    const storage = fakeStorage({ [KEY]: '{"bananas":12}', [SYNC_STORAGE_KEY]: flags('ana', true, 't1') });
    const cloud = fakeRemote({ ana: { raw: '{"bananas":9}', updatedAt: 't1' } });
    const { sync, onAdopt } = setup(storage, cloud);

    await sync.signedIn('ana');

    expect(cloud.saves.get('ana')?.raw).toBe('{"bananas":12}');
    expect(onAdopt).not.toHaveBeenCalled();
  });

  it('progresso de OUTRA conta cede para o save da conta que entrou', async () => {
    const storage = fakeStorage({ [KEY]: '{"bananas":5}', [SYNC_STORAGE_KEY]: flags('bia', false, 't7') });
    const cloud = fakeRemote({ ana: { raw: '{"bananas":9}', updatedAt: 't1' } });
    const { sync, onAdopt } = setup(storage, cloud);

    await sync.signedIn('ana');

    expect(storage.map.get(KEY)).toBe('{"bananas":9}');
    expect(onAdopt).toHaveBeenCalledOnce();
  });

  it('conta sem save não herda o progresso de outra conta', async () => {
    const storage = fakeStorage({ [KEY]: '{"bananas":5}', [SYNC_STORAGE_KEY]: flags('bia', false, 't7') });
    const cloud = fakeRemote();
    const { sync, onAdopt } = setup(storage, cloud);

    await sync.signedIn('ana');

    expect(storage.map.has(KEY)).toBe(false);
    expect(cloud.saves.has('ana')).toBe(false);
    expect(onAdopt).toHaveBeenCalledOnce();
  });

  it('falha de rede vira estado de erro e preserva o save local', async () => {
    const storage = fakeStorage({ [KEY]: '{"bananas":5}' });
    const cloud = fakeRemote();
    cloud.fail(true);
    const { sync } = setup(storage, cloud);

    await sync.signedIn('ana');

    expect(sync.status).toBe('error');
    expect(storage.map.get(KEY)).toBe('{"bananas":5}');
  });
});

describe('createSaveSync — gravação', () => {
  it('gravação do cofre sobe para a conta logada', async () => {
    const storage = fakeStorage({ [KEY]: '{"bananas":5}' });
    const cloud = fakeRemote();
    const { sync } = setup(storage, cloud);
    await sync.signedIn('ana');

    sync.storage!.setItem(KEY, '{"bananas":6}');
    await sync.flush();

    expect(cloud.saves.get('ana')?.raw).toBe('{"bananas":6}');
    expect(storage.map.get(SYNC_STORAGE_KEY)).toBe(flags('ana', false, 't101'));
  });

  it('sem conta, grava só no aparelho e não marca dono', async () => {
    const storage = fakeStorage();
    const cloud = fakeRemote();
    const { sync } = setup(storage, cloud);

    sync.storage!.setItem(KEY, '{"bananas":1}');
    await sync.flush();

    expect(storage.map.get(KEY)).toBe('{"bananas":1}');
    expect(storage.map.has(SYNC_STORAGE_KEY)).toBe(false);
    expect(cloud.saves.size).toBe(0);
  });

  it('deslogado, o save do dono fica sujo e sobe no próximo login', async () => {
    const storage = fakeStorage({ [KEY]: '{"bananas":5}' });
    const cloud = fakeRemote();
    const { sync } = setup(storage, cloud);
    await sync.signedIn('ana');
    sync.signedOut();

    sync.storage!.setItem(KEY, '{"bananas":8}');
    await sync.flush();
    expect(cloud.saves.get('ana')?.raw).toBe('{"bananas":5}');

    await sync.signedIn('ana');
    expect(cloud.saves.get('ana')?.raw).toBe('{"bananas":8}');
  });

  it('envio que falha mantém o save sujo para a próxima tentativa', async () => {
    const storage = fakeStorage({ [KEY]: '{"bananas":5}' });
    const cloud = fakeRemote();
    const { sync } = setup(storage, cloud);
    await sync.signedIn('ana');

    cloud.fail(true);
    sync.storage!.setItem(KEY, '{"bananas":6}');
    await sync.flush();
    expect(sync.status).toBe('error');

    cloud.fail(false);
    sync.storage!.setItem(KEY, '{"bananas":7}');
    await sync.flush();
    expect(cloud.saves.get('ana')?.raw).toBe('{"bananas":7}');
    expect(sync.status).toBe('synced');
  });

  it('sem storage fica inerte', async () => {
    const cloud = fakeRemote();
    const sync = createSaveSync({ base: null, saveKey: KEY, remote: cloud.remote, onAdopt: () => {} });
    await sync.signedIn('ana');
    expect(sync.storage).toBeNull();
    expect(cloud.saves.size).toBe(0);
  });
});
