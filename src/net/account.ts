/**
 * Conta do jogador: login por e-mail e senha (Supabase Auth) e a ligação do
 * save local com a nuvem (`saveSync`). A UI lê `state` e assina mudanças;
 * nenhum outro módulo fala com o Supabase.
 *
 * A senha nunca passa por código nosso além da chamada de login: quem guarda
 * (com hash) e valida é o Supabase.
 */
import type { AuthError, SupabaseClient, User } from '@supabase/supabase-js';
import type { KeyValueStorage } from '../meta/storage';
import type { SaveRemote, SyncStatus, SyncStorage } from './saveSync';
import { createSaveSync } from './saveSync';

export const DISPLAY_NAME_MIN = 3;
export const DISPLAY_NAME_MAX = 20;
/** Mínimo do Supabase por padrão; aumentar lá exige aumentar aqui. */
export const PASSWORD_MIN = 6;

export interface AccountUser {
  id: string;
  email: string;
  displayName: string;
}

export interface AccountState {
  /** null = jogando sem conta. */
  user: AccountUser | null;
  sync: SyncStatus;
}

export interface SignUpResult {
  /** Mensagem pronta para o jogador, ou null se deu certo. */
  error: string | null;
  /** true = conta criada, mas o login só vale depois do link do e-mail. */
  needsConfirmation: boolean;
}

export interface Account {
  readonly state: AccountState;
  /** Storage a entregar ao cofre de meta (avisa as gravações à sincronização). */
  readonly storage: KeyValueStorage | null;
  /**
   * Resolve quando o cliente termina de restaurar a sessão guardada (com ou
   * sem usuário). Antes disso `state.user` é null mesmo para quem está logado.
   */
  readonly ready: Promise<void>;
  subscribe(listener: () => void): () => void;
  /** Devolve a mensagem de erro para o jogador, ou null se entrou. */
  signIn(email: string, password: string): Promise<string | null>;
  signUp(email: string, password: string, displayName: string): Promise<SignUpResult>;
  signOut(): Promise<void>;
  resolveConflict(keep: 'cloud' | 'local'): Promise<void>;
}

export interface AccountOptions {
  client: SupabaseClient;
  /** Storage real do navegador (null = indisponível). */
  base: SyncStorage | null;
  /** Chave do save do cofre de meta. */
  saveKey: string;
  /** O save da nuvem substituiu o local: o cofre precisa ser recarregado. */
  onAdopt(): void;
}

const SAVE_TABLE = 'player_save';

export function createAccount(options: AccountOptions): Account {
  const { client } = options;
  const listeners = new Set<() => void>();
  let user: AccountUser | null = null;
  let markReady: () => void = () => undefined;
  const ready = new Promise<void>((resolve) => {
    markReady = resolve;
  });

  const notify = (): void => {
    for (const listener of listeners) listener();
  };

  const remote: SaveRemote = {
    async fetch(userId) {
      const { data, error } = await client
        .from(SAVE_TABLE)
        .select('data, updated_at')
        .eq('user_id', userId)
        .maybeSingle();
      if (error !== null) throw error;
      if (data === null) return null;
      return { raw: JSON.stringify(data.data), updatedAt: String(data.updated_at) };
    },
    async push(userId, raw) {
      const { data, error } = await client
        .from(SAVE_TABLE)
        .upsert({ user_id: userId, data: JSON.parse(raw) as unknown })
        .select('updated_at')
        .single();
      if (error !== null) throw error;
      return String(data.updated_at);
    },
  };

  const sync = createSaveSync({
    base: options.base,
    saveKey: options.saveKey,
    remote,
    onAdopt: options.onAdopt,
    onStatus: notify,
  });

  function applySession(sessionUser: User | null): void {
    const previousId = user?.id ?? null;
    user = sessionUser === null ? null : toAccountUser(sessionUser);
    if (user !== null && user.id !== previousId) void sync.signedIn(user.id);
    if (user === null && previousId !== null) sync.signedOut();
    markReady();
    notify();
  }

  // O callback roda dentro de uma trava do cliente de auth: chamar o próprio
  // cliente de dentro dele trava. Por isso a reação vai para a próxima tarefa.
  client.auth.onAuthStateChange((_event, session) => {
    setTimeout(() => applySession(session?.user ?? null), 0);
  });

  // Aba escondida ou fechando: sobe o que estiver esperando o debounce.
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void sync.flush();
    });
  }

  return {
    get state(): AccountState {
      return { user, sync: sync.status };
    },
    storage: sync.storage,
    ready,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async signIn(email: string, password: string): Promise<string | null> {
      const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
      return error === null ? null : describeAuthError(error);
    },
    async signUp(email: string, password: string, displayName: string): Promise<SignUpResult> {
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { display_name: displayName.trim() },
          // O link de confirmação volta para o jogo, onde quer que ele esteja hospedado.
          emailRedirectTo: window.location.origin + window.location.pathname,
        },
      });
      if (error !== null) return { error: describeAuthError(error), needsConfirmation: false };
      return { error: null, needsConfirmation: data.session === null };
    },
    async signOut(): Promise<void> {
      await sync.flush();
      // Só deste aparelho: a conta segue logada nos outros.
      await client.auth.signOut({ scope: 'local' });
    },
    resolveConflict: (keep) => sync.resolveConflict(keep),
  };
}

function toAccountUser(sessionUser: User): AccountUser {
  const metadata = sessionUser.user_metadata as Record<string, unknown>;
  const nick = metadata['display_name'];
  return {
    id: sessionUser.id,
    email: sessionUser.email ?? '',
    displayName: typeof nick === 'string' && nick.trim() !== '' ? nick.trim() : 'Jogador',
  };
}

/** Erros do Supabase Auth em português, pelo código (a mensagem deles muda). */
function describeAuthError(error: Pick<AuthError, 'code' | 'status'>): string {
  switch (error.code) {
    case 'invalid_credentials':
      return 'E-mail ou senha incorretos.';
    case 'email_not_confirmed':
      return 'Confirme seu e-mail pelo link que enviamos antes de entrar.';
    case 'user_already_exists':
    case 'email_exists':
      return 'Já existe uma conta com este e-mail.';
    case 'weak_password':
      return `Senha fraca: use pelo menos ${PASSWORD_MIN} caracteres.`;
    case 'email_address_invalid':
    case 'validation_failed':
      return 'E-mail inválido.';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.';
    case 'signup_disabled':
      return 'O cadastro está fechado no momento.';
    default:
      return error.status === undefined || error.status === 0
        ? 'Sem conexão com o servidor. Confira sua internet.'
        : 'Não deu certo agora. Tente de novo em instantes.';
  }
}
