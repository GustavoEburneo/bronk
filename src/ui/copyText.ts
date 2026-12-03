/**
 * Copia `text` para a área de transferência. Clipboard API primeiro; sem ela
 * (contexto inseguro, permissão negada), devolve `false` e o chamador mostra
 * o texto num campo para cópia manual — nunca falha em silêncio.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Plano B da cópia: garante um campo somente-leitura com o texto dentro de
 * `host`, focado e selecionado (Ctrl+C / "copiar" do celular resolvem).
 */
export function showManualCopyField(
  host: HTMLElement,
  className: string,
  text: string,
  ariaLabel: string,
): void {
  let field = host.querySelector<HTMLTextAreaElement | HTMLInputElement>(`.${className}`);
  if (field === null) {
    field = document.createElement(text.includes('\n') ? 'textarea' : 'input');
    field.className = className;
    field.readOnly = true;
    field.setAttribute('aria-label', ariaLabel);
    host.append(field);
  }
  field.value = text;
  field.focus({ preventScroll: true });
  field.select();
}
