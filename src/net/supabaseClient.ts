import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * Cliente único do Supabase. Fica `null` quando as variáveis de ambiente não
 * estão definidas (testes, harness headless, build sem backend): o jogo segue
 * funcionando só com o save local.
 */
function create(): SupabaseClient | null {
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_KEY
  if (!url || !key) return null
  return createClient(url, key)
}

export const supabase: SupabaseClient | null = create()
