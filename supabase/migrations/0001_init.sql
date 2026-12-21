-- Cockpit Proprev : schéma initial
-- À exécuter une fois dans Supabase (SQL Editor) ou via `supabase db push`.

create extension if not exists pgcrypto;

-- ---------- Rôles ----------
create type role_equipe as enum ('direction', 'gestion', 'commercial', 'formateur');

create table organismes (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  siret text,
  nda text,
  qualiopi text,
  uai text,
  created_at timestamptz not null default now()
);

create table profils (
  id uuid primary key references auth.users on delete cascade,
  nom text not null,
  email text not null,
  role role_equipe not null default 'gestion',
  actif boolean not null default true,
  created_at timestamptz not null default now()
);

-- rôle de l'utilisateur connecté (null si pas de profil actif)
create or replace function mon_role() returns role_equipe
language sql stable security definer set search_path = public as $$
  select role from profils where id = auth.uid() and actif
$$;

-- ---------- CRM ----------
create table entreprises (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  siret text,
  opco text,
  effectif int,
  dirigeant text,
  activite text,
  apporteur text,
  compte_opco text,            -- ouvert, à vérifier, à ouvrir
  adresse text,
  notes text,
  created_by uuid references profils,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on entreprises (lower(nom));

create table contacts (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid references entreprises on delete cascade,
  nom text not null,
  fonction text,
  email text,
  telephone text,
  consentement_prospection boolean not null default false,
  desinscrit boolean not null default false,
  created_at timestamptz not null default now()
);

create type etape_affaire as enum ('prospect', 'contact', 'devis', 'financement', 'gagnee', 'perdue');
create table affaires (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid references entreprises on delete cascade,
  titre text not null,
  etape etape_affaire not null default 'prospect',
  montant numeric(12,2),
  probabilite int check (probabilite between 0 and 100),
  prochaine_action text,
  prochaine_date date,
  responsable uuid references profils,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Formations et sessions ----------
create table formations (
  id uuid primary key default gen_random_uuid(),
  intitule text not null,
  duree_heures numeric(6,1),
  prix_ht numeric(12,2),
  certification text,          -- RS / RNCP / aucune
  code_certification text,
  objectifs text,
  prerequis text,
  modalites text,
  created_at timestamptz not null default now()
);

create table formateurs (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  email text,
  telephone text,
  statut text not null default 'prestataire' check (statut in ('salarie', 'prestataire')),
  siret text,
  nda text,
  tarif_jour numeric(10,2),
  specialites text,
  profil_id uuid references profils,
  created_at timestamptz not null default now()
);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  formation_id uuid references formations,
  organisme_id uuid references organismes,
  intitule text not null,
  date_debut date,
  date_fin date,
  lieu text,
  distanciel boolean not null default false,
  formateur_id uuid references formateurs,
  created_at timestamptz not null default now()
);

-- ---------- Dossiers et financements ----------
create type type_dossier as enum ('pdc', 'alternance', 'contrat_pro', 'cpf', 'poei', 'afpr', 'agefice', 'faf', 'autofinancement', 'autre');
create type statut_dossier as enum ('a_preparer', 'depose', 'en_analyse', 'accorde', 'refuse', 'realise', 'facture', 'paye', 'annule');

create table dossiers (
  id uuid primary key default gen_random_uuid(),
  reference text unique,                 -- n° interne
  organisme_id uuid references organismes,
  entreprise_id uuid references entreprises,
  affaire_id uuid references affaires,
  session_id uuid references sessions,
  formation_id uuid references formations,
  type type_dossier not null default 'pdc',
  financeur text,                        -- AKTO, OPCO EP, France Travail, CDC…
  numero_financeur text,                 -- n° de dossier chez le financeur
  statut statut_dossier not null default 'a_preparer',
  date_depot date,
  date_debut date,
  date_fin date,
  montant_demande numeric(12,2),
  montant_accorde numeric(12,2),
  responsable uuid references profils,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on dossiers (statut);

create table apprenants (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  prenom text,
  email text,
  telephone text,
  entreprise_id uuid references entreprises,
  etat_dossier text not null default 'Rien reçu',   -- Complet, À compléter, Rien reçu, Abandon
  pieces_manquantes text,
  created_at timestamptz not null default now()
);

create table dossier_apprenants (
  dossier_id uuid references dossiers on delete cascade,
  apprenant_id uuid references apprenants on delete cascade,
  primary key (dossier_id, apprenant_id)
);

-- ---------- Factures ----------
create table factures (
  id uuid primary key default gen_random_uuid(),
  numero text unique not null,           -- FA-AAAA-NNN
  dossier_id uuid references dossiers,
  date_facture date not null default current_date,
  payeur text,
  montant_ht numeric(12,2) not null,
  canal text not null default 'opco' check (canal in ('opco', 'chorus_pro', 'entreprise', 'france_travail', 'cdc')),
  statut text not null default 'emise' check (statut in ('brouillon', 'emise', 'payee', 'annulee')),
  created_at timestamptz not null default now()
);

-- prochain numéro libre : FA-AAAA-NNN, une seule séquence pour toute l'entreprise
create or replace function prochain_numero_facture() returns text
language sql stable as $$
  select 'FA-' || to_char(current_date, 'YYYY') || '-' ||
    lpad((coalesce(max(substring(numero from 9)::int), 0) + 1)::text, 3, '0')
  from factures where numero like 'FA-' || to_char(current_date, 'YYYY') || '-___'
$$;

-- ---------- Tâches ----------
create table taches (
  id uuid primary key default gen_random_uuid(),
  titre text not null,
  responsable uuid references profils,
  echeance date,
  priorite int not null default 2 check (priorite between 1 and 3),
  statut text not null default 'a_faire' check (statut in ('a_faire', 'en_cours', 'bloque', 'fait')),
  dossier_id uuid references dossiers on delete set null,
  entreprise_id uuid references entreprises on delete set null,
  created_by uuid references profils,
  created_at timestamptz not null default now()
);

-- ---------- Mails programmés ----------
create table mails_programmes (
  id uuid primary key default gen_random_uuid(),
  destinataire text not null,
  copie text,
  sujet text not null,
  corps text not null,                   -- texte simple, les sauts de ligne sont gardés
  envoyer_le timestamptz not null,
  statut text not null default 'programme' check (statut in ('programme', 'envoi', 'envoye', 'erreur', 'annule')),
  erreur text,
  envoye_le timestamptz,
  dossier_id uuid references dossiers on delete set null,
  entreprise_id uuid references entreprises on delete set null,
  created_by uuid references profils,
  created_at timestamptz not null default now()
);
create index on mails_programmes (statut, envoyer_le);

-- ---------- Signature électronique ----------
create table signatures (
  id uuid primary key default gen_random_uuid(),
  titre text not null,
  fichier_original text not null,        -- chemin dans le stockage « documents »
  empreinte_originale text not null,     -- SHA-256 du PDF envoyé
  fichier_signe text,
  empreinte_signee text,
  signataire_nom text not null,
  signataire_email text not null,
  jeton text not null unique default encode(gen_random_bytes(24), 'hex'),
  statut text not null default 'en_attente' check (statut in ('en_attente', 'signe', 'refuse', 'expire', 'annule')),
  expire_le timestamptz not null default now() + interval '30 days',
  signe_le timestamptz,
  ip_signature text,
  agent_signature text,
  dossier_id uuid references dossiers on delete set null,
  created_by uuid references profils,
  created_at timestamptz not null default now()
);

create table journal (
  id bigserial primary key,
  quand timestamptz not null default now(),
  qui uuid,
  objet text not null,
  objet_id text,
  action text not null,
  details jsonb
);

-- ---------- Sécurité (RLS) ----------
-- Toute l'équipe active lit tout ; direction et gestion modifient tout ;
-- le commercial modifie le CRM et les tâches ; le formateur lit.
do $$
declare t text;
begin
  foreach t in array array['organismes','entreprises','contacts','affaires','formations','formateurs','sessions',
                           'dossiers','apprenants','dossier_apprenants','factures','taches','mails_programmes','signatures','journal']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "lecture equipe" on %I for select to authenticated using (mon_role() is not null)', t);
    execute format('create policy "ecriture direction gestion" on %I for all to authenticated using (mon_role() in (''direction'',''gestion'')) with check (mon_role() in (''direction'',''gestion''))', t);
  end loop;
  foreach t in array array['entreprises','contacts','affaires','taches','mails_programmes','signatures']
  loop
    execute format('create policy "ecriture commercial" on %I for all to authenticated using (mon_role() = ''commercial'') with check (mon_role() = ''commercial'')', t);
  end loop;
end $$;

alter table profils enable row level security;
create policy "lecture profils" on profils for select to authenticated using (mon_role() is not null or id = auth.uid());
create policy "direction gere profils" on profils for all to authenticated using (mon_role() = 'direction') with check (mon_role() = 'direction');

-- seuls direction et gestion voient l'argent
drop policy "lecture equipe" on factures;
create policy "lecture factures" on factures for select to authenticated using (mon_role() in ('direction','gestion'));

-- ---------- Stockage des documents (privé) ----------
insert into storage.buckets (id, name, public) values ('documents', 'documents', false) on conflict do nothing;
create policy "equipe lit documents" on storage.objects for select to authenticated using (bucket_id = 'documents' and mon_role() is not null);
create policy "equipe depose documents" on storage.objects for insert to authenticated with check (bucket_id = 'documents' and mon_role() in ('direction','gestion','commercial'));

-- ---------- Données de départ ----------
insert into organismes (nom) values ('PROPREV FORMATION'), ('OAS');
