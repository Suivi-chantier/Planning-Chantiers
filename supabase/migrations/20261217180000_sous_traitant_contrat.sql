-- ============================================================================
-- Espace sous-traitant, suite — tâche 4 : le sous-traitant ouvre le CONTRAT DE
-- SOUS-TRAITANCE de son chantier (docs/projets/espace-sous-traitant-suite.md).
--
-- CHANGEMENT DE DROITS (arrêt obligatoire) : à appliquer seulement après
-- l'accord de François. Numéro provisoire (préparé le 17/12/2026).
--
-- CE QUI EST CRÉÉ (et rien d'autre)
--   public.sous_traitant_contrat_chantier(p_chantier_id text) → jsonb
--   Fonction SECURITY DEFINER, LECTURE SEULE (stable), search_path vide.
--     1. Identité en tête : public.sous_traitant_fournisseur_id() (compte
--        sous-traitant actif, fiche toujours marquée sous-traitant, ni
--        collaborateur ni client du portail). Sinon : erreur 42501.
--     2. Le chantier doit être LE SIEN : sous_traitant_id = sa fiche ET
--        mode_execution = 'sous_traite'. Sinon : null (il n'existe pas pour lui).
--     3. Lit UNE seule clé de chantiers.donnees : « contrat_sous_traitance »
--        (fiche écrite par le bureau, bloc Exécution). Jamais la clé du devis
--        du sous-traitant (« devis_sous_traitant »), aucun prix, aucun montant.
--     4. Le chemin n'est rendu que s'il est DANS le dossier du contrat de CE
--        chantier : « sous-traitance-contrat/<chantier>/<nom de fichier> »,
--        sans sous-dossier, nom de fichier limité à [A-Za-z0-9._-]. Sinon
--        « à vérifier par Profero » (un chemin glissé à la main vers le devis
--        ou un autre fichier n'est jamais rendu).
--   Réponse : { disponible, etat, nom, depose_le, chemin } — etat = ok |
--   absent | a_verifier_par_profero.
--
-- CE QUI NE CHANGE PAS
--   Aucune table, aucune colonne, aucune policy, aucun bucket, aucune règle
--   Storage. Le bucket chantier-documents reste fermé au sous-traitant
--   (policy restrictive profero_collaborateurs_seulement) : il n'obtient le
--   fichier que par une adresse signée de 5 minutes, fabriquée par la fonction
--   serveur sous-traitant-depot (action « contrat_url ») APRÈS que cette
--   fonction, appelée avec SON jeton, a rendu le chemin. Les autres fonctions
--   de l'espace (dont sous_traitant_chantier) ne sont pas redéfinies.
--   Aucune écriture, rien dans invest_dossier_etapes.
--
-- DROITS : exécution retirée à public et anon ; accordée à authenticated
-- (le contrôle d'identité fait le reste : un collaborateur ou un client
-- Invest reçoit 42501).
--
-- RETOUR ARRIÈRE : sql/202612_sous_traitant_contrat_rollback.sql
-- VÉRIFICATION  : node scripts/verif-contrat-sous-traitance.mjs
-- ============================================================================

create or replace function public.sous_traitant_contrat_chantier(p_chantier_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_f uuid := public.sous_traitant_fournisseur_id();
  v_fiche jsonb;
  v_dossier text;
  v_chemin text;
  v_fichier text;
begin
  if v_f is null then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  select case when jsonb_typeof(c.donnees -> 'contrat_sous_traitance') = 'object'
              then c.donnees -> 'contrat_sous_traitance' end,
         'sous-traitance-contrat/' || regexp_replace(c.id, '[^A-Za-z0-9_-]+', '_', 'g') || '/'
    into v_fiche, v_dossier
  from public.chantiers c
  where c.id = p_chantier_id
    and c.sous_traitant_id = v_f
    and c.mode_execution = 'sous_traite';
  if not found then
    return null;                                               -- pas le sien : il n'existe pas pour lui
  end if;

  v_chemin := nullif(btrim(v_fiche ->> 'chemin'), '');
  if v_chemin is null then
    return jsonb_build_object('disponible', false, 'etat', 'absent');
  end if;

  v_fichier := substr(v_chemin, char_length(v_dossier) + 1);
  if left(v_chemin, char_length(v_dossier)) <> v_dossier
     or char_length(v_chemin) > 300
     or v_fichier !~ '^[A-Za-z0-9._-]+$'
     or v_fichier ~ '^[.]+$' then
    return jsonb_build_object('disponible', false, 'etat', 'a_verifier_par_profero');
  end if;

  return jsonb_build_object(
    'disponible', true,
    'etat', 'ok',
    'chemin', v_chemin,
    'nom', left(coalesce(nullif(btrim(v_fiche ->> 'nom'), ''), 'contrat.pdf'), 200),
    'depose_le', left(nullif(btrim(v_fiche ->> 'depose_le'), ''), 40));
end;
$$;

revoke all on function public.sous_traitant_contrat_chantier(text) from public, anon;
grant execute on function public.sous_traitant_contrat_chantier(text) to authenticated;

comment on function public.sous_traitant_contrat_chantier(text) is
  'Espace sous-traitant : chemin du contrat de sous-traitance de SON chantier (dossier sous-traitance-contrat/<chantier>/ seulement). Lecture seule, erreur 42501 si l''appelant n''est pas un sous-traitant actif.';
