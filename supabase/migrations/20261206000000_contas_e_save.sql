-- Contas e save na nuvem (etapa 1).
-- O login em si (e-mail, senha com hash) fica em auth.users, gerenciado pelo
-- Supabase. Aqui ficam o perfil público e o save de cada jogador.
-- Toda tabela nasce com RLS: cada jogador só enxerga e altera a própria linha.

-- ── Perfil ────────────────────────────────────────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 3 and 20),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "perfil: dono lê" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);

create policy "perfil: dono altera" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- O perfil nasce junto com a conta, a partir do apelido enviado no cadastro.
-- Apelido ausente ou fora do tamanho vira "Jogador".
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  nick text := btrim(coalesce(new.raw_user_meta_data ->> 'display_name', ''));
begin
  if char_length(nick) not between 3 and 20 then
    nick := 'Jogador';
  end if;
  insert into public.profiles (id, display_name) values (new.id, nick);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── Save ──────────────────────────────────────────────────────────────────
-- `data` é o mesmo objeto que o jogo grava no localStorage (chave indicada em
-- `format`). O conteúdo é ditado pelo cliente: serve para progressão do jogo,
-- NUNCA para saldo de cash (isso terá tabela própria, escrita só pelo servidor).
create table public.player_save (
  user_id uuid primary key references auth.users (id) on delete cascade,
  format text not null default 'bronk.meta.v1',
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 262144),
  updated_at timestamptz not null default now()
);

alter table public.player_save enable row level security;

create policy "save: dono lê" on public.player_save
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "save: dono cria" on public.player_save
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy "save: dono altera" on public.player_save
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- `updated_at` é sempre do servidor (o cliente o usa para saber se o save da
-- nuvem mudou desde a última sincronização).
create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger player_save_touch
  before insert or update on public.player_save
  for each row execute function public.touch_updated_at();
