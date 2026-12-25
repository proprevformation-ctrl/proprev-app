-- Documents Qualiopi : générer, envoyer, faire remplir, faire signer, archiver par indicateur.
-- À exécuter une fois dans Supabase (SQL Editor), avant de déployer le code. N'efface aucune donnée existante.
begin;

-- Informations reprises dans les documents : référents et accès (organisme), horaires, rythme et blocs (session)
alter table organismes add column qualiopi_infos jsonb not null default '{}';
alter table sessions add column qualiopi_infos jsonb not null default '{}';
-- rappel automatique des signatures en attente
alter table signatures add column relances int not null default 0;
alter table signatures add column derniere_relance timestamptz;

create table documents_qualiopi (
  id uuid primary key default gen_random_uuid(),
  modele text,                              -- clé de src/data/qualiopi.ts ; « libre » : PDF à remettre ou faire signer ; vide : pièce déposée
  titre text not null,
  indicateurs int[] not null default '{}',
  session_id uuid references sessions on delete set null,
  apprenant_id uuid references apprenants on delete set null,
  formateur_id uuid references formateurs on delete set null,
  entreprise_id uuid references entreprises on delete set null,
  bloc int,                                 -- bloc de compétences concerné, s'il y en a un
  joints uuid[] not null default '{}',      -- pièces archivées envoyées avec le mail
  statut text not null default 'brouillon' check (statut in ('brouillon', 'programme', 'envoye', 'a_traiter', 'en_signature', 'archive', 'annule')),
  envoyer_le date,
  erreur text,
  groupe uuid,                              -- circuit de signature en cours ou terminé
  fichier text,                             -- PDF d'origine (libre), puis version définitive une fois archivé
  empreinte text,
  archive_le timestamptz,
  expire_le date,                           -- fin de validité d'une pièce (assurance, attestation…)
  motif text,                               -- pourquoi le document a été annulé ou retiré
  created_by uuid references profils,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on documents_qualiopi (session_id);
create index on documents_qualiopi (apprenant_id);
create index on documents_qualiopi (statut, envoyer_le);
create unique index documents_qualiopi_groupe on documents_qualiopi (groupe) where groupe is not null;
-- un même fichier déposé deux fois reste une seule pièce, rattachée à plusieurs indicateurs
create unique index documents_qualiopi_depot on documents_qualiopi (empreinte) where modele is null and statut = 'archive';

-- Une ligne par personne qui remplit ou signe. Chacun écrit dans sa ligne : deux personnes peuvent répondre en même temps.
create table participants_qualiopi (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents_qualiopi on delete cascade,
  role text not null,
  ordre int not null default 1,
  nom text,
  email text,
  jeton text not null unique default encode(gen_random_bytes(24), 'hex'),
  reponses jsonb not null default '{}',
  envoye_le timestamptz,
  relances int not null default 0,
  derniere_relance timestamptz,
  recu_le timestamptz,
  expire_le timestamptz,
  erreur text,
  updated_at timestamptz not null default now(),
  unique (document_id, role)
);

create table pieces_qualiopi (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents_qualiopi on delete cascade,
  role text not null,
  cle text not null,
  nom text not null,
  type text not null,
  fichier text not null,
  empreinte text not null,
  created_at timestamptz not null default now()
);
create index on pieces_qualiopi (document_id);

-- Preuve d'envoi : chaque mail tel qu'il est parti
create table envois_qualiopi (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents_qualiopi on delete cascade,
  quand timestamptz not null default now(),
  nom text,
  destinataire text not null,
  sujet text not null,
  texte text not null,
  pieces text[] not null default '{}'
);
create index on envois_qualiopi (document_id);

-- Une version archivée est figée : on peut la reclasser ou la retirer avec un motif, jamais la remplacer.
create function proteger_document_qualiopi() returns trigger language plpgsql set search_path = public as $$
begin
  if old.archive_le is not null and (new.fichier, new.empreinte, new.archive_le, new.modele, new.groupe) is distinct from (old.fichier, old.empreinte, old.archive_le, old.modele, old.groupe)
  then raise exception 'Ce document est archivé : il ne peut plus être modifié.'; end if;
  if old.archive_le is not null and new.statut not in ('archive', 'annule') then raise exception 'Ce document est archivé.'; end if;
  return new;
end $$;
create trigger document_qualiopi_protege before update on documents_qualiopi for each row execute function proteger_document_qualiopi();

-- Les réponses ne changent plus dès que le document part en signature.
create function proteger_reponses_qualiopi() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.reponses is distinct from old.reponses
     and exists (select 1 from documents_qualiopi where id = old.document_id and statut in ('en_signature', 'archive', 'annule') for share)
  then raise exception 'Ce document est en signature ou archivé : les réponses sont figées.'; end if;
  return new;
end $$;
create trigger reponses_qualiopi_protegees before update on participants_qualiopi for each row execute function proteger_reponses_qualiopi();

-- Ces documents contiennent des données personnelles, parfois de santé : direction et gestion seulement.
do $$
declare t text;
begin
  foreach t in array array['documents_qualiopi', 'participants_qualiopi', 'pieces_qualiopi', 'envois_qualiopi']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "direction gestion" on %I for all to authenticated using (mon_role() in (''direction'',''gestion'')) with check (mon_role() in (''direction'',''gestion''))', t);
  end loop;
end $$;
create policy "qualiopi reserve" on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'documents' or name not like 'qualiopi/%' or mon_role() in ('direction', 'gestion'))
  with check (bucket_id <> 'documents' or name not like 'qualiopi/%' or mon_role() in ('direction', 'gestion'));

commit;
