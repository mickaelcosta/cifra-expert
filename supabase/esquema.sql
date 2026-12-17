-- Cifra Expert: banco e regras de acesso da conta na nuvem (js/nuvem.js).
-- Rode uma vez no Supabase: SQL Editor → New query → cole tudo → Run. Pode rodar de novo sem estragar nada.
-- Regra de ouro: cada pessoa só lê e escreve as próprias linhas e os próprios arquivos (Row Level Security).

-- Uma linha por coisa guardada: chave do localStorage (memória por cifra, preferências) ou `up:<nome>` para
-- uma cifra enviada pelo app. valor null = apagado (assim o apagar chega aos outros aparelhos).
create table if not exists public.dados (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  chave text not null,
  valor text,
  atualizado timestamptz not null default now(),
  primary key (user_id, chave)
);
create index if not exists dados_atualizado on public.dados (user_id, atualizado);
alter table public.dados enable row level security;
-- O app fala com o banco pela Data API: a tabela precisa estar liberada para quem entrou (as regras abaixo limitam a cada um)
grant select, insert, update, delete on public.dados to authenticated;

drop policy if exists "cada um com o seu" on public.dados;
create policy "cada um com o seu" on public.dados for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- A hora vem sempre do servidor: é ela que diz aos outros aparelhos o que mudou desde a última vez.
create or replace function public.dados_hora() returns trigger language plpgsql set search_path = '' as $$
begin new.atualizado := now(); return new; end $$;
drop trigger if exists dados_hora on public.dados;
create trigger dados_hora before insert or update on public.dados for each row execute function public.dados_hora();

-- Arquivos (PDFs e tabs enviados pelo app): bucket privado, cada pessoa na pasta com o próprio id.
insert into storage.buckets (id, name, public, file_size_limit) values ('cifras', 'cifras', false, 52428800)
  on conflict (id) do nothing;

drop policy if exists "cifras: ler as suas" on storage.objects;
drop policy if exists "cifras: enviar as suas" on storage.objects;
drop policy if exists "cifras: trocar as suas" on storage.objects;
drop policy if exists "cifras: apagar as suas" on storage.objects;
create policy "cifras: ler as suas" on storage.objects for select to authenticated
  using (bucket_id = 'cifras' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "cifras: enviar as suas" on storage.objects for insert to authenticated
  with check (bucket_id = 'cifras' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "cifras: trocar as suas" on storage.objects for update to authenticated
  using (bucket_id = 'cifras' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "cifras: apagar as suas" on storage.objects for delete to authenticated
  using (bucket_id = 'cifras' and (storage.foldername(name))[1] = (select auth.uid())::text);
