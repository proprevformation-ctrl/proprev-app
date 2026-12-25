-- Demandes PDC (plan de développement des compétences) : société, formation, financement et salariés, puis convention.
-- À exécuter une fois dans Supabase (SQL Editor), avant de déployer le code. N'efface aucune donnée existante.
begin;

create table demandes_pdc (
  id uuid primary key default gen_random_uuid(),
  dossier_id uuid not null unique references dossiers on delete cascade,
  donnees jsonb not null default '{}',
  created_by uuid references profils,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table salaries_pdc (
  id uuid primary key default gen_random_uuid(),
  demande_id uuid not null references demandes_pdc on delete cascade,
  apprenant_id uuid not null references apprenants on delete cascade,
  donnees jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (demande_id, apprenant_id)
);
create index on salaries_pdc (apprenant_id);

-- Ces fiches contiennent des numéros de sécurité sociale : seulement direction et gestion.
do $$
declare t text;
begin
  foreach t in array array['demandes_pdc', 'salaries_pdc']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "direction gestion" on %I for all to authenticated using (mon_role() in (''direction'',''gestion'')) with check (mon_role() in (''direction'',''gestion''))', t);
  end loop;
end $$;

commit;
