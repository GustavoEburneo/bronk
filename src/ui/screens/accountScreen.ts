/**
 * Tela de CONTA: entrar, criar conta, ver a situação da sincronização do save
 * e sair. Só fala com `Account` (net/account.ts); não conhece o Supabase.
 *
 * Três visões, trocadas conforme o estado da conta:
 * - formulário (deslogado), alternando entre "entrar" e "criar conta";
 * - escolha de progresso (login em aparelho que já tinha progresso sem conta);
 * - conta logada (apelido, e-mail, situação do save e SAIR).
 */
import type { Account } from '../../net/account';
import { DISPLAY_NAME_MAX, DISPLAY_NAME_MIN, PASSWORD_MIN } from '../../net/account';
import type { SyncStatus } from '../../net/saveSync';
import { blurWithin, el, injectScreenThemeOnce, injectStyleOnce, type Screen } from './screenTheme';

const SYNC_LABEL: Record<SyncStatus, string> = {
  idle: '',
  syncing: '⏳ Sincronizando o progresso…',
  synced: '✅ Progresso salvo na sua conta.',
  conflict: '',
  error: '⚠️ Sem conexão: o progresso fica neste aparelho e sobe quando a rede voltar.',
};

function field(
  labelText: string,
  id: string,
  type: string,
  autocomplete: string,
): { row: HTMLElement; input: HTMLInputElement } {
  const row = el('label', 'account-field', null);
  row.append(el('span', 'account-label', labelText));
  const input = document.createElement('input');
  input.id = id;
  input.type = type;
  input.setAttribute('autocomplete', autocomplete);
  input.required = true;
  input.className = 'account-input';
  row.append(input);
  return { row, input };
}

function button(id: string, className: string, text: string): HTMLButtonElement {
  const node = document.createElement('button');
  node.type = 'button';
  node.id = id;
  node.className = className;
  node.textContent = text;
  return node;
}

