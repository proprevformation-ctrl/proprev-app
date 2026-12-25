-- Enchaînement automatique d'un dossier : contrat ou convention, convocation, émargement, évaluations, attestations, envois et facture.
-- À exécuter une fois dans Supabase (SQL Editor), avant de déployer le code. N'efface aucune donnée existante. Rien ne part tant qu'on ne lance pas un dossier.
begin;

create table suites (
  dossier_id uuid primary key references dossiers on delete cascade,
  actif boolean not null default true,
  facture text not null default 'valider' check (facture in ('valider', 'auto')),  -- « valider » : une personne relit la facture avant l'envoi
  formateur_id uuid references formateurs on delete set null,
  session_id uuid references sessions on delete set null,   -- session déjà créée à rejoindre ; sinon, une session est créée
  joints uuid[] not null default '{}',                      -- pièces archivées envoyées avec la convocation (règlement intérieur, livret d'accueil)
  financeur_email text,                                     -- vide : le dossier de fin se dépose sur le portail du financeur
  motif text,                                               -- pourquoi l'enchaînement est en pause
  erreur text,                                              -- dernier incident technique
  verrou timestamptz,                                       -- un seul passage à la fois
  passe_le timestamptz,
  terminee_le timestamptz,
  created_by uuid references profils,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on suites (passe_le) where actif and terminee_le is null;

-- Une ligne par envoi : elle le réserve (jamais deux fois le même) et sert de preuve.
create table envois_suite (
  id uuid primary key default gen_random_uuid(),
  dossier_id uuid not null references dossiers on delete cascade,
  cle text not null,                                        -- ex. fin:entreprise, fin:stagiaire:<id>, facture:client
  statut text not null default 'envoi' check (statut in ('envoi', 'envoye', 'erreur', 'fait')),  -- « fait » : une personne s'en est chargée
  nom text,
  destinataire text,
  sujet text,
  texte text,
  pieces text[] not null default '{}',
  essais int not null default 1,
  erreur text,
  quand timestamptz not null default now(),
  unique (dossier_id, cle)
);

-- Facture en PDF, à qui elle est destinée dans le dossier (client, opco, solde) et quand elle est partie
alter table factures add column cle text;
alter table factures add column fichier text;
alter table factures add column echeance date;
alter table factures add column envoyee_le timestamptz;
create unique index factures_dossier_cle on factures (dossier_id, cle) where cle is not null and statut <> 'annulee';

-- Listes propres au document (stagiaires évalués ensemble) et enchaînement qui l'a créé
alter table documents_qualiopi add column donnees jsonb not null default '{}';

-- Direction et gestion seulement.
do $$
declare t text;
begin
  foreach t in array array['suites', 'envois_suite']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "direction gestion" on %I for all to authenticated using (mon_role() in (''direction'',''gestion'')) with check (mon_role() in (''direction'',''gestion''))', t);
  end loop;
end $$;
create policy "factures reservees" on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'documents' or name not like 'factures/%' or mon_role() in ('direction', 'gestion'))
  with check (bucket_id <> 'documents' or name not like 'factures/%' or mon_role() in ('direction', 'gestion'));

commit;
