-- ============================================================================
-- Portail client Invest v2 — tâche 9b : photos (liens temporaires) et mémorandum
-- FIGÉ de la version validée, dans la fiche de proposition de l'espace client.
-- Projet : docs/projets/portail-client-invest.md (arrêt obligatoire : nouvelle
-- table, nouvelles fonctions SECURITY DEFINER, nouvelle ouverture au client ;
-- à montrer à Matthieu avant application).
--
-- MÉMORANDUM — CHOIX (règle « même chiffre = même service »)
--   Le mémorandum n'est pas un fichier : le bureau le fabrique à la demande
--   (src/Invest/opportunites/supports/memorandum.mjs, à partir de
--   construireDonneesMemorandum). Il est FIGÉ une fois par version validée, au
--   moment de l'envoi, par le navigateur du collaborateur, avec CE MÊME module :
--   src/Invest/opportunites/memorandumClient.mjs ne fait que retirer les champs
--   internes (liste blanche). La base ne fabrique AUCUN chiffre : elle VÉRIFIE
--   le contenu reçu, ligne par ligne, contre la version validée (immuable,
--   déclencheur invest_opportunite_versions_figee) :
--     - clés exactes (rien de plus, rien de moins), libellés exacts ;
--     - chaque chiffre : même valeur que le calcul figé dans la version
--       (écart toléré : l'arrondi de l'affichage), même nature, « à confirmer »
--       exactement quand le calcul n'a pas de valeur publiable ;
--     - textes (environnement, programme, hypothèses, accompagnement) : ceux
--       figés dans la présentation de la version validée ; risques : ceux de
--       l'opportunité, et ceux figés à la validation quand la fiche les montrait ;
--     - jamais de ligne « honoraires », de référence interne (OPP-…, PFI-…), de
--       coordonnées du support, de photo, d'adresse, de vendeur, d'agence,
--       d'annonce ni de prix d'acquisition (le contenu n'a tout simplement pas
--       ces clés ; les libellés sont fixés).
--   Un collaborateur ne peut donc pas injecter un texte ou un chiffre au client.
--   Les champs communs à la fiche (titre, accroche, description, points forts,
--   chiffres clés, mentions, ville, secteur, validité) ne sont PAS recopiés :
--   le portail les lit dans portail_propositions (tâche 9a), comme la carte.
--   L'adresse exacte n'est jamais dans le mémorandum figé : le portail reprend
--   celle de portail_propositions, qui ne la donne que sous mission signée.
--
-- PHOTOS
--   Mêmes photos que la page publique /o/:jeton : les chemins figés dans
--   donnees_publiques.photos de la version validée envoyée (choix et ordre du
--   consultant), au plus 20, chemin « {opportunité}/{uuid}.jpg » de CETTE
--   opportunité seulement (cheminsPhotosPubliques, pagePublique.mjs). En plus,
--   la base exige le point de checklist « Aucune photo ne permet de retrouver
--   l'adresse » (photos_sans_adresse) coché dans la version : une version
--   validée sans ce point (avant le 09/12/2026) ne sert aucune photo.
--   Aucune vue n'expose un chemin : la fonction Edge portail-proposition-photos
--   demande d'abord à portail_photos_proposition (jeton de l'appelant) si
--   l'appelant y a droit, puis seulement lit les chemins (clé de service,
--   invest_envoi_photos_chemins) et renvoie des liens signés de 30 minutes.
--
-- CHANGEMENT (purement additif : aucune table, colonne, policy ni donnée
-- existante modifiée ; seule la fonction d'aperçu est redéfinie)
--   1. Table public.invest_opportunite_memorandums (une ligne par version
--      validée) : policy RESTRICTIVE profero_collaborateurs_seulement, lecture
--      bureau (Opportunités ou CRM), AUCUNE policy d'écriture, contenu figé
--      (déclencheur : aucune modification).
--   2. Fonctions de contrôle (sans SECURITY DEFINER, non exécutables par les
--      utilisateurs) : invest_memo_* et invest_memorandum_controle.
--   3. public.invest_figer_memorandum(version, contenu) — SECURITY DEFINER,
--      search_path vide : collaborateur avec Opportunités ET CRM ; version
--      validée, contenu figé public sans alerte, déjà envoyée à un client ;
--      contenu conforme (point ci-dessus). Une seule fois par version (un
--      second appel identique ne fait rien). Écrit le mémorandum et un
--      événement au journal de l'opportunité. Jamais invest_dossier_etapes.
--   4. public.invest_envoi_photos_chemins(envoi) — clé de service seulement.
--   5. public.portail_photos_proposition(envoi) — SECURITY DEFINER, search_path
--      vide, STABLE : le client propriétaire de l'envoi actif, ou un
--      administrateur (aperçu) ; sinon refus. Rend un NOMBRE de photos, jamais
--      un chemin.
--   6. public.portail_memorandums — vue client (security_barrier), filtrée sur
--      portail_client_id(), envois actifs : envoi_id, version_numero,
--      date_version, contenu (reconstruit clé par clé).
--   7. public.portail_apercu_client — définition en service (version
--      20261210104716, pg_get_functiondef), plus la clé « memorandums ».
--
-- RETOUR ARRIÈRE : sql/202612_portail_client_invest_photos_memorandum_rollback.sql
-- VÉRIFICATION  : node scripts/verif-portail-photos-memorandum.mjs
--                 node scripts/verif-portail-apercu.mjs
-- ============================================================================

-- 1. Table des mémorandums figés --------------------------------------------------------------
create table public.invest_opportunite_memorandums (
  version_id  uuid primary key references public.invest_opportunite_versions(id) on delete restrict,
  contenu     jsonb not null,
  fige_le     timestamptz not null default now(),
  fige_par    uuid references public.utilisateurs(id) on delete set null,
  constraint invest_opportunite_memorandums_objet check (jsonb_typeof(contenu) = 'object')
);
comment on table public.invest_opportunite_memorandums is
  'Mémorandum d''investissement figé d''une version validée, présentable au client (sans honoraires, références internes, coordonnées du support, photos ni adresse). Écriture uniquement par invest_figer_memorandum, qui vérifie chaque ligne contre la version. Tâche 9b du projet portail-client-invest.';

alter table public.invest_opportunite_memorandums enable row level security;
create policy profero_collaborateurs_seulement on public.invest_opportunite_memorandums as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
create policy invest_opportunite_memorandums_lecture on public.invest_opportunite_memorandums for select to authenticated
  using ((select public.invest_peut_voir('opportunites')) or (select public.invest_peut_voir('crm')));
revoke all on public.invest_opportunite_memorandums from public, anon, authenticated;
grant select on public.invest_opportunite_memorandums to authenticated;

create function public.invest_opportunite_memorandums_fige()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Un mémorandum figé ne se modifie pas.' using errcode = '23514';
end;
$$;
create trigger invest_opportunite_memorandums_fige before update on public.invest_opportunite_memorandums
  for each row execute function public.invest_opportunite_memorandums_fige();

-- 2. Contrôle du contenu (aucune écriture, aucun SECURITY DEFINER, non exécutable par les utilisateurs) --
-- Valeur publiable d'un indicateur du calcul (même règle que valeurPubliable, indicateursPublics.mjs).
create function public.invest_memo_valeur(p_indic jsonb)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(p_indic) = 'object'
               and coalesce(p_indic ->> 'nature', '') <> 'a_confirmer'
               and not coalesce(jsonb_typeof(p_indic -> 'aConfirmer') = 'array' and jsonb_array_length(p_indic -> 'aConfirmer') > 0, false)
               and jsonb_typeof(p_indic -> 'valeur') = 'number'
              then (p_indic ->> 'valeur')::numeric end
$$;

-- Nature affichée (natureLibelle).
create function public.invest_memo_nature(p_nature text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_nature when 'reel' then 'réel' when 'estime' then 'estimé' when 'calcule' then 'calculé' end
$$;

-- Texte normalisé pour comparer deux textes (espaces et retours à la ligne).
create function public.invest_memo_norm(p_texte text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(coalesce(p_texte, ''), '[[:space:]' || chr(160) || chr(8239) || ']+', ' ', 'g'), ' ')
$$;

-- Clés d'un objet, triées.
create function public.invest_memo_cles(p_objet jsonb)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(p_objet) = 'object'
              then coalesce((select array_agg(k order by k collate "C") from jsonb_object_keys(p_objet) k), '{}') end
$$;

-- Le texte affiché correspond-il à la valeur du calcul ? Format de texteValeur (indicateursPublics.mjs) :
-- chiffres groupés par 3, virgule décimale, suffixe de l'unité ; écart toléré = l'arrondi de l'affichage.
create function public.invest_memo_texte_conforme(p_texte text, p_unite text, p_valeur numeric)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_suffixe  text;
  v_decimale boolean := false;
  v_echelle  numeric := 1;
  v_plus     boolean := false;
  v_groupe   text := '[ ' || chr(160) || chr(8239) || ']';
  v_m        text[];
  v_nombre   numeric;
  v_attendu  numeric;
begin
  if p_texte is null or p_valeur is null then return false; end if;
  case p_unite
    when 'pct' then v_suffixe := ' %'; v_decimale := true; v_echelle := 100;
    when 'pct_saisie' then v_suffixe := ' %'; v_decimale := true;
    when 'euros' then v_suffixe := ' €';
    when 'euros_mois' then v_suffixe := ' €/mois'; v_plus := true;
    when 'montant_mois' then v_suffixe := ' €/mois';
    when 'euros_m2' then v_suffixe := ' €/m²';
    when 'm2' then v_suffixe := ' m²';
    when 'nombre' then v_suffixe := '';
    when 'mois' then v_suffixe := ' mois';
    when 'ans' then v_suffixe := ' ans';
    else return false;
  end case;
  v_m := regexp_match(p_texte, '^([+-]?)([0-9]{1,3}(?:' || v_groupe || '[0-9]{3})*)' || case when v_decimale then ',([0-9])' else '()' end
                               || replace(replace(v_suffixe, '/', '\/'), '%', '\%') || '$');
  if v_m is null then return false; end if;
  v_attendu := p_valeur * v_echelle;
  -- Signe : « - » exactement pour une valeur négative ; « + » exactement pour un flux positif (cash-flow).
  if (v_m[1] = '-') <> (v_attendu < 0) then return false; end if;
  if (v_m[1] = '+') <> (v_plus and v_attendu > 0) then return false; end if;
  v_nombre := (regexp_replace(v_m[2], '[^0-9]', '', 'g') || case when v_decimale then '.' || v_m[3] else '' end)::numeric;
  if v_m[1] = '-' then v_nombre := -v_nombre; end if;
  return abs(v_nombre - v_attendu) <= (case when v_decimale then 0.05 else 0.5 end) + 0.000001;
end;
$$;

-- Une ligne { libelle, texte, nature, aConfirmer } conforme au calcul (fonctions ligne / ligneSaisie, donneesPubliques.mjs).
create function public.invest_memo_ligne_conforme(p_ligne jsonb, p_libelle text, p_indic jsonb, p_unite text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    public.invest_memo_cles(p_ligne) = array['aConfirmer', 'libelle', 'nature', 'texte']
    and jsonb_typeof(p_ligne -> 'libelle') = 'string' and p_ligne ->> 'libelle' = p_libelle
    and case when public.invest_memo_valeur(p_indic) is null
             then p_ligne -> 'aConfirmer' = 'true'::jsonb and p_ligne -> 'texte' = to_jsonb('à confirmer'::text) and p_ligne -> 'nature' = 'null'::jsonb
             else p_ligne -> 'aConfirmer' = 'false'::jsonb and jsonb_typeof(p_ligne -> 'texte') = 'string'
                  and public.invest_memo_texte_conforme(p_ligne ->> 'texte', p_unite, public.invest_memo_valeur(p_indic))
                  and p_ligne -> 'nature' = coalesce(to_jsonb(public.invest_memo_nature(p_indic ->> 'nature')), 'null'::jsonb)
        end, false)
$$;

-- Une liste de lignes conforme : même nombre, même ordre ; p_attendu = [[libellé, indicateur, unité], …].
create function public.invest_memo_liste_conforme(p_liste jsonb, p_attendu jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_typeof(p_liste) = 'array' and jsonb_typeof(p_attendu) = 'array'
    and jsonb_array_length(p_liste) = jsonb_array_length(p_attendu)
    and coalesce((select bool_and(public.invest_memo_ligne_conforme(p_liste -> (a.n::int - 1), a.x ->> 0, a.x -> 1, a.x ->> 2))
                  from jsonb_array_elements(p_attendu) with ordinality a(x, n)), true), false)
$$;

-- Liste de textes normalisés (chaînes non vides seulement), dans l'ordre.
create function public.invest_memo_textes(p_liste jsonb)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce((select array_agg(public.invest_memo_norm(t.x #>> '{}') order by t.n)
                   from jsonb_array_elements(case when jsonb_typeof(p_liste) = 'array' then p_liste else '[]'::jsonb end) with ordinality t(x, n)
                   where jsonb_typeof(t.x) = 'string' and public.invest_memo_norm(t.x #>> '{}') <> ''), '{}')
$$;

-- Contrôle complet : rend la liste des écarts (vide = conforme). Lit la version, l'opportunité ; n'écrit rien.
create function public.invest_memorandum_controle(p_version_id uuid, p_contenu jsonb)
returns text[]
language plpgsql
stable
set search_path = ''
as $$
declare
  v_version   public.invest_opportunite_versions%rowtype;
  v_opp       public.invest_opportunites%rowtype;
  d           jsonb;
  r           jsonb;
  e           jsonb;
  pres        jsonb;
  m           jsonb;
  v_cle       text;
  v_historique boolean;
  v_pb        text[] := '{}';
  v_attendu   jsonb;
  v_lots      jsonb;
  v_nature    jsonb;
  v_src       text;
  v_ligne     jsonb;
  v_lot       jsonb;
  v_connu     boolean;
  v_info      jsonb;
  i           int;
  v_defaut    constant text := 'Selon la mission qui lui est confiée, Profero Invest accompagne l''investisseur aux différentes étapes de l''opération : analyse du bien et de la stratégie, étude financière, recherche de financement, suivi des travaux, puis mise en location ou revente. Le périmètre exact de l''accompagnement, ses conditions et les honoraires sont précisés dans la lettre de mission, remise avant tout engagement. L''adresse du bien et les documents détaillés sont communiqués aux investisseurs qualifiés, après engagement de confidentialité. Aucun résultat n''est garanti.';
begin
  select * into v_version from public.invest_opportunite_versions where id = p_version_id;
  if not found then return array['version introuvable']; end if;
  if v_version.validee_le is null then return array['version non validée']; end if;
  select * into v_opp from public.invest_opportunites where id = v_version.opportunite_id;
  d := v_version.donnees;
  if jsonb_typeof(d) is distinct from 'object' then return array['calcul de la version illisible']; end if;
  pres := d -> 'presentation';
  if jsonb_typeof(pres) is distinct from 'object' or jsonb_typeof(pres -> 'modele') is distinct from 'object' then
    return array['présentation non figée dans la version validée (version trop ancienne)'];
  end if;
  r := case when jsonb_typeof(d -> 'resultat') = 'object' then d -> 'resultat' end;
  e := case when jsonb_typeof(d -> 'entrees') = 'object' then d -> 'entrees' else '{}'::jsonb end;
  -- Informations publiées (tâche 3l réseaux, informationsPubliees.mjs) figées dans la version :
  -- un bloc n'est retiré que par la valeur false ; version sans clé « informations » (validée
  -- avant la tâche 3l) : le mémorandum montre tout, comme avant.
  v_info := case when jsonb_typeof(pres -> 'informations') = 'object' then pres -> 'informations' end;

  -- Structure : clés exactes, aucune autre.
  if jsonb_typeof(p_contenu) is distinct from 'object' then return array['contenu absent']; end if;
  if octet_length(p_contenu::text) > 200000 then return array['contenu trop volumineux']; end if;
  if public.invest_memo_cles(p_contenu) is distinct from array['financement', 'logements', 'memo', 'risques'] then
    return array['clés du mémorandum non conformes'];
  end if;
  m := p_contenu -> 'memo';
  if public.invest_memo_cles(m) is distinct from array['accompagnement', 'avant_apres', 'caracteristiques', 'division', 'environnement',
       'exploitation', 'hypotheses', 'hypotheses_texte', 'marge', 'patrimoine', 'programme'] then
    return array['clés des pages du mémorandum non conformes'];
  end if;

  v_cle := coalesce(nullif(v_opp.strategie, ''), nullif(d ->> 'strategie', ''), '');
  -- Règles des supports (reglesActuelles, presentation.mjs) : version validée avant le 09/12/2026 = « Lots créés ».
  v_historique := not coalesce(case when jsonb_typeof(pres -> 'regles_supports') in ('number', 'string')
                                     and btrim(pres ->> 'regles_supports') ~ '^-?[0-9]+(\.[0-9]+)?$'
                                    then btrim(pres ->> 'regles_supports')::numeric >= 2 end, false);

  -- Chiffres : chaque ligne contre le calcul figé de la version.
  if not public.invest_memo_liste_conforme(m -> 'caracteristiques', jsonb_build_array(
       jsonb_build_array('Nombre de logements', d #> '{bien,nb_lots}', 'nombre'),
       jsonb_build_array('Surface', d #> '{bien,surface}', 'm2'))) then
    v_pb := v_pb || 'caractéristiques'::text;
  end if;

  v_attendu := jsonb_build_array(
    jsonb_build_array('Nombre de logements', r #> '{division,lotsExistants}', r #> '{division,lotsProjetes}', 'nombre'),
    jsonb_build_array('Surface', r #> '{division,surfaceExistante}', r #> '{division,surfaceProjetee}', 'm2'));
  if jsonb_typeof(m -> 'avant_apres') is distinct from 'array' or jsonb_array_length(m -> 'avant_apres') <> 2
     or exists (select 1 from jsonb_array_elements(v_attendu) with ordinality a(x, n)
                where not coalesce(public.invest_memo_cles(m -> 'avant_apres' -> (a.n::int - 1)) = array['apres', 'avant', 'libelle']
                  and (m -> 'avant_apres' -> (a.n::int - 1)) -> 'libelle' = a.x -> 0
                  and public.invest_memo_ligne_conforme((m -> 'avant_apres' -> (a.n::int - 1)) -> 'avant', '', a.x -> 1, a.x ->> 3)
                  and public.invest_memo_ligne_conforme((m -> 'avant_apres' -> (a.n::int - 1)) -> 'apres', '', a.x -> 2, a.x ->> 3), false)) then
    v_pb := v_pb || 'lots avant / après'::text;
  end if;

  if not public.invest_memo_liste_conforme(m -> 'exploitation', case when v_cle = 'achat_revente' then '[]'::jsonb else jsonb_build_array(
       jsonb_build_array('Loyers annuels (hors vacance)', r #> '{exploitation,loyersAnnuels}', 'euros'),
       jsonb_build_array('Vacance locative estimée', r #> '{exploitation,vacance}', 'euros'),
       jsonb_build_array('Charges annuelles', r #> '{exploitation,chargesAnnuelles}', 'euros'),
       jsonb_build_array('Revenu net annuel avant financement', r #> '{exploitation,revenuNetAnnuel}', 'euros'),
       jsonb_build_array('Rentabilité brute', r #> '{exploitation,rentabiliteBrute}', 'pct'),
       jsonb_build_array('Rentabilité nette avant financement et fiscalité', r #> '{exploitation,rentabiliteNette}', 'pct'),
       jsonb_build_array('Cash-flow mensuel avant fiscalité', r #> '{financement,cashflowMensuel}', 'euros_mois')) end) then
    v_pb := v_pb || 'exploitation locative'::text;
  end if;

  if not public.invest_memo_liste_conforme(m -> 'marge', case when v_cle <> 'achat_revente' then '[]'::jsonb else jsonb_build_array(
       jsonb_build_array('Prix de revente estimé', r #> '{achatRevente,prixRevente}', 'euros'),
       jsonb_build_array('Coût de revient', r #> '{achatRevente,coutRevient}', 'euros'),
       jsonb_build_array('Marge prévisionnelle', r #> '{achatRevente,margePrevisionnelle}', 'euros'),
       jsonb_build_array('Marge en % du coût de revient', r #> '{achatRevente,margePct}', 'pct'),
       jsonb_build_array('Capitaux mobilisés', r #> '{achatRevente,capitauxMobilises}', 'euros'),
       jsonb_build_array('Durée estimée de l''opération', r #> '{achatRevente,dureeMois}', 'mois')) end) then
    v_pb := v_pb || 'marge de l''opération'::text;
  end if;

  if not public.invest_memo_liste_conforme(m -> 'division', case when v_cle <> 'division' then '[]'::jsonb else jsonb_build_array(
       case when v_historique then jsonb_build_array('Lots créés', r #> '{division,lotsCrees}', 'nombre')
            else jsonb_build_array('Logements après travaux', r #> '{division,lotsProjetes}', 'nombre') end,
       jsonb_build_array('Valeur finale estimée', r #> '{division,valeurFinale}', 'euros'),
       jsonb_build_array('Création de valeur estimée', r #> '{division,creationValeur}', 'euros')) end) then
    v_pb := v_pb || 'division'::text;
  end if;

  if not public.invest_memo_liste_conforme(m -> 'patrimoine', jsonb_build_array(
       jsonb_build_array('Investissement global au m²', r #> '{patrimonial,prixM2}', 'euros_m2'),
       jsonb_build_array('Valeur patrimoniale estimée', r #> '{patrimonial,valeurPatrimoniale}', 'euros'),
       jsonb_build_array('Potentiel de valorisation estimé', r #> '{patrimonial,potentielValorisation}', 'euros'))) then
    v_pb := v_pb || 'analyse patrimoniale'::text;
  end if;

  if not public.invest_memo_liste_conforme(m -> 'hypotheses', jsonb_build_array(
       jsonb_build_array('Taux d''emprunt', e -> 'tauxEmprunt', 'pct_saisie'),
       jsonb_build_array('Durée d''emprunt', e -> 'dureeAnnees', 'ans'),
       jsonb_build_array('Vacance locative', e -> 'vacancePct', 'pct_saisie'),
       jsonb_build_array('Assurance emprunteur', e -> 'assuranceEmprunteurPct', 'pct_saisie'))) then
    v_pb := v_pb || 'hypothèses'::text;
  end if;

  -- Plan de financement SANS la ligne « dont honoraires Profero Invest » (interne) ;
  -- vide si le plan de financement est retiré des informations publiées.
  if not public.invest_memo_liste_conforme(p_contenu -> 'financement', case when r is null or v_info -> 'financement' = 'false'::jsonb then '[]'::jsonb else jsonb_build_array(
       jsonb_build_array('Investissement global', r #> '{investissement,investissementGlobal}', 'euros'),
       jsonb_build_array('Apport', r #> '{financement,apport}', 'euros'),
       jsonb_build_array('Montant emprunté', r #> '{financement,montantEmprunte}', 'euros'),
       jsonb_build_array('Mensualité estimée', r #> '{financement,mensualite}', 'montant_mois')) end) then
    v_pb := v_pb || 'plan de financement'::text;
  end if;

  -- Logements (logementsPublics) : type et loyer estimé de chaque lot renseigné.
  v_lots := case when jsonb_typeof(e #> '{lots,valeur}') = 'array' then e #> '{lots,valeur}' else '[]'::jsonb end;
  v_nature := case when e #>> '{lots,nature}' = 'a_confirmer' then 'null'::jsonb
                   else coalesce(to_jsonb(public.invest_memo_nature(e #>> '{lots,nature}')), 'null'::jsonb) end;
  select coalesce(jsonb_agg(t.x order by t.n), '[]'::jsonb) into v_lots
    from jsonb_array_elements(v_lots) with ordinality t(x, n)
   where jsonb_typeof(t.x) = 'object' and coalesce(jsonb_typeof(t.x -> 'type'), 'null') <> 'null'
     and t.x -> 'type' <> to_jsonb(''::text) and t.x -> 'type' <> to_jsonb('Sélectionner'::text);
  -- Logements retirés des informations publiées : aucun.
  if v_info -> 'logements' = 'false'::jsonb then v_lots := '[]'::jsonb; end if;
  if jsonb_typeof(p_contenu -> 'logements') is distinct from 'array' or jsonb_array_length(p_contenu -> 'logements') <> jsonb_array_length(v_lots) then
    v_pb := v_pb || 'logements'::text;
  else
    for i in 0 .. jsonb_array_length(v_lots) - 1 loop
      v_ligne := p_contenu -> 'logements' -> i;
      v_lot := v_lots -> i;
      v_connu := coalesce(case when jsonb_typeof(v_lot -> 'loyer') = 'number' then (v_lot ->> 'loyer')::numeric > 0 end, false);
      if not coalesce(public.invest_memo_cles(v_ligne) = array['aConfirmer', 'libelle', 'loyer', 'nature', 'type']
          and v_ligne -> 'libelle' = to_jsonb('Logement ' || (i + 1))
          and v_ligne -> 'type' = to_jsonb(case when jsonb_typeof(v_lot -> 'type') = 'string' then btrim(v_lot ->> 'type') else '' end)
          and case when v_connu
                   then v_ligne -> 'aConfirmer' = 'false'::jsonb and v_ligne -> 'nature' = v_nature and jsonb_typeof(v_ligne -> 'loyer') = 'string'
                        and public.invest_memo_texte_conforme(v_ligne ->> 'loyer', 'montant_mois', (v_lot ->> 'loyer')::numeric)
                   else v_ligne -> 'aConfirmer' = 'true'::jsonb and v_ligne -> 'nature' = 'null'::jsonb and v_ligne -> 'loyer' = to_jsonb('à confirmer'::text)
              end, false) then
        v_pb := v_pb || ('logement ' || (i + 1))::text;
      end if;
    end loop;
  end if;

  -- Textes : ceux figés dans la présentation de la version validée (aucun texte libre ajouté à l'envoi).
  foreach v_src in array array['environnement', 'programme', 'hypotheses'] loop
    if jsonb_typeof(m -> case when v_src = 'hypotheses' then 'hypotheses_texte' else v_src end) is distinct from 'string'
       or public.invest_memo_norm(m ->> case when v_src = 'hypotheses' then 'hypotheses_texte' else v_src end)
          <> public.invest_memo_norm(case when jsonb_typeof(pres -> v_src) = 'string' then pres ->> v_src else '' end) then
      v_pb := v_pb || ('texte : ' || v_src)::text;
    end if;
  end loop;
  v_src := case when jsonb_typeof(pres #> '{modele,accompagnement_texte}') = 'string' then pres #>> '{modele,accompagnement_texte}' else '' end;
  if public.invest_memo_norm(v_src) = '' then v_src := v_defaut; end if;
  if jsonb_typeof(m -> 'accompagnement') is distinct from 'string' or public.invest_memo_norm(m ->> 'accompagnement') <> public.invest_memo_norm(v_src) then
    v_pb := v_pb || 'texte : accompagnement'::text;
  end if;

  -- Risques : ceux de l'opportunité ; si la fiche validée les montrait, ils doivent être restés identiques.
  if jsonb_typeof(p_contenu -> 'risques') is distinct from 'array'
     or exists (select 1 from jsonb_array_elements(p_contenu -> 'risques') x where jsonb_typeof(x) <> 'string')
     or public.invest_memo_textes(p_contenu -> 'risques') <> public.invest_memo_textes(v_opp.risques)
     or (v_version.donnees_publiques #> '{blocs,risques}' = 'true'::jsonb
         and public.invest_memo_textes(p_contenu -> 'risques') <> public.invest_memo_textes(v_version.donnees_publiques -> 'risques')) then
    v_pb := v_pb || 'points de vigilance (modifiés depuis la validation ?)'::text;
  end if;

  return v_pb;
end;
$$;

revoke all on function public.invest_memo_valeur(jsonb) from public, anon, authenticated;
revoke all on function public.invest_memo_nature(text) from public, anon, authenticated;
revoke all on function public.invest_memo_norm(text) from public, anon, authenticated;
revoke all on function public.invest_memo_cles(jsonb) from public, anon, authenticated;
revoke all on function public.invest_memo_texte_conforme(text, text, numeric) from public, anon, authenticated;
revoke all on function public.invest_memo_ligne_conforme(jsonb, text, jsonb, text) from public, anon, authenticated;
revoke all on function public.invest_memo_liste_conforme(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.invest_memo_textes(jsonb) from public, anon, authenticated;
revoke all on function public.invest_memorandum_controle(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.invest_opportunite_memorandums_fige() from public, anon, authenticated;

-- 3. Figeage : la base vérifie l'appelant, la version et chaque ligne du contenu ----------------
create function public.invest_figer_memorandum(p_version_id uuid, p_contenu jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_version   public.invest_opportunite_versions%rowtype;
  v_existant  jsonb;
  v_ecarts    text[];
  v_auteur    uuid;
begin
  -- 1. Droits AVANT toute lecture : collaborateur actif, pages Opportunités et CRM (comme l'envoi).
  if not (coalesce(public.est_collaborateur_actif(), false)
          and coalesce(public.invest_peut_voir('opportunites'), false)
          and coalesce(public.invest_peut_voir('crm'), false)) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_version_id is null or p_contenu is null then
    raise exception 'Mémorandum refusé : version ou contenu manquant.' using errcode = '22023';
  end if;

  -- 2. Version validée, au contenu public figé sans alerte, déjà envoyée à un client.
  select * into v_version from public.invest_opportunite_versions where id = p_version_id for update;
  if not found then
    raise exception 'Mémorandum refusé : version introuvable.' using errcode = 'P0002';
  end if;
  if v_version.validee_le is null then
    raise exception 'Mémorandum refusé : cette version n''est pas validée.' using errcode = '23514';
  end if;
  if jsonb_typeof(v_version.donnees_publiques) is distinct from 'object' or v_version.donnees_publiques = '{}'::jsonb
     or (jsonb_typeof(v_version.donnees_publiques -> 'alertes') = 'array' and jsonb_array_length(v_version.donnees_publiques -> 'alertes') > 0) then
    raise exception 'Mémorandum refusé : la version n''a pas de contenu figé diffusable.' using errcode = '23514';
  end if;
  if not exists (select 1 from public.invest_opportunite_envois e where e.version_id = v_version.id and e.statut = 'envoyee') then
    raise exception 'Mémorandum refusé : cette version n''a été envoyée à aucun client.' using errcode = '23514';
  end if;

  -- 3. Une seule fois par version : un second envoi identique ne change rien.
  select m.contenu into v_existant from public.invest_opportunite_memorandums m where m.version_id = v_version.id;
  if found then
    if v_existant = p_contenu then return; end if;
    raise exception 'Mémorandum refusé : un mémorandum est déjà figé pour cette version.' using errcode = '23505';
  end if;

  -- 4. Contenu : chaque ligne contre la version validée.
  v_ecarts := public.invest_memorandum_controle(v_version.id, p_contenu);
  if cardinality(v_ecarts) > 0 then
    raise exception 'Mémorandum refusé : contenu différent de la version validée (%).', array_to_string(v_ecarts[1:4], ', ') using errcode = '23514';
  end if;

  -- 5. Écriture : le mémorandum, puis le journal de l'opportunité.
  select u.id into v_auteur from public.utilisateurs u
  where lower(u.email) = lower(coalesce(auth.email(), '')) and u.actif is true
  limit 1;
  insert into public.invest_opportunite_memorandums (version_id, contenu, fige_par) values (v_version.id, p_contenu, v_auteur);
  insert into public.invest_opportunite_evenements (opportunite_id, type, detail, auteur)
  values (v_version.opportunite_id, 'memorandum_fige', jsonb_build_object('version', v_version.numero), v_auteur);
end;
$$;

comment on function public.invest_figer_memorandum(uuid, jsonb) is
  'Fige le mémorandum présentable d''une version validée envoyée à un client. La base vérifie chaque ligne contre la version (clés, libellés, chiffres, textes) et refuse tout contenu différent. Collaborateurs avec les pages Opportunités et CRM. Tâche 9b du projet portail-client-invest.';
revoke all on function public.invest_figer_memorandum(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.invest_figer_memorandum(uuid, jsonb) to authenticated;

-- 4. Chemins des photos d'un envoi : clé de service seulement (fonction portail-proposition-photos) --
create function public.invest_envoi_photos_chemins(p_envoi_id uuid)
returns text[]
language sql
stable
set search_path = ''
as $$
  select coalesce(array_agg(s.chemin order by s.rang), '{}')
  from (
    select t.x ->> 'chemin' as chemin, min(t.n) as rang
    from public.invest_opportunite_envois e
    join public.invest_opportunite_versions v on v.id = e.version_id
    cross join lateral jsonb_array_elements(case when jsonb_typeof(v.donnees_publiques -> 'photos') = 'array' then v.donnees_publiques -> 'photos' else '[]'::jsonb end) with ordinality t(x, n)
    where e.id = p_envoi_id
      and e.statut = 'envoyee'
      and v.validee_le is not null
      and coalesce(jsonb_array_length(case when jsonb_typeof(v.donnees_publiques -> 'alertes') = 'array' then v.donnees_publiques -> 'alertes' end), 0) = 0
      and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(v.checklist) = 'array' then v.checklist else '[]'::jsonb end) c
                  where c ->> 'cle' = 'photos_sans_adresse' and c -> 'coche' = 'true'::jsonb and c -> 'ok' = 'true'::jsonb)
      and t.n <= 20
      and jsonb_typeof(t.x -> 'chemin') = 'string'
      and (t.x ->> 'chemin') ~ ('^' || lower(e.opportunite_id::text) || '/[0-9a-f-]{36}\.jpg$')
    group by 1
  ) s
$$;
comment on function public.invest_envoi_photos_chemins(uuid) is
  'Chemins (bucket invest-opportunites) des photos présentables d''un envoi actif : photos figées dans la version validée, de cette opportunité, au plus 20, seulement si le point « Aucune photo ne permet de retrouver l''adresse » est coché. Clé de service seulement (fonction portail-proposition-photos). Tâche 9b.';
revoke all on function public.invest_envoi_photos_chemins(uuid) from public, anon, authenticated;
grant execute on function public.invest_envoi_photos_chemins(uuid) to service_role;

-- 5. Contrôle d'accès aux photos (appelé avec le jeton du client) : un nombre, jamais un chemin -----
create function public.portail_photos_proposition(p_envoi_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_client uuid;
begin
  if p_envoi_id is null then
    raise exception 'Proposition manquante' using errcode = '22023';
  end if;
  v_client := public.portail_client_id();
  if v_client is not null then
    -- Client connecté : SON envoi, actif, version validée.
    if not exists (select 1 from public.invest_opportunite_envois e join public.invest_opportunite_versions v on v.id = e.version_id
                   where e.id = p_envoi_id and e.client_id = v_client and e.statut = 'envoyee' and v.validee_le is not null) then
      raise exception 'Proposition introuvable' using errcode = 'P0002';
    end if;
  elsif coalesce(public.is_admin(), false) and coalesce(public.est_collaborateur_actif(), false) then
    -- Aperçu « Voir comme le client » (administrateurs) : envoi actif, version validée.
    if not exists (select 1 from public.invest_opportunite_envois e join public.invest_opportunite_versions v on v.id = e.version_id
                   where e.id = p_envoi_id and e.statut = 'envoyee' and v.validee_le is not null) then
      raise exception 'Proposition introuvable' using errcode = 'P0002';
    end if;
  else
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  return cardinality(public.invest_envoi_photos_chemins(p_envoi_id));
end;
$$;
comment on function public.portail_photos_proposition(uuid) is
  'Espace client : nombre de photos présentables d''une proposition reçue (client propriétaire de l''envoi actif, ou administrateur pour l''aperçu). Ne rend jamais un chemin. Appelée par la fonction portail-proposition-photos avant toute signature. Tâche 9b.';
revoke all on function public.portail_photos_proposition(uuid) from public, anon, authenticated;
grant execute on function public.portail_photos_proposition(uuid) to authenticated;

-- 6. Vue client : mémorandum figé des propositions reçues --------------------------------------
create view public.portail_memorandums with (security_barrier = true) as
  select
    e.id as envoi_id,
    v.numero as version_numero,
    (v.validee_le at time zone 'UTC')::date as date_version,
    jsonb_build_object(
      'financement', (select coalesce(jsonb_agg(t.x order by t.n), '[]'::jsonb)
                        from jsonb_array_elements(case when jsonb_typeof(m.contenu -> 'financement') = 'array' then m.contenu -> 'financement' else '[]'::jsonb end) with ordinality t(x, n)
                       where coalesce(t.x ->> 'libelle', '') !~* 'honoraire'),
      'logements', m.contenu -> 'logements',
      'risques', m.contenu -> 'risques',
      -- Informations publiées de la version (tâche 3l réseaux), lues dans son contenu public figé
      -- comme portail_propositions : un bloc retiré reste absent, jamais « à confirmer ».
      'informations', (select jsonb_object_agg(k.cle, coalesce(case when jsonb_typeof(v.donnees_publiques -> 'informations') = 'object'
                                                                   then v.donnees_publiques -> 'informations' -> k.cle end, 'true'::jsonb) <> 'false'::jsonb)
                         from unnest(array['financement', 'logements', 'carte_ville', 'points_forts', 'projet']) k(cle)),
      'memo', jsonb_build_object(
        'environnement', m.contenu #> '{memo,environnement}',
        'programme', m.contenu #> '{memo,programme}',
        'hypotheses_texte', m.contenu #> '{memo,hypotheses_texte}',
        'accompagnement', m.contenu #> '{memo,accompagnement}',
        'caracteristiques', m.contenu #> '{memo,caracteristiques}',
        'avant_apres', m.contenu #> '{memo,avant_apres}',
        'exploitation', m.contenu #> '{memo,exploitation}',
        'marge', m.contenu #> '{memo,marge}',
        'division', m.contenu #> '{memo,division}',
        'patrimoine', m.contenu #> '{memo,patrimoine}',
        'hypotheses', m.contenu #> '{memo,hypotheses}')) as contenu
  from public.invest_opportunite_envois e
  join public.invest_opportunite_versions v on v.id = e.version_id
  join public.invest_opportunite_memorandums m on m.version_id = e.version_id
  where e.statut = 'envoyee'
    and v.validee_le is not null
    and e.client_id = (select public.portail_client_id());
comment on view public.portail_memorandums is
  'Espace client : mémorandum figé de chaque proposition reçue par le client connecté (portail_client_id()), envoi actif, version validée. Jamais d''honoraires, de référence interne, de coordonnées du support, de chemin de photo ni d''adresse. Tâche 9b du projet portail-client-invest.';

revoke all on public.portail_memorandums from public, anon, authenticated;
grant select on public.portail_memorandums to authenticated;

-- 7. Aperçu admin : même écran que le client, mémorandums compris ------------------------------
create or replace function public.portail_apercu_client(p_client_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_compte  uuid;
  v_claims  text;
  v_claim   text;
  v_sub     text;
  v_res     jsonb;
begin
  if not (coalesce(public.is_admin(), false) and coalesce(public.est_collaborateur_actif(), false)) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if p_client_id is null then
    raise exception 'Client manquant' using errcode = '22023';
  end if;

  select c.auth_user_id into v_compte
  from public.invest_portail_comptes c
  where c.client_id = p_client_id and c.statut = 'actif'
  order by c.invite_le
  limit 1;
  if v_compte is null then
    return jsonb_build_object('compte_portail', false);
  end if;

  v_claims := current_setting('request.jwt.claims', true);
  v_claim  := current_setting('request.jwt.claim', true);
  v_sub    := current_setting('request.jwt.claim.sub', true);
  perform set_config('request.jwt.claim', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', v_compte, 'role', 'authenticated', 'profero_population', 'client_invest')::text, true);

  select jsonb_build_object(
    'compte_portail', true,
    'client', (select to_jsonb(x) from (select v.prenom, v.nom, v.telephone from public.portail_client v limit 1) x),
    'dossiers', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.id, v.reference, v.libelle, v.statut, v.date_ouverture, v.lettre_mission_statut, v.lettre_mission_signee_le
      from public.portail_dossier v) x),
    'etapes', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.id, v.dossier_id, v.etape, v.statut, v.date_debut, v.date_fin, v.client_doit_agir
      from public.portail_etapes v) x),
    'taches', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.id, v.dossier_id, v.step_label, v.action_title, v.status, v.due_date, v.completed_at
      from public.portail_taches v) x),
    'documents', (select coalesce(jsonb_agg(to_jsonb(x) order by x.partage_le desc), '[]'::jsonb) from (
      select v.id, v.dossier_id, v.libelle, v.partage_le
      from public.portail_documents v) x),
    'evenements', (select coalesce(jsonb_agg(to_jsonb(x) order by x.survenu_le desc), '[]'::jsonb) from (
      select v.id, v.dossier_id, v.type, v.resume, v.survenu_le
      from public.portail_evenements v order by v.survenu_le desc limit 10) x),
    'conseiller', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.nom_complet, v.photo, v.telephone, v.whatsapp, v.lien_rdv
      from public.portail_conseiller v) x),
    'recherche', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.budget, v.apport, v.rendement_vise, v.zones, v.strategie, v.travaux_acceptes
      from public.portail_recherche v) x),
    'biens', (select coalesce(jsonb_agg(to_jsonb(x) order by x.propose_le desc nulls last, x.id), '[]'::jsonb) from (
      select v.id, v.type_bien, v.ville, v.surface, v.prix, v.statut, v.motif_ecart, v.motif_precision, v.propose_le
      from public.portail_biens v) x),
    'propositions', (select coalesce(jsonb_agg(to_jsonb(x) order by x.envoye_le desc, x.id), '[]'::jsonb) from (
      select v.id, v.envoye_le, v.titre, v.accroche, v.description, v.strategie, v.ville, v.secteur, v.adresse, v.points_forts, v.indicateurs, v.financement, v.logements, v.risques, v.mentions, v.valide_jusquau
      from public.portail_propositions v) x),
    'memorandums', (select coalesce(jsonb_agg(to_jsonb(x) order by x.envoi_id), '[]'::jsonb) from (
      select v.envoi_id, v.version_numero, v.date_version, v.contenu
      from public.portail_memorandums v) x),
    'reponses', (select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) from (
      select v.section, v.statut, v.donnees, v.soumis_le, v.traite_le, v.note_traitement, v.modifie_le
      from public.portail_reponses v) x),
    'donnees_dossier', public.portail_donnees_dossier(),
    'pieces_demandees', public.portail_pieces_demandees(),
    'depots', (select coalesce(jsonb_agg(to_jsonb(x) order by x.depose_le desc), '[]'::jsonb) from (
      select v.id, v.piece_cle, v.libelle, v.nom_fichier, v.taille, v.statut, v.depose_le, v.motif
      from public.portail_depots v) x)
  ) into v_res;

  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('request.jwt.claim', coalesce(v_claim, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  return v_res;
end;
$$;

comment on function public.portail_apercu_client(uuid) is
  'Aperçu « Voir comme le client » : administrateurs seulement, lecture seule ; lit les vues portail_* (carte du conseiller, indication « vous devez agir » des étapes, critères de recherche, biens sélectionnés, propositions d''investissement et leurs mémorandums compris) sous l''identité du compte portail du client. Tâches 3, 5b, 6, 7, 8, 9 et 9b du projet portail-client-invest.';

revoke all on function public.portail_apercu_client(uuid) from public, anon, authenticated;
grant execute on function public.portail_apercu_client(uuid) to authenticated;
