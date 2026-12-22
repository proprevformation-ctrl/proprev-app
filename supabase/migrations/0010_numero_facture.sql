-- Le prochain numéro tient compte de FA-2026-062 comme de FA-2026-0062.
-- L'ancienne version ignorait les numéros à 4 chiffres et pouvait réattribuer un numéro déjà utilisé.
create or replace function prochain_numero_facture() returns text
language sql stable set search_path = public as $$
  select 'FA-' || to_char(current_date, 'YYYY') || '-' ||
    lpad((coalesce(max(substring(numero from 9)::int), 0) + 1)::text, 3, '0')
  from factures where numero ~ ('^FA-' || to_char(current_date, 'YYYY') || '-[0-9]{3,6}$')
$$;
