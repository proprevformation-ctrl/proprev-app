-- Élection des délégués de classe : candidatures, vote à bulletin secret, dépouillement, procès-verbal.
-- Code du travail, articles R.6352-9 à R.6352-14. À exécuter une fois dans Supabase (SQL Editor), avant de déployer le code. N'efface et ne modifie aucune donnée existante.
begin;

create table elections_delegues (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references sessions on delete restrict,
  statut text not null default 'candidatures' check (statut in ('candidatures', 'vote', 'entre_tours', 'terminee', 'carence', 'annulee')),
  candidatures_fin timestamptz not null,
  vote_prevu_le timestamptz not null,
  motif_retard text,                        -- pourquoi le vote a lieu après la 40e heure, écrit au procès-verbal
  motif text,                               -- pourquoi l'élection est annulée ou refaite
  resultat jsonb,                           -- { titulaire: {...}, suppleant: {...} } : figé à la fin
  document_id uuid references documents_qualiopi on delete set null,   -- procès-verbal
  created_by uuid references profils,
  created_at timestamptz not null default now(),
  terminee_le timestamptz
);
create index on elections_delegues (session_id);
create unique index election_en_cours on elections_delegues (session_id) where statut in ('candidatures', 'vote', 'entre_tours');

create table candidats_delegues (
  election_id uuid references elections_delegues on delete cascade,
  apprenant_id uuid references apprenants on delete restrict,
  poste text not null check (poste in ('titulaire', 'suppleant')),
  message text check (length(message) <= 400),
  depose_le timestamptz not null default now(),
  retire_le timestamptz,
  primary key (election_id, apprenant_id)
);

create table tours_delegues (
  id uuid primary key default gen_random_uuid(),
  election_id uuid not null references elections_delegues on delete cascade,
  numero int not null check (numero in (1, 2)),
  choix jsonb not null,                     -- { titulaire: [{ id, nom }], suppleant: [...] } au moment de l'ouverture
  cle_publique text not null,               -- chiffre les bulletins dans le téléphone de l'électeur
  cle_privee text not null,                 -- elle-même chiffrée : il faut le code de la direction et celui du scrutateur
  president text not null,
  scrutateur_id uuid not null references apprenants,
  heures numeric(6,2) not null,             -- heures de formation déjà faites à l'ouverture
  ouvert_le timestamptz not null default now(),
  ferme_le timestamptz,
  depouille_le timestamptz,
  resultats jsonb,
  annule_le timestamptz,
  annule_motif text,
  -- Bulletins chiffrés, triés par leur contenu : ni l'heure, ni l'ordre d'arrivée, ni le nom ne sont gardés avec eux.
  urne text[] not null default '{}'
);
create unique index tour_valable on tours_delegues (election_id, numero) where annule_le is null;

-- Liste électorale et émargement du vote : qui a voté, jamais pour qui.
create table votants_delegues (
  tour_id uuid references tours_delegues on delete cascade,
  apprenant_id uuid references apprenants on delete restrict,
  vote_le timestamptz,
  primary key (tour_id, apprenant_id)
);

-- Preuve des mails envoyés, un seul de chaque sorte par personne.
create table mails_delegues (
  election_id uuid references elections_delegues on delete cascade,
  apprenant_id uuid references apprenants on delete cascade,
  type text not null check (type in ('candidature', 'vote1', 'vote2', 'resultat')),
  destinataire text not null,
  sujet text not null,
  texte text not null,
  envoye_le timestamptz not null default now(),
  primary key (election_id, apprenant_id, type)
);

-- Voter : l'émargement et le dépôt du bulletin se font ensemble ou pas du tout.
create function voter_delegue(p_tour uuid, p_apprenant uuid, p_bulletin text) returns text language plpgsql security definer set search_path = public as $$
declare t tours_delegues;
begin
  if length(p_bulletin) <> 344 then return 'illisible'; end if;
  select * into t from tours_delegues where id = p_tour for update;
  if t.id is null or t.ferme_le is not null or t.annule_le is not null then return 'ferme'; end if;
  update votants_delegues set vote_le = now() where tour_id = p_tour and apprenant_id = p_apprenant and vote_le is null;
  if not found then
    return case when exists (select 1 from votants_delegues where tour_id = p_tour and apprenant_id = p_apprenant) then 'deja' else 'pas_electeur' end;
  end if;
  update tours_delegues set urne = (select array_agg(b order by b collate "C") from unnest(t.urne || p_bulletin) b) where id = p_tour;
  return 'ok';
