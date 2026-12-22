-- Agents Claude programmés : ils travaillent avec l'abonnement Claude, sans clé payante.
-- À exécuter une fois dans Supabase (SQL Editor), après 0020. N'enlève aucune donnée existante.

-- Clés d'accès à /api/agents/travail. Seule l'empreinte est gardée : la clé ne s'affiche qu'à sa création.
create table acces_agents (
  id uuid primary key default gen_random_uuid(),
  empreinte text not null unique,
  created_by uuid references profils,
  created_at timestamptz not null default now(),
  dernier_passage timestamptz,
  revoque_le timestamptz
);
alter table acces_agents enable row level security;
create policy "direction" on acces_agents for all to authenticated
  using (mon_role() = 'direction') with check (mon_role() = 'direction');

-- Ce que l'agent Claude doit écrire (sans nom d'apprenant, e-mail ni téléphone)
alter table propositions_ia add column consigne text;

-- « note » : une fiche à relire, ajoutée aux notes de l'entreprise après validation
alter table propositions_ia drop constraint propositions_ia_type_check;
alter table propositions_ia add constraint propositions_ia_type_check check (type in ('mail', 'tache', 'note'));
-- « a_rediger » : demande d'un membre de l'équipe, en attente du prochain passage de Claude
alter table propositions_ia drop constraint propositions_ia_statut_check;
alter table propositions_ia add constraint propositions_ia_statut_check check (statut in ('a_rediger', 'a_valider', 'validee', 'refusee', 'perimee'));

-- L'équipe voit si les agents Claude passent, sans voir les clés
create function agents_claude_etat() returns table (relie boolean, dernier_passage timestamptz)
language sql stable security definer set search_path = public as $$
  select exists (select 1 from acces_agents where revoque_le is null), (select max(a.dernier_passage) from acces_agents a where revoque_le is null)
  where mon_role() is not null
$$;
revoke execute on function agents_claude_etat() from public, anon;
grant execute on function agents_claude_etat() to authenticated;

-- Le commercial voit aussi les fiches avant appel
drop policy "commercial" on propositions_ia;
create policy "commercial" on propositions_ia for all to authenticated
  using (mon_role() = 'commercial' and (agent in ('commercial', 'prospection') or created_by = auth.uid()))
  with check (mon_role() = 'commercial' and (agent in ('commercial', 'prospection') or created_by = auth.uid()));
