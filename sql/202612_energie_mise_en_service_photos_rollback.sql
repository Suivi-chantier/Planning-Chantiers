-- Retour arrière de supabase/migrations/20261217230000_energie_mise_en_service_photos.sql
-- (Pôle Énergie, tâche 2.1). Retire le déclencheur, la fonction et la colonne
-- photos ajoutés. Les fichiers déposés dans securite-preuves restent (aucune
-- suppression possible dans ce bucket).
-- ATTENTION : refusé tant qu'une fiche signée porte des photos : retirer la
-- colonne effacerait leurs références (elles restent dans contenu_signe, mais
-- la colonne est la trace de saisie) ; il faudrait d'abord les sauvegarder
-- dans une table datée.
do $$
begin
  if exists (select 1 from public.chantier_mises_en_service_clim where statut = 'signee' and photos <> '[]'::jsonb) then
    raise exception 'Retour arrière refusé : des fiches signées portent des photos (sauvegarder d''abord)';
  end if;
end $$;
drop trigger if exists chantier_mises_en_service_clim_photos_signature on public.chantier_mises_en_service_clim;
drop function if exists public.mise_en_service_clim_photos_signature();
alter table public.chantier_mises_en_service_clim drop column if exists photos;
