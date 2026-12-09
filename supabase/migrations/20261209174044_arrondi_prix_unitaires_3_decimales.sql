-- ============================================================================
-- Arrondi au centime de 3 prix unitaires (Sablé Île), demandé par François le 09/12/2026.
-- Les frais de déplacement répartis (ex. 336,895 €) avaient laissé 3 prix à
-- 3 décimales (E-003 lot 02 : 10049.495 ; E-003 lot 06 : 10074.285 ;
-- E-002 lot 06 reprise T2 : 8236.665). ProGBat n'accepte que des prix au
-- centime : le devis du lot 02 était bloqué par un écart de 0,01 €.
-- Sauvegarde : sauvegarde_20261209_prix_unitaires_3_decimales.
-- Retour arrière :
--   update public.profero_ouvrages_selectionnes o set prix_unitaire = s.prix_unitaire, updated_at = s.updated_at
--   from public.sauvegarde_20261209_prix_unitaires_3_decimales s where s.id = o.id;
-- ============================================================================
create table public.sauvegarde_20261209_prix_unitaires_3_decimales (
  like public.profero_ouvrages_selectionnes,
  sauvegarde_le timestamptz not null default now()
);
alter table public.sauvegarde_20261209_prix_unitaires_3_decimales enable row level security;
create policy profero_collaborateurs_seulement on public.sauvegarde_20261209_prix_unitaires_3_decimales
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
revoke all on table public.sauvegarde_20261209_prix_unitaires_3_decimales from anon, authenticated;

do $do$
declare n integer;
begin
  insert into public.sauvegarde_20261209_prix_unitaires_3_decimales
  select o.*, now() from public.profero_ouvrages_selectionnes o
  where o.id in ('99c93124-d53f-4b0c-b5a3-e89411c8c4d6','f0994630-4008-4aeb-afde-f73029e0cd1c','ba8377f0-513d-4062-a4a4-36333cf66788')
    and o.prix_unitaire * 100 <> round(o.prix_unitaire * 100);
  get diagnostics n = row_count;
  if n <> 3 then raise exception 'Sauvegarde : % lignes au lieu de 3, rien n''est modifié', n; end if;

  update public.profero_ouvrages_selectionnes o set prix_unitaire = round(o.prix_unitaire, 2), updated_at = now()
  from public.sauvegarde_20261209_prix_unitaires_3_decimales s where s.id = o.id;
  get diagnostics n = row_count;
  if n <> 3 then raise exception 'Mise à jour : % lignes au lieu de 3, rien n''est modifié', n; end if;
end
$do$;
