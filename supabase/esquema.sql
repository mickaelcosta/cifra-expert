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

-- Conta apagada em um aparelho: o acesso dos outros ainda vale até 1 h. Sem esta conferência, um deles poderia enviar um
-- arquivo que ficaria no servidor sem dono.
create or replace function public.conta_existe() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users where id = (select auth.uid()))
$$;
revoke execute on function public.conta_existe() from public, anon;
grant execute on function public.conta_existe() to authenticated;

drop policy if exists "cifras: ler as suas" on storage.objects;
drop policy if exists "cifras: enviar as suas" on storage.objects;
drop policy if exists "cifras: trocar as suas" on storage.objects;
drop policy if exists "cifras: apagar as suas" on storage.objects;
create policy "cifras: ler as suas" on storage.objects for select to authenticated
  using (bucket_id = 'cifras' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "cifras: enviar as suas" on storage.objects for insert to authenticated
  with check (bucket_id = 'cifras' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.conta_existe()));
create policy "cifras: trocar as suas" on storage.objects for update to authenticated
  using (bucket_id = 'cifras' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "cifras: apagar as suas" on storage.objects for delete to authenticated
  using (bucket_id = 'cifras' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Apagar a conta (botão "Apagar conta" do app). O app não pode mexer em auth.users, por isso uma função com permissão
-- própria, que só apaga quem a chamou. As linhas de `dados` vão junto (on delete cascade).
-- Os arquivos precisam sair antes, pela API do Storage: apagar a linha pelo SQL deixaria o arquivo perdido no servidor.
-- Por isso ela recusa enquanto houver arquivo, com o código que o app espera.
create or replace function public.apagar_conta() returns void language plpgsql security definer set search_path = '' as $$
declare eu uuid := (select auth.uid());
begin
  if eu is null then raise exception 'sem sessão' using errcode = '42501'; end if;
  if exists (select 1 from storage.objects where bucket_id = 'cifras' and (storage.foldername(name))[1] = eu::text) then
    raise exception 'ainda há arquivos' using errcode = 'P0001';
  end if;
  delete from auth.users where id = eu;
end $$;
revoke execute on function public.apagar_conta() from public, anon;
grant execute on function public.apagar_conta() to authenticated;

-- Métricas de uso (js/metricas.js): só um total por dia e evento. Nada de quem, quando ou de onde.
-- Para ver: Table Editor → metricas (a chave pública do app não lê a tabela, só soma pela função).
create table if not exists public.metricas (
  dia date not null,
  evento text not null,
  detalhe text not null,
  total bigint not null default 0,
  primary key (dia, evento, detalhe)
);
alter table public.metricas enable row level security;
revoke all on public.metricas from anon, authenticated;

-- A lista fechada impede que alguém com a chave pública encha a tabela de textos. O dia é o de São Paulo.
create or replace function public.contar(p_evento text, p_detalhe text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if (p_evento || ':' || p_detalhe = any (array[
    'app:computador', 'app:tablet', 'app:celular',
    'cifra:pdf', 'cifra:tab', 'cifra:exemplo',
    'musica:yt', 'musica:prem', 'musica:link', 'musica:file',
    'roteiro:partitura', 'roteiro:letra'])) is not true then return; end if;
  insert into public.metricas as m (dia, evento, detalhe, total)
    values ((now() at time zone 'America/Sao_Paulo')::date, p_evento, p_detalhe, 1)
    on conflict (dia, evento, detalhe) do update set total = m.total + 1;
end $$;
revoke execute on function public.contar(text, text) from public, authenticated;
grant execute on function public.contar(text, text) to anon;
