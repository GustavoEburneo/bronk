// Confere se a URL e a chave do .env.local alcançam o projeto Supabase.
// Uso: npm run verify:supabase
const url = process.env.VITE_SUPABASE_URL
const key = process.env.VITE_SUPABASE_KEY

if (!url || !key) {
  console.error('Faltam VITE_SUPABASE_URL e/ou VITE_SUPABASE_KEY no .env.local')
  process.exit(1)
}
if (key.startsWith('sb_secret_')) {
  console.error('A chave do .env.local é secreta. Use a chave pública (publishable/anon).')
  process.exit(1)
}

try {
  const res = await fetch(`${url.replace(/\/$/, '')}/auth/v1/settings`, {
    headers: { apikey: key },
  })
  if (!res.ok) {
    console.error(`Supabase respondeu ${res.status}: ${(await res.text()).slice(0, 200)}`)
    process.exit(1)
  }
  const settings = await res.json()
  const providers = Object.entries(settings.external ?? {})
    .filter(([, on]) => on)
    .map(([name]) => name)
  console.log('Conexão OK.')
  console.log(`Métodos de login ativos: ${providers.join(', ') || 'nenhum'}`)
} catch (err) {
  console.error(`Não foi possível alcançar ${url}: ${err.message}`)
  process.exit(1)
}
