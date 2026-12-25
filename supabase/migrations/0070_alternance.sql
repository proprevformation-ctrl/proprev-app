-- Contrats d'apprentissage de bout en bout : questionnaires, Cerfa, convention, signatures à plusieurs, échéancier.
-- À exécuter une fois dans Supabase (SQL Editor), avant de déployer le code. N'efface aucune donnée existante.
begin;

-- Identité du CFA reprise dans le Cerfa, la convention et les factures
alter table organismes add column cfa jsonb not null default '{}';

-- Un contrat par dossier. Chaque partie écrit dans sa colonne : l'employeur et l'apprenti peuvent répondre en même temps.
create table contrats_alternance (
  id uuid primary key default gen_random_uuid(),
  dossier_id uuid not null unique references dossiers on delete cascade,
  apprenant_id uuid references apprenants on delete set null,
  employeur jsonb not null default '{}',
  apprenti jsonb not null default '{}',
  contrat jsonb not null default '{}',
  formation jsonb not null default '{}',
  rupture_le date,
  created_by uuid references profils,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Lien personnel envoyé à l'employeur et à l'apprenti pour remplir leur partie
create table questionnaires_alternance (
  id uuid primary key default gen_random_uuid(),
  contrat_id uuid not null references contrats_alternance on delete cascade,
  partie text not null check (partie in ('employeur', 'apprenti')),
  jeton text not null unique default encode(gen_random_bytes(24), 'hex'),
  email text not null,
  envoye_le timestamptz not null default now(),
  relances int not null default 0,
  derniere_relance timestamptz,
  erreur text,
  recu_le timestamptz,
  expire_le timestamptz not null default now() + interval '60 days',
  unique (contrat_id, partie)
);
create index on questionnaires_alternance (envoye_le) where recu_le is null;

create table echeances_alternance (
  id uuid primary key default gen_random_uuid(),
  contrat_id uuid not null references contrats_alternance on delete cascade,
  type text not null check (type in ('opco', 'employeur', 'frais')),
  libelle text not null,
  montant numeric(12,2) not null,
  exigible_le date not null,
  periode_debut date,                      -- période couverte par le certificat de réalisation
  periode_fin date,
  facture_id uuid unique references factures on delete set null,
  created_at timestamptz not null default now()
);
create index on echeances_alternance (contrat_id, exigible_le);
create index on echeances_alternance (exigible_le) where facture_id is null;

-- Signatures à plusieurs : l'un après l'autre, sur le même document
alter table signatures add column groupe uuid;
alter table signatures add column ordre int not null default 1;
alter table signatures add column zone jsonb;                        -- emplacement de la signature : page, x, y, l, h
alter table signatures add column confidentiel boolean not null default false;
alter table signatures drop constraint signatures_statut_check;
alter table signatures add constraint signatures_statut_check
  check (statut in ('a_venir', 'en_attente', 'signe', 'refuse', 'expire', 'annule'));
create unique index on signatures (groupe, ordre) where groupe is not null;

-- Ces fiches contiennent des numéros de sécurité sociale : seulement direction et gestion.
do $$
declare t text;
begin
  foreach t in array array['contrats_alternance', 'questionnaires_alternance', 'echeances_alternance']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "direction gestion" on %I for all to authenticated using (mon_role() in (''direction'',''gestion'')) with check (mon_role() in (''direction'',''gestion''))', t);
  end loop;
end $$;
create policy "documents confidentiels" on signatures as restrictive for all to authenticated
  using (not confidentiel or mon_role() in ('direction', 'gestion'))
  with check (not confidentiel or mon_role() in ('direction', 'gestion'));
create policy "alternance reservee" on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'documents' or name not like 'alternance/%' or mon_role() in ('direction', 'gestion'))
  with check (bucket_id <> 'documents' or name not like 'alternance/%' or mon_role() in ('direction', 'gestion'));

commit;
