-- Assistant du personnel : documents lus, passages, questions posées.
-- À exécuter une fois dans Supabase (SQL Editor), avant la mise en ligne de l'écran Assistant.
-- Les comptes « formateur » n'y ont pas accès : les documents internes sont réservés à l'équipe.

create table assistant_documents (
  id uuid primary key default gen_random_uuid(),
  cle text not null unique,              -- drive:<id>, outil:<code>, veille:<n>, direction:<id de la question>
  source text not null check (source in ('drive', 'outil', 'direction')),
  titre text not null,
  lien text,
  version text not null,                 -- change quand le document change
  modifie_le timestamptz,
  a_confirmer boolean not null default false,
  probleme text,                         -- pourquoi le document n'est pas lu, ou pas en entier
  lu_le timestamptz not null default now()
);

create table assistant_passages (
  id bigserial primary key,
  document_id uuid not null references assistant_documents on delete cascade,
  rang int not null,
  texte text not null,
  -- titre et texte sans accents, pour trouver « reglement » comme « règlement »
  titre_norm text not null,
  texte_norm text not null,
  recherche tsvector generated always as (
    setweight(to_tsvector('french'::regconfig, titre_norm), 'A') || setweight(to_tsvector('french'::regconfig, texte_norm), 'B')
  ) stored
);
create index on assistant_passages using gin (recherche);
create index on assistant_passages (document_id);

create table assistant_questions (
  id uuid primary key default gen_random_uuid(),
  auteur uuid not null references profils default auth.uid(),
  question text not null check (length(question) between 1 and 2000),
  statut text not null check (statut in ('en_attente', 'trouve', 'repondu', 'precision', 'a_confirmer', 'direction', 'traite')),
  extraits jsonb not null default '[]',  -- passages montrés aussitôt, sans IA : [{titre, lien, texte, modifie_le}]
  reponse text,
  sources jsonb not null default '[]',   -- [{titre, lien, extrait, modifie_le}]
  motif text,                            -- pourquoi la direction est sollicitée
  repondu_le timestamptz,                -- dépôt de la réponse rédigée par Claude
  reponse_direction text,
  traite_par uuid references profils,
  traite_le timestamptz,
  created_at timestamptz not null default now()
);
create index on assistant_questions (auteur, created_at desc);
create index on assistant_questions (statut);

-- une seule ligne : état de la dernière lecture du Drive, et verrou
create table assistant_etat (
  id int primary key default 1 check (id = 1),
  debut timestamptz,
  fin timestamptz,
  complet boolean not null default false,
  erreur text
);
insert into assistant_etat (id) values (1);

-- Verrou : vrai si l'appelant peut lancer la lecture des documents ; un verrou de plus de 90 s est considéré comme abandonné.
create or replace function reserver_lecture() returns boolean
language plpgsql set search_path = public as $$
begin
  update assistant_etat set debut = now() where id = 1 and (debut is null or debut < now() - interval '90 seconds');
  return found;
end $$;
revoke all on function reserver_lecture() from public, anon, authenticated;
grant execute on function reserver_lecture() to service_role;

-- Passages les plus proches de la question ; un seul mot en commun suffit.
-- Un mot rare (« absence ») compte plus qu'un mot présent partout (« formation »).
create or replace function chercher_passages(q text, n int default 8)
returns table (id bigint, document_id uuid, texte text, titre text, lien text, modifie_le timestamptz, a_confirmer boolean, source text)
language sql stable set search_path = public as $$
  with mots as (
    select quote_literal(l.lexeme)::tsquery as mot from unnest(to_tsvector('french', left(q, 2000))) l limit 60
  ), trouves as (
    select p.id, m.mot, ts_rank(p.recherche, m.mot, 1) as rang, count(*) over (partition by m.mot) as frequence
    from mots m join assistant_passages p on p.recherche @@ m.mot
  ), notes as (
    select t.id, sum(ln(1 + (select count(*) from assistant_passages)::float / t.frequence) * (1 + t.rang)) as note
    from trouves t group by t.id order by note desc, t.id limit least(greatest(n, 1), 20)
  )
  select p.id, p.document_id, p.texte, d.titre, d.lien, d.modifie_le, d.a_confirmer, d.source
  from notes join assistant_passages p on p.id = notes.id join assistant_documents d on d.id = p.document_id
  order by notes.note desc, p.id
$$;

-- ---------- Sécurité (RLS) ----------
alter table assistant_documents enable row level security;
alter table assistant_passages enable row level security;
alter table assistant_questions enable row level security;
alter table assistant_etat enable row level security;

create policy "equipe lit documents assistant" on assistant_documents for select to authenticated using (mon_role() in ('direction', 'gestion', 'commercial'));
create policy "equipe lit passages assistant" on assistant_passages for select to authenticated using (mon_role() in ('direction', 'gestion', 'commercial'));
create policy "equipe lit etat assistant" on assistant_etat for select to authenticated using (mon_role() in ('direction', 'gestion', 'commercial'));
-- la direction peut ajouter ses réponses aux documents de référence ; le reste est écrit par la lecture automatique
create policy "direction ecrit ses reponses" on assistant_documents for all to authenticated
  using (mon_role() = 'direction' and source = 'direction') with check (mon_role() = 'direction' and source = 'direction');
create policy "direction ecrit ses passages" on assistant_passages for all to authenticated
  using (mon_role() = 'direction' and exists (select 1 from assistant_documents d where d.id = document_id and d.source = 'direction'))
  with check (mon_role() = 'direction' and exists (select 1 from assistant_documents d where d.id = document_id and d.source = 'direction'));

-- chacun voit ses questions, la direction les voit toutes
create policy "lire ses questions" on assistant_questions for select to authenticated
  using (mon_role() = 'direction' or (auteur = auth.uid() and mon_role() in ('gestion', 'commercial')));
create policy "poser une question" on assistant_questions for insert to authenticated
  with check (auteur = auth.uid() and mon_role() in ('direction', 'gestion', 'commercial') and statut = 'en_attente' and reponse is null and motif is null and sources = '[]' and reponse_direction is null and traite_par is null);
create policy "direction traite" on assistant_questions for update to authenticated
  using (mon_role() = 'direction') with check (mon_role() = 'direction');

-- Seuls changements permis à l'auteur : « J'ai ma réponse » ou « Demander à la direction »
create or replace function choisir_suite(question_id uuid, suite text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if suite not in ('trouve', 'direction') then return false; end if;
  update assistant_questions set statut = suite, motif = case when suite = 'direction' then 'La personne souhaite l''avis de la direction.' end
  where id = question_id and auteur = auth.uid() and mon_role() in ('direction', 'gestion', 'commercial')
    and (statut = 'en_attente' or (suite = 'direction' and statut in ('trouve', 'repondu', 'precision')));
  return found;
end $$;
revoke all on function choisir_suite(uuid, text) from public, anon;
grant execute on function choisir_suite(uuid, text) to authenticated;
