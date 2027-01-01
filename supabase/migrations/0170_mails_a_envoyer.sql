-- Mails à envoyer : envois groupés d'une session à valider d'un clic, et alertes sur le téléphone ou l'ordinateur.
-- À exécuter une fois dans Supabase (SQL Editor), avant de déployer le code. N'efface aucune donnée existante.
begin;

-- « envoi » : un document Qualiopi à envoyer à plusieurs personnes d'une session (contenu : session, modele, bloc, apprenants)
alter table propositions_ia drop constraint propositions_ia_type_check;
alter table propositions_ia add constraint propositions_ia_type_check check (type in ('mail', 'tache', 'note', 'envoi'));

-- Un appareil par ligne. L'adresse est donnée par le navigateur quand la personne accepte les alertes.
create table abonnements_push (
  id uuid primary key default gen_random_uuid(),
  profil_id uuid not null references profils on delete cascade,
  adresse text not null unique,
  p256dh text not null,
  auth text not null,
  prevenu_le timestamptz,                -- dernière alerte envoyée à cet appareil
  created_at timestamptz not null default now()
);
create index on abonnements_push (profil_id);
alter table abonnements_push enable row level security;
-- chacun voit et retire ses appareils ; l'ajout passe par l'application, qui vérifie l'adresse
create policy "ses appareils" on abonnements_push for select to authenticated using (profil_id = auth.uid());
create policy "retirer ses appareils" on abonnements_push for delete to authenticated using (profil_id = auth.uid());

-- Clés qui prouvent aux services d'alerte que le message vient du Cockpit. Créées par l'application au premier usage.
create table cles_push (
  id int primary key default 1 check (id = 1),
  publique text not null,
  privee text not null,
  created_at timestamptz not null default now()
);
alter table cles_push enable row level security; -- aucune règle : lisible seulement par l'application
revoke all on cles_push from anon, authenticated;

commit;
