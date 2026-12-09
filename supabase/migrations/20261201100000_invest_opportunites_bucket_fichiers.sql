-- ============================================================================
-- Opportunités investisseurs — tâche 13b : le bucket « invest-opportunites »
-- accepte aussi les fichiers des supports diffusables (PDF, PNG, texte).
--
-- Décision de Matthieu (01/12/2026) : conserver les FICHIERS des supports
-- diffusables, pas seulement leur trace au registre.
--
-- CHANGEMENT (une seule ligne de storage.buckets, id = 'invest-opportunites')
--   AVANT : file_size_limit      = 5242880  (5 Mo)
--           allowed_mime_types   = {image/jpeg}
--   APRÈS : file_size_limit      = 15728640 (15 Mo)
--           allowed_mime_types   = {image/jpeg, image/png, application/pdf, text/plain}
--   Le JPEG reste accepté (photos). La limite est unique pour tout le bucket :
--   passer à 15 Mo (PDF) lève aussi le plafond des photos ; elles restent
--   redimensionnées par l'application avant dépôt (côté le plus long 2000 px).
--   Le bucket reste PRIVÉ (public = false, non modifié).
--
-- AUCUNE policy créée, modifiée ou supprimée. Aucune table touchée. Aucune
-- fonction. Garde-fou : si les valeurs actuelles ne sont pas exactement les
-- valeurs « avant » ci-dessus, la migration s'arrête sans rien changer.
--
-- Chemins déposés : invest-opportunites/{opportunite_id}/supports/{support_id}.{pdf|png|txt}
--
-- RETOUR ARRIÈRE : sql/202611_invest_opportunites_bucket_fichiers_rollback.sql
-- VÉRIFICATION  : select id, allowed_mime_types, file_size_limit from storage.buckets where id = 'invest-opportunites';
-- ============================================================================

do $do$
declare v_limite bigint; v_types text[]; v_public boolean;
begin
  select file_size_limit, allowed_mime_types, public into v_limite, v_types, v_public
    from storage.buckets where id = 'invest-opportunites';
  if not found then
    raise exception 'Bucket invest-opportunites absent : migration arrêtée, rien modifié.';
  end if;
  if v_public is distinct from false or v_limite is distinct from 5242880 or v_types is distinct from array['image/jpeg'] then
    raise exception 'Le bucket invest-opportunites n''a pas la configuration attendue (privé, 5 Mo, JPEG seul) : migration arrêtée, rien modifié.';
  end if;
end
$do$;

update storage.buckets
   set file_size_limit = 15728640,
       allowed_mime_types = array['image/jpeg', 'image/png', 'application/pdf', 'text/plain']
 where id = 'invest-opportunites';
