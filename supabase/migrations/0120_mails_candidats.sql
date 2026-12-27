-- Mails aux candidats d'une session : candidature, inscription, convocation, questionnaires, examen.
-- À exécuter une fois dans Supabase (SQL Editor), avant de déployer le code. N'efface aucune donnée existante.
begin;

alter table sessions add column mails jsonb not null default '{}';           -- réglages du parcours, voir src/lib/qualiopi/calendrier.ts
alter table sessions add column mails_verrou timestamptz;                    -- un seul passage à la fois
alter table sessions add column examen_alerte date;                          -- date d'examen pour laquelle l'équipe a déjà été prévenue
create index on sessions ((mails->>'actif')) where mails->>'actif' = 'true';

-- rappel des pièces qui manquent à un candidat
alter table session_apprenants add column pieces_relances int not null default 0;
alter table session_apprenants add column pieces_relance_le timestamptz;

commit;
