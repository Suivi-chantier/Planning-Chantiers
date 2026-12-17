-- ============================================================================
-- Pôle Énergie, tâche 2.1 — 4 photos obligatoires avant la signature de la
-- fiche de mise en service clim (docs/projets/pole-energie.md).
--
-- Contrôle bloquant du plan de François : « Fiche de mise en service
-- incomplète : valeur et durée du tirage au vide, pression azote, kg chargés
-- et 4 photos obligatoires avant clôture. »
--
-- Purement additive, sur la seule table public.chantier_mises_en_service_clim :
--   1. colonne nouvelle photos (jsonb, liste, '[]' par défaut) : références
--      des photos (emplacement, chemin, nom, date du fichier, date de dépôt).
--      Les FICHIERS sont dans le bucket privé EXISTANT « securite-preuves »,
--      sous mises-en-service-clim/{fiche_id}/, sans aucune règle Storage
--      nouvelle ni modifiée : ses règles actuelles (dépôt et lecture pour le
--      bureau, aucune modification ni suppression, rien pour les ouvriers
--      hors des dossiers de la fiche sécurité, rien pour les comptes sans
--      fiche collaborateur ni pour le portail client) s'appliquent telles
--      quelles ;
--   2. déclencheur NOUVEAU, ordinaire (plpgsql, search_path vide, PAS
--      SECURITY DEFINER), qui n'agit qu'au passage brouillon → signée :
--        - les photos du contenu figé (contenu_signe->'photos') doivent être
--          celles de la ligne (elles entrent dans l'empreinte) ;
--        - les 4 emplacements obligatoires doivent avoir une photo rangée
--          dans le dossier de la fiche.
--
-- Rien d'existant n'est modifié : ni le déclencheur de verrou
-- (mise_en_service_clim_verrou, qui compare déjà toutes les colonnes de la
-- ligne au moment de la signature, photos comprises, et refuse toute
-- modification d'une fiche signée), ni les contraintes, droits (grant) ou
-- règles d'accès (policy). Aucune donnée réécrite (0 fiche le 17/12/2026,
-- vérifié avant application). Les droits existants de la table
-- (authenticated : lecture, ajout, modification) couvrent la colonne ajoutée.
-- Retour arrière : sql/202612_energie_mise_en_service_photos_rollback.sql
-- ============================================================================

-- 1. Colonne
alter table public.chantier_mises_en_service_clim
  add column photos jsonb not null default '[]'::jsonb
    constraint chantier_mises_en_service_clim_photos_forme
      check (jsonb_typeof(photos) = 'array' and jsonb_array_length(photos) <= 20);

-- 2. Photos obligatoires à la signature (fonction ordinaire, PAS SECURITY DEFINER)
create function public.mise_en_service_clim_photos_signature()
returns trigger language plpgsql set search_path = '' as $$
declare
  manquantes text[];
begin
  if old.statut = 'brouillon' and new.statut = 'signee' then
    if new.contenu_signe->'photos' is distinct from new.photos then
      raise exception 'Signature refusée : les photos du contenu signé ne correspondent pas à la fiche enregistrée';
    end if;
    select array_agg(e) into manquantes
      from unnest(array['unite_exterieure', 'unites_interieures', 'tirage_vide', 'plaque_etiquette']) as e
     where not exists (
       select 1 from jsonb_array_elements(new.photos) as p
        where p->>'emplacement' = e
          and starts_with(coalesce(p->>'path', ''), 'mises-en-service-clim/' || new.id::text || '/'));
    if manquantes is not null then
      raise exception 'Signature refusée : photo obligatoire manquante (%)', array_to_string(manquantes, ', ');
    end if;
  end if;
  return new;
end $$;

create trigger chantier_mises_en_service_clim_photos_signature
  before update on public.chantier_mises_en_service_clim
  for each row execute function public.mise_en_service_clim_photos_signature();

comment on column public.chantier_mises_en_service_clim.photos is
  'Pôle Énergie : références des 4 photos obligatoires (fichiers rangés dans securite-preuves, sous mises-en-service-clim/{id}/).';
