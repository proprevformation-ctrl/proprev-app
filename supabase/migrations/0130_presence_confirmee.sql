-- Présence confirmée par le formateur : un élève compte comme présent s'il a signé ET si le formateur a confirmé son nom.
-- À exécuter une fois dans Supabase (SQL Editor), avant de déployer le code qui l'utilise. N'efface et ne modifie aucune donnée existante.
begin;

alter table emargements add column confirme_le timestamptz;
alter table emargements add column confirme_par text;               -- nom du formateur
alter table emargements add constraint emargement_confirmation check (
  (confirme_le is null) = (confirme_par is null) and (confirme_le is null or apprenant_id is not null)
);

-- Une signature ne se modifie pas. Avant la clôture seulement : elle s'annule avec un motif, ou le formateur confirme la présence (ou revient dessus).
create or replace function proteger_emargement() returns trigger language plpgsql security definer set search_path = public as $$
declare close_le timestamptz;
begin
  if tg_op = 'DELETE' then raise exception 'Un émargement ne se supprime pas.'; end if;
  select cloturee_le into close_le from seances where id = new.seance_id for share;
  if close_le is not null then raise exception 'La séance est clôturée.'; end if;
  if tg_op = 'INSERT' and new.confirme_le is not null then raise exception 'La présence se confirme après la signature.'; end if;
  if tg_op = 'UPDATE' then
    if old.annule_le is not null then raise exception 'Cet émargement est annulé.'; end if;
    if new.annule_le is null then
      if (to_jsonb(new) - 'confirme_le' - 'confirme_par') is distinct from (to_jsonb(old) - 'confirme_le' - 'confirme_par')
      then raise exception 'Seule la confirmation de présence peut changer.'; end if;
    elsif new.annule_motif is null
       or (to_jsonb(new) - 'annule_le' - 'annule_par' - 'annule_motif') is distinct from (to_jsonb(old) - 'annule_le' - 'annule_par' - 'annule_motif')
    then raise exception 'Seule l''annulation motivée d''un émargement est possible.'; end if;
  end if;
  return new;
end $$;

commit;
