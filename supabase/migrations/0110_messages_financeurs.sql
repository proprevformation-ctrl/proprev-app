-- Réponses des financeurs lues dans la boîte mail de Proprev : accords, refus, pièces demandées, paiements.
-- À exécuter une fois dans Supabase (SQL Editor), avant de déployer le code. N'efface aucune donnée existante. Aucun dossier ne change sans le clic d'une personne.
begin;

-- Une ligne par dossier ou facture cité dans un mail. Le mail lui-même reste dans Gmail : on garde seulement un court extrait et son lien.
create table messages_financeurs (
  id uuid primary key default gen_random_uuid(),
  mail_id text not null,                                    -- identifiant Gmail du mail
  rang int not null default 0,
  financeur text not null,
  expediteur text not null,
  recu_le timestamptz not null,
  sujet text not null,
  suspect boolean not null default false,                   -- Gmail n'a pas pu confirmer que l'expéditeur est le vrai
  nature text not null check (nature in ('accord', 'refus', 'complement', 'paiement', 'paiement_bloque', 'annule', 'acces', 'a_lire')),
  numero_dossier text,
  numero_facture text,
  montant numeric(12,2),
  formation text,
  entreprise text,
  resume text not null default '',
  dossier_id uuid references dossiers on delete set null,
  facture_id uuid references factures on delete set null,
  statut text not null default 'a_valider' check (statut in ('a_valider', 'applique', 'classe', 'deja')),  -- « deja » : le Cockpit était déjà à jour
  traite_par uuid references profils,
  traite_le timestamptz,
  created_at timestamptz not null default now(),
  unique (mail_id, rang)
);
create index on messages_financeurs (statut, recu_le desc);
create index on messages_financeurs (dossier_id);

-- une seule ligne : où en est la lecture de la boîte, et verrou
create table lecture_mails (
  id int primary key default 1 check (id = 1),
  lu_jusqu_au timestamptz not null default now() - interval '90 days',
  debut timestamptz,
  reussie_le timestamptz,
  erreur text
);
insert into lecture_mails (id) values (1);

-- Vrai si l'appelant peut lire la boîte : une lecture à la fois, et pas plus souvent que demandé.
create function reserver_lecture_mails(minutes int) returns boolean
language plpgsql set search_path = public as $$
begin
  update lecture_mails set debut = now() where id = 1 and (debut is null or debut < now() - make_interval(mins => greatest(minutes, 1)));
  return found;
end $$;
revoke all on function reserver_lecture_mails(int) from public, anon, authenticated;
grant execute on function reserver_lecture_mails(int) to service_role;

-- Direction et gestion seulement : ces mails citent des personnes et des paiements.
alter table messages_financeurs enable row level security;
create policy "direction gestion" on messages_financeurs for all to authenticated
  using (mon_role() in ('direction', 'gestion')) with check (mon_role() in ('direction', 'gestion'));
alter table lecture_mails enable row level security;
create policy "direction gestion lit" on lecture_mails for select to authenticated using (mon_role() in ('direction', 'gestion'));

commit;
