-- Registres et délais : absences et ruptures, difficultés et aléas, réclamations, signalements, médiation.
-- À exécuter une fois dans Supabase (SQL Editor), avant de déployer le code. N'efface et ne modifie aucune donnée existante. Aucun message ne part tant qu'une session n'est pas lancée.
begin;

-- Suivi automatique des absences : vide = arrêté. Seules les demi-journées à partir de cette date sont lues.
alter table sessions add column absences_depuis date;
alter table seances add column absences_vues_le timestamptz;

-- Qui reçoit quoi. Les signalements et les médiations ne sont lus que par ces personnes.
create table responsables_registre (
  role text primary key check (role in ('suivi', 'signalement', 'signalement_suppleant', 'mediation', 'mediation_suppleant')),
  profil_id uuid not null references profils on delete restrict,
  modifie_le timestamptz not null default now()
);

create table fiches_registre (
  id uuid primary key default gen_random_uuid(),
  registre text not null check (registre in ('absence', 'difficulte', 'reclamation', 'signalement', 'mediation')),
  reference text not null unique,
  cle text unique,                                   -- une seule fiche d'absence par personne et par jour
  source text not null default 'equipe' check (source in ('equipe', 'emargement', 'public', 'formateur')),
  session_id uuid references sessions on delete set null,
  apprenant_id uuid references apprenants on delete set null,
  ecarte text check (ecarte in ('titulaire', 'suppleant')),  -- responsable mis en cause : il ne voit pas la fiche
  ecarte_id uuid references profils on delete restrict,      -- la personne elle-même : changer de rôle ne lui donne pas accès
  recu_le timestamptz not null default now(),        -- point de départ des délais
  nom text,                                          -- personne concernée ou demandeur
  email text,
  donnees jsonb not null default '{}',               -- déclaration d'origine, jamais modifiée
  seances uuid[] not null default '{}',              -- demi-journées manquées
  niveau int not null default 1 check (niveau between 1 and 4),
  a_verifier boolean not null default false,         -- signature non confirmée : rien ne part avant l'avis d'une personne
  jeton text not null unique default encode(gen_random_bytes(24), 'hex'),
  accord text check (accord in ('accord', 'desaccord')),
  accord_le timestamptz,
  clos_le timestamptz,
  created_by uuid references profils,
  created_at timestamptz not null default now()
);
create index on fiches_registre (registre, clos_le, recu_le desc);
create index on fiches_registre (apprenant_id);

create table etapes_registre (
  id uuid primary key default gen_random_uuid(),
  fiche_id uuid not null references fiches_registre on delete cascade,
  etape text not null,                               -- clé de src/data/registres.ts ; « mention » : complément ajouté après coup
  rang int not null default 1,
  echeance timestamptz,
  reponses jsonb not null default '{}',
  fait_le timestamptz,
  fait_par text,
  alerte_le timestamptz,
  created_at timestamptz not null default now(),
  unique (fiche_id, etape, rang)
);
create index on etapes_registre (echeance) where fait_le is null;

-- Une ligne par message : elle réserve l'envoi (jamais deux fois) et sert de preuve.
create table envois_registre (
  id uuid primary key default gen_random_uuid(),
  fiche_id uuid not null references fiches_registre on delete cascade,
  cle text not null,
  statut text not null default 'envoi' check (statut in ('envoi', 'envoye', 'erreur')),
  nom text,
  destinataire text not null,
  sujet text not null,
  texte text not null,
  erreur text,
  quand timestamptz not null default now(),
  unique (fiche_id, cle)
);

create table pieces_registre (
  id uuid primary key default gen_random_uuid(),
  fiche_id uuid not null references fiches_registre on delete cascade,
  nom text not null,
  type text not null,
  fichier text not null,
  empreinte text not null,
  created_at timestamptz not null default now()
);

-- « Aucun signalement au 31/12 » : confirmé par une personne, à la fin de chaque période.
create table verifications_registre (
  registre text not null check (registre in ('absence', 'signalement', 'mediation')),
  periode text not null check (periode ~ '^\d{4}-(\d{2}|T[1-4])$'),
  profil_id uuid not null references profils on delete restrict,
  nom text not null,
  nombre int not null,
  confirme_le timestamptz not null default now(),
  primary key (registre, periode, profil_id)
);

-- ---------- Qui voit quoi ----------
create function acces_registre(r text, ecarte uuid) returns boolean language sql stable security definer set search_path = public as $$
  select case when r in ('signalement', 'mediation') then auth.uid() is distinct from ecarte and exists (
    select 1 from responsables_registre x join profils p on p.id = x.profil_id and p.actif where x.profil_id = auth.uid() and x.role in (r, r || '_suppleant'))
  else coalesce(mon_role() in ('direction', 'gestion'), false) end
$$;
create function acces_fiche(f uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select acces_registre(registre, ecarte_id) from fiches_registre where id = f), false)
$$;

