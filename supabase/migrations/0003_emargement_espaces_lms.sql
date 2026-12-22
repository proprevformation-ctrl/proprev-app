-- Émargement, espaces apprenant et formateur, formation en ligne.
-- À exécuter une fois dans Supabase (SQL Editor), après 0001 et 0002. N'efface et ne modifie aucune donnée existante.
begin;

alter table organismes add column if not exists adresse text;
-- demande de signature envoyée par mail à chacun au début de chaque demi-journée
alter table sessions add column if not exists demande_mail boolean not null default false;

-- ---------- Séances (une demi-journée = une signature) ----------
create table seances (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references sessions on delete cascade,
  date date not null,
  debut time not null,
  fin time not null,
  formateur_id uuid references formateurs,        -- sinon, formateur de la session
  secret text not null default encode(gen_random_bytes(24), 'hex'),  -- signe le QR code tournant
  cloturee_le timestamptz,
  cloturee_par text,
  empreinte_cloture text,                         -- SHA-256 de la liste des signatures à la clôture
  created_at timestamptz not null default now(),
  check (fin > debut),
  unique (session_id, date, debut)
);

create table session_apprenants (
  session_id uuid references sessions on delete cascade,
  apprenant_id uuid references apprenants,
  created_at timestamptz not null default now(),
  primary key (session_id, apprenant_id)
);

-- ---------- Liens personnels (apprenant ou formateur) ----------
create table acces (
  id uuid primary key default gen_random_uuid(),
  apprenant_id uuid references apprenants on delete cascade,
  formateur_id uuid references formateurs on delete cascade,
  jeton text not null unique default encode(gen_random_bytes(24), 'hex'),
  expire_le timestamptz not null default now() + interval '1 year',
  revoque_le timestamptz,
  envoye_le timestamptz,
  created_at timestamptz not null default now(),
  check (num_nonnulls(apprenant_id, formateur_id) = 1)
);
create unique index acces_apprenant on acces (apprenant_id) where revoque_le is null;
create unique index acces_formateur on acces (formateur_id) where revoque_le is null;

-- Une demande de signature par personne et par séance (évite les envois en double).
create table demandes_signature (
  seance_id uuid references seances on delete cascade,
  acces_id uuid references acces on delete cascade,
  envoye_le timestamptz not null default now(),
  erreur text,
  primary key (seance_id, acces_id)
);

-- ---------- Documents de session : feuilles papier scannées, supports partagés ----------
create table documents_session (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references sessions on delete cascade,
  seance_id uuid references seances on delete restrict,
  type text not null check (type in ('feuille_papier', 'partage')),
  titre text not null,
  fichier text not null,
  empreinte text not null,
  depose_par text,
  created_at timestamptz not null default now()
);

-- ---------- Émargements ----------
create table emargements (
  id uuid primary key default gen_random_uuid(),
  seance_id uuid not null references seances on delete restrict,
  apprenant_id uuid references apprenants on delete restrict,
  formateur_id uuid references formateurs on delete restrict,
  mode text not null check (mode in ('qr', 'lien', 'tablette', 'papier')),
  fichier text,                                   -- image de la signature (vide si papier)
  empreinte text,
  document_id uuid references documents_session on delete restrict,   -- feuille scannée si papier
  signe_le timestamptz not null default now(),
  ip text,
  agent text,
  annule_le timestamptz,
  annule_par text,
  annule_motif text,
  check (num_nonnulls(apprenant_id, formateur_id) = 1),
  check ((mode = 'papier') = (document_id is not null)),
  check ((mode = 'papier') = (fichier is null))
);
create unique index emargement_apprenant on emargements (seance_id, apprenant_id) where annule_le is null;
create unique index emargement_formateur on emargements (seance_id, formateur_id) where annule_le is null;

-- Une signature ne se modifie pas : elle s'annule avec un motif, avant la clôture. Après la clôture, tout est figé.
create or replace function proteger_emargement() returns trigger language plpgsql security definer set search_path = public as $$
declare close_le timestamptz;
begin
  if tg_op = 'DELETE' then raise exception 'Un émargement ne se supprime pas.'; end if;
  select cloturee_le into close_le from seances where id = new.seance_id for share;
  if close_le is not null then raise exception 'La séance est clôturée.'; end if;
  if tg_op = 'UPDATE' then
    if old.annule_le is not null or new.annule_le is null or new.annule_motif is null
       or (to_jsonb(new) - 'annule_le' - 'annule_par' - 'annule_motif') is distinct from (to_jsonb(old) - 'annule_le' - 'annule_par' - 'annule_motif')
    then raise exception 'Seule l''annulation motivée d''un émargement est possible.'; end if;
  end if;
  return new;
