-- Bilan pédagogique et financier (BPF).
-- À exécuter une fois dans Supabase (SQL Editor). N'efface et ne modifie aucune donnée existante.
begin;

-- Un exercice comptable par organisme. « annee » = année de clôture.
create table bpf_exercices (
  id uuid primary key default gen_random_uuid(),
  organisme_id uuid not null references organismes,
  annee int not null,
  debut date not null,
  fin date not null,
  ca_total numeric(12,2),                 -- chiffre d'affaires global, toutes activités
  charges_total numeric(12,2),            -- cadre D
  salaires_formateurs numeric(12,2),
  achats_formation numeric(12,2),
  formateurs_internes int,                -- cadre E
  heures_internes numeric(9,2),
  formateurs_externes int,
  heures_externes numeric(9,2),
  depose_le date,
  instantane jsonb,                       -- chiffres figés le jour du dépôt
  created_by uuid references profils,
  created_at timestamptz not null default now(),
  check (fin > debut),
  check (annee = extract(year from fin)),
  check ((depose_le is null) = (instantane is null)),
  unique (organisme_id, annee)
);

-- Ce que le BPF demande sur chaque dossier, par exercice (une formation peut durer sur deux ans).
create table bpf_dossiers (
  dossier_id uuid references dossiers on delete cascade,
  annee int not null,
  nb_stagiaires int check (nb_stagiaires >= 0),
  nb_distance int check (nb_distance >= 0),
  heures_stagiaires numeric(10,2) check (heures_stagiaires >= 0),   -- total de tous les stagiaires
  type_stagiaire text check (type_stagiaire in ('a','b','c','d','e')),
  objectif text check (objectif in ('a2','a3','a4','a5','a6','b','c','d','e','f')),
  specialite text check (specialite ~ '^[1-4][0-9]{2}$'),
  sous_traitance text not null default 'non' check (sous_traitance in ('non','confiee','recue')),
  primary key (dossier_id, annee)
);

-- Classement des factures dans le cadre C, et part qui revient à un autre exercice.
create table bpf_factures (
  facture_id uuid primary key references factures on delete cascade,
  ligne text check (ligne in ('1','2a','2b','2c','2d','2e','2f','2g','2h','3','4','5','6','7','8','9','10','11')),
  montant_autre numeric(12,2),
  annee_autre int,
  check ((montant_autre is null) = (annee_autre is null))
);
create index on bpf_factures (annee_autre);

-- Comme les factures : seulement direction et gestion.
do $$
declare t text;
begin
  foreach t in array array['bpf_exercices','bpf_dossiers','bpf_factures']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "direction gestion" on %I for all to authenticated using (mon_role() in (''direction'',''gestion'')) with check (mon_role() in (''direction'',''gestion''))', t);
  end loop;
end $$;

commit;
