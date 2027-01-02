-- Conversation de la direction avec l'assistant : messages, pièces jointes, réveil de Claude (abonnement).
-- À exécuter une fois dans Supabase (SQL Editor), après 0050. N'enlève aucune donnée existante.
begin;

create table conversations (
  id uuid primary key default gen_random_uuid(),
  auteur uuid not null references profils default auth.uid(),
  titre text not null check (length(titre) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on conversations (auteur, updated_at desc);

create table conversation_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations on delete cascade,
  question text not null check (length(question) <= 8000),
  pieces jsonb not null default '[]',      -- [{chemin, nom, type}] dans le stockage « documents », sous conversation/<auteur>/
  statut text not null default 'en_attente' check (statut in ('en_attente', 'en_cours', 'repondu')),
  pris_le timestamptz,                     -- Claude a commencé ; au-delà de 10 minutes, le message peut être repris
  reponse text,
  sources jsonb not null default '[]',     -- [{titre, lien}]
  repondu_le timestamptz,
  created_at timestamptz not null default now()
);
create index on conversation_messages (conversation_id, created_at);
create index on conversation_messages (statut, created_at) where statut in ('en_attente', 'en_cours');

-- Adresse et jeton qui réveillent la tâche Claude. Aucune règle de lecture : seul le serveur les lit.
create table assistant_reveil (
  id int primary key default 1 check (id = 1),
  adresse text not null check (adresse ~ '^https://api\.anthropic\.com/v1/claude_code/routines/trig_[A-Za-z0-9]+/fire$'),
  jeton text not null check (length(jeton) between 20 and 500),
  erreur text,                             -- dernier échec, sans le jeton
  updated_at timestamptz not null default now()
);

alter table conversations enable row level security;
alter table conversation_messages enable row level security;
alter table assistant_reveil enable row level security;

-- chacun voit seulement ses conversations, même au sein de la direction
create policy "ses conversations" on conversations for all to authenticated
  using (mon_role() = 'direction' and auteur = auth.uid()) with check (mon_role() = 'direction' and auteur = auth.uid());
create policy "lire ses messages" on conversation_messages for select to authenticated
  using (mon_role() = 'direction' and exists (select 1 from conversations c where c.id = conversation_id and c.auteur = auth.uid()));
create policy "ecrire un message" on conversation_messages for insert to authenticated
  with check (mon_role() = 'direction' and statut = 'en_attente' and reponse is null and sources = '[]' and pris_le is null and repondu_le is null
    and exists (select 1 from conversations c where c.id = conversation_id and c.auteur = auth.uid()));

-- les pièces d'une conversation ne sont lisibles que par la personne qui les a déposées
create policy "conversation reservee" on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'documents' or name not like 'conversation/%' or (mon_role() = 'direction' and split_part(name, '/', 2) = auth.uid()::text))
  with check (bucket_id <> 'documents' or name not like 'conversation/%' or (mon_role() = 'direction' and split_part(name, '/', 2) = auth.uid()::text));

-- Messages à traiter : chacun n'est confié qu'à un seul passage de Claude.
create function prendre_messages(attente_min interval default '0') returns setof conversation_messages
language sql volatile set search_path = public as $$
  update conversation_messages set statut = 'en_cours', pris_le = now()
  where id in (
    select id from conversation_messages
    where (statut = 'en_attente' and created_at <= now() - attente_min) or (statut = 'en_cours' and pris_le < now() - interval '10 minutes')
    order by created_at limit 5 for update skip locked)
  returning *
$$;
revoke all on function prendre_messages(interval) from public, anon, authenticated;
grant execute on function prendre_messages(interval) to service_role;

-- La direction enregistre ou retire le jeton sans jamais pouvoir le relire.
create function relier_reveil(nouvelle_adresse text, nouveau_jeton text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if mon_role() is distinct from 'direction' then raise exception 'Réservé à la direction'; end if;
  if nouveau_jeton is null then delete from assistant_reveil where id = 1; return; end if;
  insert into assistant_reveil (id, adresse, jeton) values (1, nouvelle_adresse, nouveau_jeton)
  on conflict (id) do update set adresse = excluded.adresse, jeton = excluded.jeton, erreur = null, updated_at = now();
end $$;
create function etat_reveil() returns table (relie boolean, erreur text)
language sql stable security definer set search_path = public as $$
  select exists (select 1 from assistant_reveil), (select r.erreur from assistant_reveil r) where mon_role() = 'direction'
$$;
revoke all on function relier_reveil(text, text), etat_reveil() from public, anon;
grant execute on function relier_reveil(text, text), etat_reveil() to authenticated;

commit;