export function createAccountScreen(parent: HTMLElement, account: Account, onBack: () => void): Screen {
  injectScreenThemeOnce();
  injectStyleOnce('account-screen-style', ACCOUNT_CSS);

  const root = document.createElement('section');
  root.className = 'screen account-screen';
  root.setAttribute('aria-label', 'Conta');
  root.hidden = true;

  const backButton = button('account-back', 'screen-back', '← Voltar (Esc)');
  backButton.addEventListener('click', () => onBack());

  const title = el('h1', 'screen-title', 'Conta');

  // ── Formulário (entrar / criar conta) ───────────────────────────────────
  const form = document.createElement('form');
  form.className = 'account-panel sb-panel';
  form.noValidate = true;
  const formHint = el('p', 'screen-hint', '');
  const nick = field('Apelido', 'account-nick', 'text', 'nickname');
  nick.input.minLength = DISPLAY_NAME_MIN;
  nick.input.maxLength = DISPLAY_NAME_MAX;
  const email = field('E-mail', 'account-email', 'email', 'email');
  const password = field('Senha', 'account-password', 'password', 'current-password');
  password.input.minLength = PASSWORD_MIN;
  const message = el('p', 'account-message', '');
  message.setAttribute('role', 'status');
  message.setAttribute('aria-live', 'polite');
  const submit = button('account-submit', 'screen-primary sb-btn', '');
  submit.type = 'submit';
  const toggle = button('account-toggle', 'account-link', '');
  form.append(formHint, nick.row, email.row, password.row, message, submit, toggle);

  // ── Escolha de progresso ────────────────────────────────────────────────
  const conflict = el('div', 'account-panel sb-panel', null);
  const keepCloud = button('account-keep-cloud', 'sb-btn account-choice', 'Usar o progresso da conta');
  const keepLocal = button('account-keep-local', 'sb-btn account-choice', 'Usar o progresso deste aparelho');
  conflict.append(
    el('p', 'account-strong', 'Qual progresso vale?'),
    el(
      'p',
      'screen-hint',
      'Esta conta já tem um progresso salvo, e este aparelho também tem um. Só um dos dois continua: o outro é apagado.',
    ),
    keepCloud,
    keepLocal,
  );

  // ── Conta logada ────────────────────────────────────────────────────────
  const signedIn = el('div', 'account-panel sb-panel', null);
  const who = el('p', 'account-strong', '');
  const whoEmail = el('p', 'screen-hint', '');
  const syncLine = el('p', 'account-message', '');
  syncLine.setAttribute('role', 'status');
  syncLine.setAttribute('aria-live', 'polite');
  const signOut = button('account-signout', 'sb-btn account-choice', 'Sair da conta');
  signedIn.append(who, whoEmail, syncLine, signOut);

  root.append(backButton, title, form, conflict, signedIn);
  parent.append(root);

  let mode: 'signin' | 'signup' = 'signin';
  let busy = false;

  function setMessage(text: string, isError: boolean): void {
    message.textContent = text;
    message.classList.toggle('account-error', isError);
  }

  function setBusy(next: boolean): void {
    busy = next;
    for (const control of [submit, toggle, keepCloud, keepLocal, signOut]) control.disabled = next;
  }

  function renderMode(): void {
    const signup = mode === 'signup';
    nick.row.hidden = !signup;
    password.input.setAttribute('autocomplete', signup ? 'new-password' : 'current-password');
    formHint.textContent = signup
      ? 'Crie sua conta para guardar o progresso e jogar em qualquer aparelho.'
      : 'Entre para guardar o progresso na sua conta. Sem conta, ele fica só neste navegador.';
    submit.textContent = signup ? 'Criar conta' : 'Entrar';
    toggle.textContent = signup ? 'Já tenho conta: entrar' : 'Não tenho conta: criar uma';
  }

  function render(): void {
    const { user, sync } = account.state;
    form.hidden = user !== null;
    conflict.hidden = user === null || sync !== 'conflict';
    signedIn.hidden = user === null || sync === 'conflict';
    if (user !== null) {
      who.textContent = `👤 ${user.displayName}`;
      whoEmail.textContent = user.email;
      syncLine.textContent = SYNC_LABEL[sync];
      syncLine.classList.toggle('account-error', sync === 'error');
    }
  }

  /** Validação local: devolve a mensagem do primeiro problema, ou null. */
  function validate(): string | null {
    if (mode === 'signup') {
      const length = nick.input.value.trim().length;
      if (length < DISPLAY_NAME_MIN || length > DISPLAY_NAME_MAX) {
        return `O apelido precisa ter de ${DISPLAY_NAME_MIN} a ${DISPLAY_NAME_MAX} caracteres.`;
      }
    }
    if (!email.input.validity.valid || email.input.value.trim() === '') return 'Informe um e-mail válido.';
    if (password.input.value.length < PASSWORD_MIN) {
      return `A senha precisa ter pelo menos ${PASSWORD_MIN} caracteres.`;
    }
    return null;
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (busy) return;
    const problem = validate();
    if (problem !== null) {
      setMessage(problem, true);
      return;
    }
    setBusy(true);
    setMessage(mode === 'signup' ? 'Criando a conta…' : 'Entrando…', false);
    void (async () => {
      try {
        if (mode === 'signup') {
          const result = await account.signUp(email.input.value, password.input.value, nick.input.value);
          if (result.error !== null) {
            setMessage(result.error, true);
          } else if (result.needsConfirmation) {
            password.input.value = '';
            mode = 'signin';
            renderMode();
            setMessage('Quase lá: abra o link que enviamos para o seu e-mail e depois entre aqui.', false);
          } else {
            setMessage('', false);
          }
        } else {
          const error = await account.signIn(email.input.value, password.input.value);
          setMessage(error ?? '', error !== null);
        }
        // Entrou: a senha não fica parada no campo escondido.
        if (account.state.user !== null) password.input.value = '';
      } catch {
        setMessage('Sem conexão com o servidor. Confira sua internet.', true);
      } finally {
        setBusy(false);
      }
    })();
  });

  toggle.addEventListener('click', () => {
    mode = mode === 'signin' ? 'signup' : 'signin';
    setMessage('', false);
    renderMode();
  });

  function choose(keep: 'cloud' | 'local'): void {
    if (busy) return;
    setBusy(true);
    void account.resolveConflict(keep).finally(() => setBusy(false));
  }
  keepCloud.addEventListener('click', () => choose('cloud'));
  keepLocal.addEventListener('click', () => choose('local'));

  signOut.addEventListener('click', () => {
    if (busy) return;
    setBusy(true);
    void account
      .signOut()
      .catch(() => undefined)
      .finally(() => {
        password.input.value = '';
        setMessage('', false);
        setBusy(false);
      });
  });

  account.subscribe(render);
  renderMode();
  render();

  return {
    show(): void {
      render();
      root.hidden = false;
      if (account.state.user === null) email.input.focus({ preventScroll: true });
      else backButton.focus({ preventScroll: true });
    },
    hide(): void {
      root.hidden = true;
      blurWithin(root);
    },
  };
}

/** Peças da tela de conta sobre o papel claro do tema (`.sb-panel`): campos retos. */
const ACCOUNT_CSS = `
.account-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: min(420px, 100%);
  padding: 18px;
  text-align: left;
}
.account-panel[hidden], .account-field[hidden] { display: none; }
.account-field { display: flex; flex-direction: column; gap: 4px; }
.account-label {
  font-size: 13px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--ui-text-dim);
}
.account-input {
  font: inherit;
  font-size: 17px;
  padding: 9px 10px;
  /* Plaquinha preta com giz amarelo: --ui-text é a mesma tinta do fundo. */
  color: var(--ui-led);
  caret-color: var(--ui-led);
  background: var(--ui-led-bg);
  border: var(--ui-line) solid var(--ui-edge);
  box-shadow: var(--ui-off) var(--ui-blue);
  border-radius: 0;
  -webkit-user-select: text;
  user-select: text;
}
.account-input:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 2px var(--ui-focus);
}
.account-strong { margin: 0; font-size: 20px; font-weight: 700; color: var(--ui-text); }
.account-message { margin: 0; min-height: 1.3em; font-size: 15px; color: var(--ui-text-dim); }
.account-message.account-error { color: var(--ui-red); }
.account-choice { padding: 10px 14px; font-size: 16px; text-align: left; }
.account-link {
  font: inherit;
  font-size: 15px;
  color: var(--ui-text-dim);
  background: none;
  border: 0;
  padding: 4px 0;
  text-decoration: underline;
  cursor: pointer;
  align-self: flex-start;
}
.account-link:hover, .account-link:focus-visible { color: var(--ui-text); outline: none; }
.account-panel button:disabled { opacity: 0.55; cursor: default; }
`;