end $$;
revoke execute on function voter_delegue(uuid, uuid, text) from public, anon, authenticated;
grant execute on function voter_delegue(uuid, uuid, text) to service_role;

-- L'urne ne fait que se remplir pendant le vote. Rien ne change après la fermeture, sauf le dépouillement ou l'annulation motivée.
create function proteger_tour_delegue() returns trigger language plpgsql set search_path = public as $$
declare libres text[] := array['urne', 'ferme_le', 'depouille_le', 'resultats', 'annule_le', 'annule_motif'];
begin
  if tg_op = 'INSERT' then
    if cardinality(new.urne) > 0 then raise exception 'L''urne doit être vide à l''ouverture.'; end if;
    return new;
  end if;
  if (to_jsonb(new) - libres) is distinct from (to_jsonb(old) - libres) then raise exception 'Un tour de vote ouvert ne se modifie pas.'; end if;
  if new.urne is distinct from old.urne and (old.ferme_le is not null or old.annule_le is not null or not new.urne @> old.urne or cardinality(new.urne) <> cardinality(old.urne) + 1)
  then raise exception 'L''urne ne peut pas être modifiée.'; end if;
  if old.ferme_le is not null and new.ferme_le is distinct from old.ferme_le then raise exception 'Le vote est fermé.'; end if;
  if new.depouille_le is not null and new.ferme_le is null then raise exception 'Le dépouillement a lieu après la fermeture.'; end if;
  if old.depouille_le is not null and (new.depouille_le, new.resultats, new.annule_le) is distinct from (old.depouille_le, old.resultats, old.annule_le) then raise exception 'Ce tour est dépouillé.'; end if;
  if old.annule_le is not null then raise exception 'Ce tour est annulé.'; end if;
  return new;
end $$;
create trigger tour_delegue_protege before insert or update on tours_delegues for each row execute function proteger_tour_delegue();

create function proteger_election_delegue() returns trigger language plpgsql set search_path = public as $$
begin
  if old.statut in ('terminee', 'carence', 'annulee') and (to_jsonb(new) - 'document_id') is distinct from (to_jsonb(old) - 'document_id')
  then raise exception 'Cette élection est terminée.'; end if;
  return new;
end $$;
create trigger election_delegue_protegee before update on elections_delegues for each row execute function proteger_election_delegue();

-- Heures prévues et faites par session : dit quand le vote doit avoir lieu, et ce qui n'a pas encore été organisé.
create view heures_sessions with (security_invoker = true) as
select s.id as session_id, s.intitule, s.date_fin,
  greatest(coalesce(sum(extract(epoch from x.fin - x.debut) / 3600), 0), coalesce(max(f.duree_heures), 0))::float as prevues,
  coalesce(sum(extract(epoch from x.fin - x.debut) / 3600) filter (where (x.date + x.fin) at time zone 'Europe/Paris' <= now()), 0)::float as faites
from sessions s left join formations f on f.id = s.formation_id left join seances x on x.session_id = s.id
group by s.id;
grant select on heures_sessions to authenticated, service_role;

-- Direction et gestion lisent ; seule l'application écrit (clé de service), jamais une personne à la main.
do $$
declare t text;
begin
  foreach t in array array['elections_delegues', 'candidats_delegues', 'tours_delegues', 'votants_delegues', 'mails_delegues']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "lecture direction gestion" on %I for select to authenticated using (mon_role() in (''direction'',''gestion''))', t);
    execute format('revoke insert, update, delete, truncate on %I from anon, authenticated', t);
  end loop;
end $$;
-- ni l'urne ni la clé ne se lisent depuis un compte de l'équipe
revoke select on tours_delegues from anon, authenticated;
grant select (id, election_id, numero, choix, president, scrutateur_id, heures, ouvert_le, ferme_le, depouille_le, resultats, annule_le, annule_motif) on tours_delegues to authenticated;

commit;