alter table responsables_registre enable row level security;
create policy "lecture direction gestion" on responsables_registre for select to authenticated using (mon_role() in ('direction', 'gestion'));
create policy "direction choisit" on responsables_registre for all to authenticated using (mon_role() = 'direction') with check (mon_role() = 'direction');
alter table fiches_registre enable row level security;
create policy "lire" on fiches_registre for select to authenticated using (acces_registre(registre, ecarte_id));
create policy "ajouter" on fiches_registre for insert to authenticated with check (acces_registre(registre, ecarte_id));
create policy "modifier" on fiches_registre for update to authenticated using (acces_registre(registre, ecarte_id)) with check (acces_registre(registre, ecarte_id));
alter table etapes_registre enable row level security;
create policy "lire" on etapes_registre for select to authenticated using (acces_fiche(fiche_id));
create policy "ajouter" on etapes_registre for insert to authenticated with check (acces_fiche(fiche_id));
create policy "modifier" on etapes_registre for update to authenticated using (acces_fiche(fiche_id)) with check (acces_fiche(fiche_id));
alter table envois_registre enable row level security;
create policy "lire" on envois_registre for select to authenticated using (acces_fiche(fiche_id));
alter table pieces_registre enable row level security;
create policy "lire" on pieces_registre for select to authenticated using (acces_fiche(fiche_id));
alter table verifications_registre enable row level security;
-- un responsable ne lit que ses propres constats : le nombre écrit par l'autre révélerait une fiche qu'il ne doit pas voir
create policy "lire" on verifications_registre for select to authenticated using (mon_role() in ('direction', 'gestion')
  and (registre = 'absence' or profil_id = auth.uid() or not exists (select 1 from responsables_registre x where x.profil_id = auth.uid() and x.role in (registre, registre || '_suppleant'))));
create policy "confirmer" on verifications_registre for insert to authenticated with check (profil_id = auth.uid() and acces_registre(registre, null));
-- aucune règle de suppression : personne ne retire une ligne depuis le Cockpit
create policy "registres reserves" on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'documents' or name not like 'registres/%' or mon_role() in ('direction', 'gestion'))
  with check (bucket_id <> 'documents' or name not like 'registres/%' or mon_role() in ('direction', 'gestion'));

-- ---------- Références et preuves ----------
-- Un numéro de suite, sauf pour les registres confidentiels : un trou dans la suite révélerait une fiche cachée.
create function numeroter_fiche() returns trigger language plpgsql security definer set search_path = public as $$
declare p text := case new.registre when 'absence' then 'ABS' when 'difficulte' then 'DIF' when 'reclamation' then 'REC' when 'signalement' then 'SIG' else 'MED' end || '-' || to_char(now() at time zone 'Europe/Paris', 'YYYY') || '-';
begin
  if auth.uid() is not null then new.recu_le := least(new.recu_le, now()); new.created_at := now();  -- reçue avant d'être saisie : le délai compte depuis la réception
    new.created_by := auth.uid(); new.clos_le := null; end if;
  new.ecarte_id := null;
  if new.ecarte is not null then
    select profil_id into new.ecarte_id from responsables_registre where role = new.registre || case new.ecarte when 'suppleant' then '_suppleant' else '' end;
    if new.ecarte_id is null then raise exception 'La personne à écarter n''est plus responsable de ce registre.'; end if;
  end if;
  if new.registre in ('signalement', 'mediation') then new.reference := p || upper(left(replace(gen_random_uuid()::text, '-', ''), 6)); return new; end if;
  perform pg_advisory_xact_lock(hashtext('fiches_registre ' || p));
  select p || lpad((coalesce(max(substring(reference from length(p) + 1)::int), 0) + 1)::text, 3, '0') into new.reference from fiches_registre where reference like p || '%';
  return new;
end $$;
create trigger fiche_numerotee before insert on fiches_registre for each row execute function numeroter_fiche();

create function proteger_fiche() returns trigger language plpgsql security definer set search_path = public as $$
declare libres text[] := array['seances', 'niveau', 'a_verifier', 'accord', 'accord_le', 'clos_le', 'session_id', 'apprenant_id', 'jeton'];
begin
  if (to_jsonb(new) - libres) is distinct from (to_jsonb(old) - libres) then raise exception 'La déclaration d''origine ne se modifie pas : ajoutez une mention.'; end if;
  if old.clos_le is not null and (new.clos_le, new.niveau, new.seances, new.accord) is distinct from (old.clos_le, old.niveau, old.seances, old.accord) then raise exception 'Cette fiche est clôturée.'; end if;
  if old.clos_le is null and new.clos_le is not null then
    if exists (select 1 from etapes_registre where fiche_id = new.id and fait_le is null) then raise exception 'Il reste des étapes à faire.'; end if;
    new.clos_le := now();
  end if;
  return new;
