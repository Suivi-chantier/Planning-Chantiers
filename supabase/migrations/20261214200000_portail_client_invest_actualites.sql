-- ============================================================================
-- Portail client Invest v2 — tâche 17 : rubrique « Actualités immobilières »
-- dans l'espace client (/espace-client). Projet :
-- docs/projets/portail-client-invest.md ; règles : skills portail-client et
-- quotidien-immobilier.
--
-- MODIFICATION DES DROITS (nouvelle ouverture au client) : arrêt obligatoire,
-- accord de Matthieu requis AVANT application.
--
-- CHANGEMENT (purement additif : une fonction ; aucune table, aucune vue,
-- aucune donnée lue en écriture, modifiée ni supprimée ; aucun réglage écrit)
--
--   public.portail_actualites(p_apercu boolean default false) → jsonb
--     SECURITY DEFINER (les articles portent la règle RESTRICTIVE
--     profero_collaborateurs_seulement : un client ne peut pas les lire
--     directement), STABLE (lecture seule : PostgreSQL refuse toute écriture
--     dans une fonction STABLE), search_path vide, noms qualifiés.
--     N'écrit JAMAIS, et en particulier jamais dans invest_dossier_etapes.
--
--     Qui peut l'appeler (contrôle AVANT toute lecture) :
--       - un client du portail connecté (portail_client_id() non nul) ;
--       - un administrateur collaborateur actif, avec p_apercu = true : aperçu
--         « Voir comme le client » du bureau (lecture seule).
--       Tout autre appelant : refus (42501). Exécutable par authenticated
--       seulement (révoquée pour public et anon).
--
--     Interrupteur (fermé par défaut, même logique que portail_recap_hebdo et
--     relance_quotidienne_clients) : planning_config « portail_actualites_clients ».
--     La rubrique n'est servie aux clients que si sa valeur vaut exactement
--     un objet dont "visible_clients" est true : {"visible_clients": true}.
--     Ligne absente (cas actuel : cette migration n'en écrit AUCUNE), valeur
--     illisible ou toute autre valeur : FERMÉ.
--       - fermé, client : renvoie {"visible": false} et rien d'autre (aucun
--         article, aucun compte) ; l'écran n'affiche alors rien de la rubrique.
--       - fermé, administrateur en aperçu : renvoie les articles, marqués
--         "ouvert_aux_clients": false (bandeau « pas encore visible des clients »).
--       - ouvert : renvoie les articles, "ouvert_aux_clients": true.
--
--     Articles servis : UNIQUEMENT statut = 'valide' (jamais un brouillon ni
--     un refusé), les 20 plus récents (édition puis date de validation).
--     Colonnes publiables listées une par une (jamais select *) :
--       id, edition, sujet, titre, chapo, corps, impact, mention, decide_le,
--       statut, sources (chaque source réduite à nom, lien, date_publication).
--     JAMAIS : decide_par_email, motif_refus, alertes, element_ids,
--     rubriques, valideur_requis, redaction_id, cree_le. Ni la presse, ni les
--     éléments bruts de la collecte (invest_quotidien_elements non lue).
--
-- RETOUR ARRIÈRE : sql/202612_portail_client_invest_actualites_rollback.sql
-- VÉRIFICATION  : node scripts/verif-portail-actualites.mjs
-- ============================================================================

create or replace function public.portail_actualites(p_apercu boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_client  uuid;
  v_apercu  boolean;
  v_reglage jsonb;
  v_ouvert  boolean;
begin
  -- 1. Contrôle AVANT toute lecture : client du portail, ou administrateur en aperçu.
  v_client := public.portail_client_id();
  v_apercu := coalesce(p_apercu, false)
          and coalesce(public.is_admin(), false)
          and coalesce(public.est_collaborateur_actif(), false);
  if v_client is null and not v_apercu then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  -- 2. Interrupteur : fermé sauf {"visible_clients": true} exactement.
  select c.value into v_reglage from public.planning_config c where c.key = 'portail_actualites_clients';
  v_ouvert := coalesce(jsonb_typeof(v_reglage) = 'object' and (v_reglage -> 'visible_clients') = 'true'::jsonb, false);
  if not v_ouvert and not v_apercu then
    return jsonb_build_object('visible', false);
  end if;

  -- 3. Articles validés seulement, colonnes publiables seulement.
  return jsonb_build_object(
    'visible', true,
    'ouvert_aux_clients', v_ouvert,
    'apercu', v_apercu,
    'articles', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', x.id, 'edition', x.edition, 'sujet', x.sujet, 'titre', x.titre, 'chapo', x.chapo,
               'corps', x.corps, 'impact', x.impact, 'mention', x.mention, 'decide_le', x.decide_le,
               'statut', x.statut, 'sources', x.sources)
             order by x.edition desc, x.decide_le desc)
      from (
        select a.id, a.edition, a.sujet, a.titre, a.chapo, a.corps, a.impact, a.mention, a.decide_le, a.statut,
               (select coalesce(jsonb_agg(jsonb_build_object(
                         'nom', s.v ->> 'nom', 'lien', s.v ->> 'lien', 'date_publication', s.v ->> 'date_publication')), '[]'::jsonb)
                  from jsonb_array_elements(case when jsonb_typeof(a.sources) = 'array' then a.sources else '[]'::jsonb end) as s(v)
                 where jsonb_typeof(s.v) = 'object') as sources
        from public.invest_quotidien_articles a
        where a.statut = 'valide'
        order by a.edition desc, a.decide_le desc
        limit 20
      ) x
    ), '[]'::jsonb)
  );
end;
$$;

comment on function public.portail_actualites(boolean) is
  'Espace client (tâche 17) : articles du quotidien immobilier au statut « valide » seulement, colonnes publiables seulement. Servis à un client du portail uniquement si planning_config « portail_actualites_clients » vaut {"visible_clients": true} (absent = fermé) ; aperçu pour un administrateur (p_apercu). Lecture seule (STABLE), n''écrit jamais.';
revoke all on function public.portail_actualites(boolean) from public, anon;
grant execute on function public.portail_actualites(boolean) to authenticated;
