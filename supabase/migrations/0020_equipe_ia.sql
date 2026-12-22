-- Équipe IA : les agents préparent, une personne valide.
-- À exécuter une fois dans Supabase (SQL Editor). N'enlève et ne modifie aucune donnée existante.

-- Marche / arrêt de chaque agent (la description des agents est dans src/data/agents.ts)
create table agents_ia (
  code text primary key,
  actif boolean not null default true,
  modifie_par uuid references profils,
  modifie_le timestamptz not null default now()
);

create table propositions_ia (
  id uuid primary key default gen_random_uuid(),
  agent text not null,
  type text not null check (type in ('mail', 'tache')),
  cle text not null unique,              -- évite de proposer deux fois la même chose
  titre text not null,
  pourquoi text not null,                -- le constat qui a déclenché la proposition
  contenu jsonb not null,                -- mail : destinataire, sujet, corps ; tâche : titre, echeance, responsable
  priorite int not null default 2 check (priorite between 1 and 3),
  redige_par text not null default 'regles' check (redige_par in ('regles', 'claude')),
  statut text not null default 'a_valider' check (statut in ('a_valider', 'validee', 'refusee', 'perimee')),
  modifiee boolean,                      -- la personne a corrigé le texte avant de valider
  dossier_id uuid references dossiers on delete cascade,
  entreprise_id uuid references entreprises on delete cascade,
  created_by uuid references profils,
  traite_par uuid references profils,
  traite_le timestamptz,
  created_at timestamptz not null default now()
);
create index on propositions_ia (statut, priorite, created_at);

-- Journal des passages et de la dépense
create table executions_ia (
  id bigserial primary key,
  quand timestamptz not null default now(),
  agent text not null,
  propositions int not null default 0,
  jetons_entree int not null default 0,
  jetons_sortie int not null default 0,
  cout_usd numeric(10,5) not null default 0,
  erreur text
);
create index on executions_ia (quand);

alter table agents_ia enable row level security;
create policy "lecture equipe" on agents_ia for select to authenticated using (mon_role() is not null);
create policy "direction regle les agents" on agents_ia for all to authenticated
  using (mon_role() = 'direction') with check (mon_role() = 'direction');

-- Le commercial voit les propositions commerciales et ses propres demandes ; le formateur n'en voit aucune.
alter table propositions_ia enable row level security;
create policy "direction gestion" on propositions_ia for all to authenticated
  using (mon_role() in ('direction', 'gestion')) with check (mon_role() in ('direction', 'gestion'));
create policy "commercial" on propositions_ia for all to authenticated
  using (mon_role() = 'commercial' and (agent = 'commercial' or created_by = auth.uid()))
  with check (mon_role() = 'commercial' and (agent = 'commercial' or created_by = auth.uid()));

-- Écrit seulement par le serveur (clé de service)
alter table executions_ia enable row level security;
create policy "lecture direction gestion" on executions_ia for select to authenticated using (mon_role() in ('direction', 'gestion'));

-- Accès de Proprev aux espaces des OPCO (aucun mot de passe ici)
create table acces_opco (
  opco text primary key,
  statut text not null default 'a_ouvrir' check (statut in ('a_ouvrir', 'en_cours', 'ouvert')),
  note text,
  modifie_par uuid references profils,
  modifie_le timestamptz not null default now()
);
alter table acces_opco enable row level security;
create policy "lecture equipe" on acces_opco for select to authenticated using (mon_role() is not null);
create policy "ecriture direction gestion" on acces_opco for all to authenticated
  using (mon_role() in ('direction', 'gestion')) with check (mon_role() in ('direction', 'gestion'));

-- Convention collective : demandée pour ouvrir un compte OPCO
alter table entreprises add column idcc text;