end $$;
create trigger fiche_protegee before update on fiches_registre for each row execute function proteger_fiche();

-- Une étape faite est figée, avec l'heure réelle du serveur et le nom de la personne connectée. On corrige par une mention.
create function proteger_etape() returns trigger language plpgsql security definer set search_path = public as $$
declare close_le timestamptz;
begin
  if tg_op = 'UPDATE' and old.fait_le is not null then raise exception 'Cette étape est déjà enregistrée : ajoutez une mention.'; end if;
  if tg_op = 'UPDATE' and (new.fiche_id, new.etape, new.rang, new.created_at) is distinct from (old.fiche_id, old.etape, old.rang, old.created_at) then raise exception 'Cette étape ne se déplace pas.'; end if;
  select clos_le into close_le from fiches_registre where id = new.fiche_id for share;
  if close_le is not null and new.etape <> 'mention' then raise exception 'Cette fiche est clôturée.'; end if;
  if auth.uid() is not null then
    if tg_op = 'UPDATE' then new.echeance := old.echeance; end if;
    if new.fait_le is not null then new.fait_le := now(); select nom into new.fait_par from profils where id = auth.uid(); end if;
  end if;
  return new;
end $$;
create trigger etape_protegee before insert or update on etapes_registre for each row execute function proteger_etape();

create function verifier_periode() returns trigger language plpgsql security definer set search_path = public as $$
declare a int := left(new.periode, 4)::int; debut date; fin date;
begin
  if (new.registre = 'absence') <> (new.periode !~ 'T') then raise exception 'Période inconnue.'; end if;
  if new.periode ~ 'T' then debut := make_date(a, right(new.periode, 1)::int * 3 - 2, 1); fin := debut + interval '3 months';
  else debut := make_date(a, right(new.periode, 2)::int, 1); fin := debut + interval '1 month'; end if;
  if (now() at time zone 'Europe/Paris')::date < fin then raise exception 'Cette période n''est pas finie.'; end if;
  select nom into new.nom from profils where id = new.profil_id;
  new.confirme_le := now();
  -- seulement ce que cette personne a le droit de voir
  select count(*) into new.nombre from fiches_registre where registre = new.registre and acces_registre(registre, ecarte_id)
    and (recu_le at time zone 'Europe/Paris')::date >= debut and (recu_le at time zone 'Europe/Paris')::date < fin;
  return new;
end $$;
create trigger verification_calculee before insert on verifications_registre for each row execute function verifier_periode();

-- Changer un responsable laisse une trace. Un registre confidentiel garde toujours quelqu'un : on remplace, on ne retire pas.
create function suivre_responsables() returns trigger language plpgsql security definer set search_path = public as $$
declare r text := coalesce(new.role, old.role);
begin
  if tg_op = 'DELETE' and r <> 'suivi' then raise exception 'Choisissez un remplaçant : ce registre doit toujours avoir quelqu''un pour le lire.'; end if;
  insert into journal (qui, objet, objet_id, action, details) values (auth.uid(), 'responsable registre', r, lower(tg_op), jsonb_build_object('avant', case when tg_op <> 'INSERT' then old.profil_id end, 'apres', case when tg_op <> 'DELETE' then new.profil_id end));
  return coalesce(new, old);
end $$;
create trigger responsables_suivis before insert or update or delete on responsables_registre for each row execute function suivre_responsables();

-- Registre à montrer en audit : ni nom, ni faits. Seulement les choix cochés et les dates.
create function registre_anonyme(r text) returns table (reference text, recu_le timestamptz, nature text, lieu text, mesures text, suites text, clos_le timestamptz)
language sql stable security definer set search_path = public as $$
  select f.reference, f.recu_le, coalesce(f.donnees->>'nature', f.donnees->>'qualite'), f.donnees->>'lieu',
    (select string_agg(x, E'\n') from (select concat_ws(E'\n', e.reponses->>'mesures', e.reponses->>'alertes') x from etapes_registre e where e.fiche_id = f.id and e.fait_le is not null and e.etape <> 'mention' order by e.fait_le) t where x <> ''),
    (select string_agg(e.reponses->>'suite', E'\n' order by e.fait_le) from etapes_registre e where e.fiche_id = f.id and e.fait_le is not null and e.etape <> 'mention'),
    f.clos_le
  from fiches_registre f
  where f.registre = r and r in ('signalement', 'mediation') and mon_role() in ('direction', 'gestion')
    -- la personne mise en cause n'apprend pas l'existence de la fiche
    and auth.uid() is distinct from f.ecarte_id
  order by f.recu_le
$$;
revoke execute on function registre_anonyme(text), acces_registre(text, uuid), acces_fiche(uuid) from public, anon;
grant execute on function registre_anonyme(text), acces_registre(text, uuid), acces_fiche(uuid) to authenticated, service_role;

commit;