end $$;
create trigger emargement_protege before insert or update or delete on emargements for each row execute function proteger_emargement();

-- Une séance signée ou clôturée ne change plus de date ni d'horaires.
create or replace function proteger_seance() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.cloturee_le is not null and (new.cloturee_le, new.cloturee_par, new.formateur_id) is distinct from (old.cloturee_le, old.cloturee_par, old.formateur_id)
  then raise exception 'La séance est clôturée.'; end if;
  if (new.session_id, new.date, new.debut, new.fin) is distinct from (old.session_id, old.date, old.debut, old.fin)
     and (old.cloturee_le is not null or exists (select 1 from emargements where seance_id = old.id and annule_le is null))
  then raise exception 'Cette séance a déjà des signatures.'; end if;
  return new;
end $$;
create trigger seance_protegee before update on seances for each row execute function proteger_seance();

-- ---------- Formation en ligne ----------
create table cours (
  id uuid primary key default gen_random_uuid(),
  titre text not null,
  description text,
  publie boolean not null default false,
  created_by uuid references profils,
  created_at timestamptz not null default now()
);

create table lecons (
  id uuid primary key default gen_random_uuid(),
  cours_id uuid not null references cours on delete cascade,
  ordre int not null default 1,
  titre text not null,
  type text not null check (type in ('texte', 'video', 'document', 'quiz')),
  contenu text,
  url text,
  fichier text,
  duree_minutes int not null default 10 check (duree_minutes > 0),   -- durée moyenne annoncée à l'apprenant
  questions jsonb,                               -- [{ enonce, choix: [{ texte, juste }] }]
  seuil int not null default 70 check (seuil between 0 and 100),
  created_at timestamptz not null default now()
);

create table session_cours (
  session_id uuid references sessions on delete cascade,
  cours_id uuid references cours on delete restrict,
  primary key (session_id, cours_id)
);

create table progression (
  apprenant_id uuid references apprenants on delete cascade,
  lecon_id uuid references lecons on delete restrict,
  commence_le timestamptz not null default now(),
  dernier_battement timestamptz,
  temps_secondes int not null default 0,
  termine_le timestamptz,
  score int,
  essais int not null default 0,
  reponses jsonb,
  primary key (apprenant_id, lecon_id)
);

create table connexions_espace (
  id bigserial primary key,
  apprenant_id uuid not null references apprenants on delete cascade,
  quand timestamptz not null default now(),
  ip text
);
create index on connexions_espace (apprenant_id, quand);

-- ---------- Règles d'accès ----------
do $$
declare t text;
begin
  foreach t in array array['seances','session_apprenants','documents_session','emargements','cours','lecons','session_cours','progression','connexions_espace','demandes_signature']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "lecture equipe" on %I for select to authenticated using (mon_role() is not null)', t);
  end loop;
  foreach t in array array['seances','session_apprenants','documents_session','cours','lecons','session_cours']
  loop
    execute format('create policy "ecriture direction gestion" on %I for all to authenticated using (mon_role() in (''direction'',''gestion'')) with check (mon_role() in (''direction'',''gestion''))', t);
  end loop;
end $$;
-- émargements, demandes, progression et connexions : écrits seulement par l'application (clé de service), jamais à la main.

-- le secret du QR code et la clôture ne passent que par l'application : personne ne peut fabriquer un code ni rouvrir une séance
revoke select, insert, update on seances from anon, authenticated;
grant select (id, session_id, date, debut, fin, formateur_id, cloturee_le, cloturee_par, empreinte_cloture, created_at) on seances to authenticated;
grant insert (session_id, date, debut, fin, formateur_id) on seances to authenticated;
grant update (date, debut, fin, formateur_id) on seances to authenticated;

-- les liens personnels permettent de signer : seules direction et gestion les voient
alter table acces enable row level security;
create policy "direction gestion" on acces for all to authenticated using (mon_role() in ('direction','gestion')) with check (mon_role() in ('direction','gestion'));

commit;
