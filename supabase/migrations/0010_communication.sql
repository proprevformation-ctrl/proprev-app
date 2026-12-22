-- Communication (LinkedIn, Facebook) et vivier (candidats, entreprises, formateurs)

create table reglages (
  cle text primary key,
  valeur jsonb not null,
  updated_at timestamptz not null default now()
);

create table publications (
  id uuid primary key default gen_random_uuid(),
  semaine date,                          -- lundi de la semaine préparée par les agents (null = post à l'unité)
  cible text not null check (cible in ('candidats', 'entreprises_alternance', 'entreprises_obligatoire', 'formateurs')),
  sujet text not null,                   -- code du catalogue (src/data/communication.ts)
  angle text,
  reseau text not null check (reseau in ('linkedin', 'facebook')),
  texte text not null,
  prevue_le timestamptz not null,
  statut text not null default 'brouillon' check (statut in ('brouillon', 'valide', 'envoi', 'transmis', 'publie', 'erreur', 'refuse')),
  redige_par text not null default 'modele' check (redige_par in ('ia', 'modele')),
  valide_par uuid references profils,
  valide_le timestamptz,
  publie_le timestamptz,
  id_externe text,
  lien text,
  erreur text,
  created_by uuid references profils,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- rien ne part sans qu'une personne ait validé
  constraint validation_humaine check (statut not in ('valide', 'envoi', 'transmis', 'publie') or valide_par is not null)
);
create index on publications (statut, prevue_le);
create unique index publications_semaine on publications (semaine, cible, reseau);

create table candidatures (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('candidat', 'entreprise', 'formateur')),
  nom text not null,
  email text not null,
  telephone text,
  ville text,
  societe text,
  siret text,
  sujets text[] not null default '{}',   -- codes du catalogue
  experience text,
  message text,
  source text,                           -- linkedin, facebook…
  statut text not null default 'nouveau' check (statut in ('nouveau', 'contacte', 'retenu', 'ecarte')),
  notes text,
  fiche_creee boolean not null default false,
  consentement_le timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on candidatures (type, statut, created_at);

alter table reglages enable row level security;
alter table publications enable row level security;
alter table candidatures enable row level security;

create policy "lecture reglages" on reglages for select to authenticated using (mon_role() is not null);
create policy "ecriture reglages" on reglages for all to authenticated
  using (mon_role() in ('direction', 'gestion')) with check (mon_role() in ('direction', 'gestion'));

create policy "lecture publications" on publications for select to authenticated using (mon_role() is not null);
create policy "ecriture publications" on publications for all to authenticated
  using (mon_role() in ('direction', 'gestion')) with check (mon_role() in ('direction', 'gestion'));
-- le commercial prépare et corrige des brouillons, il ne valide pas
create policy "brouillons commercial ajout" on publications for insert to authenticated
  with check (mon_role() = 'commercial' and statut = 'brouillon');
create policy "brouillons commercial modification" on publications for update to authenticated
  using (mon_role() = 'commercial' and statut in ('brouillon', 'refuse')) with check (mon_role() = 'commercial' and statut in ('brouillon', 'refuse'));

-- données personnelles : pas d'accès pour le rôle formateur
create policy "vivier" on candidatures for all to authenticated
  using (mon_role() in ('direction', 'gestion', 'commercial')) with check (mon_role() in ('direction', 'gestion', 'commercial'));

create or replace function horodater() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger publications_maj before update on publications for each row execute function horodater();
create trigger candidatures_maj before update on candidatures for each row execute function horodater();
