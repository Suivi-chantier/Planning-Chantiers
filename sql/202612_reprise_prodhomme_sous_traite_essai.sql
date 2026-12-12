-- ============================================================================
-- ESSAI (transaction annulée) de 20261212170000_reprise_prodhomme_sous_traite.sql
-- (projet « Chantiers sous-traités », tâche 9).
--
-- Ne modifie RIEN : la dernière instruction lève volontairement une erreur
-- qui annule toute la transaction et affiche le résultat (« RESULTAT {...} »).
-- Si un contrôle de la migration échoue, c'est son message qui s'affiche à la
-- place (rien n'est écrit non plus).
--
-- Le résultat montre :
--   - lignes touchées par table (chantiers, phasages, journal d'avancement,
--     historique des phasages, sauvegardes) et preuve que rien d'autre ne
--     bouge (empreintes des autres chantiers, phasages, lignes de journal,
--     réglages, fournisseurs) ;
--   - avancement par ouvrage, avancement et production des deux chantiers,
--     avant / après, calculés côté SQL (calcul simplifié : moyenne simple
--     des tâches d'un ouvrage — exact ici, chaque ouvrage ayant au plus une
--     tâche et aucune heure ; avancement du chantier pondéré par le prix
--     comme avancementChantier) ; production au 11/12 et au 12/12 lue au
--     journal (même règle que etatTachesALaDate) ;
--   - les lignes de journal créées et leur contenu ;
--   - les sauvegardes (lignes, RLS, policy RESTRICTIVE, droits anon /
--     authenticated) ;
--   - la copie des chantiers (planning_config « chantiers ») qui porte le
--     mode sous-traité.
-- Entre les repères « >>> » et « <<< » : le fichier de migration recopié
-- À L'IDENTIQUE (vérifié par scripts/verif-reprise-prodhomme.mjs).
-- ============================================================================
begin;

-- Mesures côté SQL ----------------------------------------------------------
create function pg_temp.mesure(p_chantier text) returns jsonb language sql stable as $f$
  with o as (
    select e.ord, e.o->>'id' as id, coalesce(nullif(e.o->>'prix_ht', '')::numeric, 0) as prix,
      coalesce((select avg(public._avancement_valeur(t))
                from jsonb_array_elements(case when jsonb_typeof(e.o->'taches') = 'array' then e.o->'taches' else '[]'::jsonb end) t), 0) as av,
      (select coalesce(jsonb_agg(t->>'id'), '[]'::jsonb)
         from jsonb_array_elements(case when jsonb_typeof(e.o->'taches') = 'array' then e.o->'taches' else '[]'::jsonb end) t) as taches
    from public.phasages p, jsonb_array_elements(p.ouvrages) with ordinality e(o, ord)
    where p.chantier_id = p_chantier)
  select jsonb_build_object(
    'avancement_par_ouvrage', (select jsonb_agg(jsonb_build_object('ouvrage', id, 'prix', prix, 'pct', round(av), 'taches', taches) order by ord) from o),
    'avancement_chantier_pct', (select case when sum(prix) > 0 then round(sum(round(av) * prix) / sum(prix)) else round(avg(round(av))) end from o),
    'production_eur', (select round(coalesce(sum(prix * av / 100), 0), 2) from o))
$f$;

create function pg_temp.production_au(p_chantier text, p_date date) returns numeric language sql stable as $f$
  with t as (
    select e.o->>'id' as oid, coalesce(nullif(e.o->>'prix_ht', '')::numeric, 0) as prix, tk->>'id' as tid,
      public._avancement_valeur(tk) as actuel
    from public.phasages p, jsonb_array_elements(p.ouvrages) e(o),
      jsonb_array_elements(case when jsonb_typeof(e.o->'taches') = 'array' then e.o->'taches' else '[]'::jsonb end) tk
    where p.chantier_id = p_chantier),
  etat as (
    select t.oid, t.prix, case
      when exists (select 1 from public.avancement_journal j where j.chantier_id = p_chantier and j.tache_id = t.tid and j.date_realisation <= p_date)
        then (select j.avancement_apres from public.avancement_journal j where j.chantier_id = p_chantier and j.tache_id = t.tid and j.date_realisation <= p_date order by j.created_at desc limit 1)
      when exists (select 1 from public.avancement_journal j where j.chantier_id = p_chantier and j.tache_id = t.tid)
        then (select j.avancement_avant from public.avancement_journal j where j.chantier_id = p_chantier and j.tache_id = t.tid order by j.created_at asc limit 1)
      else t.actuel end as v
    from t)
  select round(coalesce(sum(prix * av / 100), 0), 2) from (select oid, max(prix) as prix, avg(v) as av from etat group by oid) x
$f$;

create temp table t_avant as select
  (select jsonb_agg(jsonb_build_object('id', id, 'mode_execution', mode_execution, 'sous_traitant_id', sous_traitant_id, 'montant_sous_traite_ht', montant_sous_traite_ht) order by id)
     from public.chantiers where id like 'prodhomme%') as chantiers,
  pg_temp.mesure('prodhomme-les-ponts-de-ce-1796977480088') as principal,
  pg_temp.mesure('prodhomme-les-ponts-de-ce-devis-complementaire-1796986560558') as complement,
  pg_temp.production_au('prodhomme-les-ponts-de-ce-1796977480088', '2026-12-11') as prod_11,
  pg_temp.production_au('prodhomme-les-ponts-de-ce-1796977480088', '2026-12-12') as prod_12,
  (select count(*) from public.avancement_journal) as nb_journal,
  (select count(*) from public.phasages_history) as nb_history,
  (select revision from public.phasages where chantier_id = 'prodhomme-les-ponts-de-ce-1796977480088') as revision_principal,
  (select md5(string_agg(c::text, '|' order by id)) from public.chantiers c where id not like 'prodhomme%') as h_autres_chantiers,
  (select md5(string_agg(p::text, '|' order by id)) from public.phasages p where chantier_id is distinct from 'prodhomme-les-ponts-de-ce-1796977480088') as h_autres_phasages,
  (select md5(string_agg(j::text, '|' order by id)) from public.avancement_journal j) as h_journal,
  (select md5(string_agg(f::text, '|' order by id)) from public.fournisseurs f) as h_fournisseurs,
  (select md5(string_agg(pc::text, '|' order by key)) from public.planning_config pc where key <> 'chantiers') as h_config_autres,
  (select md5(string_agg(o::text, '|' order by id)) from public.operations o) as h_operations,
  (select count(*) from public.pointages) as nb_pointages;

-- >>> MIGRATION (recopiée à l'identique)
-- ============================================================================
-- Reprise des deux chantiers PROD'HOMME LES PONTS DE CE en « sous-traité »
-- (projet « Chantiers sous-traités », tâche 9, étape 6 ;
-- docs/projets/chantiers-sous-traites.md).
--
-- REPRISE DE DONNÉES : arrêt obligatoire, ne s'applique qu'avec l'accord de
-- François. S'applique seule, jamais par db push. Essai en transaction
-- annulée : sql/202612_reprise_prodhomme_sous_traite_essai.sql.
--
-- CE QU'ELLE FAIT
--   0. Compte les lignes visées et s'ARRÊTE (rien n'est écrit) si ce n'est pas
--      exactement l'état relevé en base le 12/12/2026 :
--        - 2 chantiers, tous deux « interne », sans sous-traitant ni montant :
--            prodhomme-les-ponts-de-ce-1796977480088            (principal)
--            prodhomme-les-ponts-de-ce-devis-complementaire-1796986560558
--        - 1 phasage par chantier ;
--        - principal : 9 ouvrages ; 8 portent UNE tâche sans nom, à 100 %,
--          sans ouvrier ni heure (créées à la main le 12/12 vers 05h54) ;
--          la Peinture (3 096 €) n'a aucune tâche ; aucune tâche « st_… » ;
--          chacune des 8 tâches a sa ligne au journal d'avancement, la
--          dernière à 100 % ; aucun pointage sur ces tâches ;
--        - complémentaire : 3 ouvrages, aucune tâche ;
--        - tables de sauvegarde absentes.
--   1. Sauvegardes datées (RLS + policy RESTRICTIVE
--      profero_collaborateurs_seulement + aucun droit anon / authenticated) :
--        sauvegarde_20261212_reprise_prodhomme_chantiers  (2 lignes)
--        sauvegarde_20261212_reprise_prodhomme_phasages   (1 ligne : le seul
--          phasage réécrit, celui du chantier principal)
--   2. Passe les 2 chantiers en mode_execution = 'sous_traite'. Rien d'autre
--      sur le chantier : sous_traitant_id reste vide (aucune fiche
--      sous-traitant en base, aucun nom inventé : la pastille dit
--      « sous-traitant non renseigné ») ; montant vide (la marge prévue dit
--      « montant sous-traité non renseigné »).
--   3. Phasage du chantier principal : sur chacun des 8 ouvrages, la tâche
--      sans nom est remplacée par la tâche gérée « Réalisé par le
--      sous-traitant », dans la forme EXACTE de
--      avancementSousTraite.nouvelleTacheSousTraitance :
--        { id: "st_<ouvrage>", nom: "Réalisé par le sous-traitant",
--          geree_par: "sous_traitance", avancement: <même %>, ratio: null,
--          ouvriers: [], heures_estimees: 0, heures_vendues: 0,
--          heures_reelles: null }
--      au MÊME avancement (100 %). La Peinture reste sans tâche (0 %), comme
--      le fait l'appli pour un ouvrage à 0 % : avancement 77 % et production
--      10 404 € inchangés. Le phasage complémentaire n'est pas touché.
--   4. Journal d'avancement : l'écriture du phasage passe par le déclencheur
--      habituel (trg_avancement_journal). Comme la tâche « st_… » est
--      nouvelle, il écrit une ligne 0 → 100 par ouvrage (8 lignes). Pour
--      qu'elles ne soient PAS lues comme un mouvement d'avancement :
--        - elles sont datées du jour de réalisation de la tâche qu'elles
--          remplacent (12/12/2026, contexte « dates ») : l'état de chaque
--          ouvrage à toute date reste identique (production du 11/12 = 0 €,
--          du 12/12 = 10 404 €) ;
--        - elles passent ensuite en source « reconstitution » (le déclencheur
--          n'accepte que validation_cr / phasage / correction) : c'est la
--          source que le Bilan (activité de la semaine, rectifications après
--          export) écarte déjà, comme les lignes « initial » ;
--        - auteur : « Reprise PROD'HOMME (tâche 9) … », pour les retrouver.
--      Les 8 lignes d'origine (tâches sans nom) restent au journal ; elles
--      sont ignorées par les calculs (tâches retirées du phasage). Le contrôle
--      nocturne ne voit aucun écart (dernière valeur écrite = 100 = actuel).
--      Les relevés sont recalculés par le rattrapage de nuit (lignes de
--      journal écrites le jour de l'application) : le relevé passe alors
--      « sous-traité » avec les mêmes avancement et production.
--   Pourquoi pas la fonction de l'appli conducteur_sauvegarder_phasage_v2 :
--   elle exige un utilisateur connecté (auth.uid()) et rend null en
--   migration. On fait la même écriture qu'elle (update de ouvrages et
--   updated_at, contexte du journal posé pour la transaction), en SQL direct.
--   Après écriture, la migration revérifie : 8 lignes de journal exactement,
--   avancement de chaque ouvrage et production identiques ; sinon elle
--   s'arrête et TOUT est annulé.
--
-- LIGNES VISÉES : chantiers 2 ; phasages 1 ; avancement_journal +8 (ajout) ;
-- phasages_history +1 (copie automatique de l'état d'avant, déclencheur
-- habituel) ; copie planning_config « chantiers » recalculée par le
-- déclencheur habituel (tâche 6b) ; 2 tables de sauvegarde créées.
--
-- RETOUR ARRIÈRE : sql/202612_reprise_prodhomme_sous_traite_rollback.sql
-- (remet mode_execution et le phasage depuis les sauvegardes, retire les
-- lignes de journal de la reprise et du retour arrière ; refuse si le
-- phasage a été modifié depuis).
-- ============================================================================

-- 0. Contrôles préalables : rien n'est écrit si l'état n'est pas celui attendu.
do $do$
declare
  c_principal  constant text := 'prodhomme-les-ponts-de-ce-1796977480088';
  c_complement constant text := 'prodhomme-les-ponts-de-ce-devis-complementaire-1796986560558';
  n integer;
  v_ouvrages jsonb;
begin
  if to_regclass('public.sauvegarde_20261212_reprise_prodhomme_chantiers') is not null
     or to_regclass('public.sauvegarde_20261212_reprise_prodhomme_phasages') is not null then
    raise exception 'Reprise PROD''HOMME : tables de sauvegarde déjà présentes (reprise déjà faite ?), rien n''est modifié';
  end if;

  select count(*) into n from public.chantiers
  where id in (c_principal, c_complement) and mode_execution = 'interne'
    and sous_traitant_id is null and montant_sous_traite_ht is null;
  if n <> 2 then raise exception 'Reprise PROD''HOMME : % chantier(s) interne(s) sans sous-traitant au lieu de 2, rien n''est modifié', n; end if;

  select count(*) into n from public.phasages where chantier_id = c_principal;
  if n <> 1 then raise exception 'Reprise PROD''HOMME : % phasage(s) pour le chantier principal au lieu de 1, rien n''est modifié', n; end if;
  select count(*) into n from public.phasages where chantier_id = c_complement;
  if n <> 1 then raise exception 'Reprise PROD''HOMME : % phasage(s) pour le complémentaire au lieu de 1, rien n''est modifié', n; end if;

  select p.ouvrages into v_ouvrages from public.phasages p where p.chantier_id = c_principal for update;
  if jsonb_typeof(v_ouvrages) <> 'array' or jsonb_array_length(v_ouvrages) <> 9 then
    raise exception 'Reprise PROD''HOMME : le phasage principal n''a pas 9 ouvrages, rien n''est modifié';
  end if;
  -- Ouvrages à une tâche sans nom, à 100 %, sans ouvrier ni heure.
  select count(*) into n from jsonb_array_elements(v_ouvrages) o
  where jsonb_typeof(o->'taches') = 'array' and jsonb_array_length(o->'taches') = 1
    and coalesce(btrim(o->'taches'->0->>'nom'), '') = ''
    and o->'taches'->0->>'geree_par' is null
    and nullif(o->'taches'->0->>'id', '') is not null
    and public._avancement_valeur(o->'taches'->0) = 100
    and coalesce(jsonb_array_length(case when jsonb_typeof(o->'taches'->0->'ouvriers') = 'array' then o->'taches'->0->'ouvriers' end), 0) = 0
    and coalesce(nullif(o->'taches'->0->>'heures_vendues', '')::numeric, 0) = 0
    and coalesce(nullif(o->'taches'->0->>'heures_estimees', '')::numeric, 0) = 0
    and o->'taches'->0->>'heures_reelles' is null;
  if n <> 8 then raise exception 'Reprise PROD''HOMME : % ouvrage(s) à une tâche sans nom à 100 %% au lieu de 8, rien n''est modifié', n; end if;
  -- Le 9e : sans aucune tâche (la Peinture, 3 096 €).
  select count(*) into n from jsonb_array_elements(v_ouvrages) o
  where coalesce(jsonb_array_length(case when jsonb_typeof(o->'taches') = 'array' then o->'taches' end), 0) = 0
    and (o->>'prix_ht')::numeric = 3096;
  if n <> 1 then raise exception 'Reprise PROD''HOMME : la Peinture (3 096 €, sans tâche) est introuvable, rien n''est modifié'; end if;
  -- Aucune tâche gérée déjà présente.
  select count(*) into n from jsonb_array_elements(v_ouvrages) o,
    jsonb_array_elements(case when jsonb_typeof(o->'taches') = 'array' then o->'taches' else '[]'::jsonb end) t
  where t->>'id' like 'st\_%' or t->>'geree_par' is not null;
  if n <> 0 then raise exception 'Reprise PROD''HOMME : % tâche(s) gérée(s) déjà présente(s), rien n''est modifié', n; end if;
  -- Journal : chacune des 8 tâches a une dernière ligne écrite à 100 %.
  select count(*) into n from jsonb_array_elements(v_ouvrages) o
  cross join lateral (select o->'taches'->0->>'id' as tid) x
  where jsonb_array_length(o->'taches') = 1
    and (select j.avancement_apres from public.avancement_journal j
         where j.chantier_id = c_principal and j.tache_id = x.tid
         order by j.created_at desc limit 1) = 100;
  if n <> 8 then raise exception 'Reprise PROD''HOMME : % tâche(s) sur 8 avec une dernière ligne de journal à 100 %%, rien n''est modifié', n; end if;
  -- Aucun pointage sur ces tâches (ni sur le chantier).
  select count(*) into n from public.pointages where chantier_id in (c_principal, c_complement);
  if n <> 0 then raise exception 'Reprise PROD''HOMME : % pointage(s) sur les chantiers, rien n''est modifié', n; end if;

  select p.ouvrages into v_ouvrages from public.phasages p where p.chantier_id = c_complement for update;
  if jsonb_typeof(v_ouvrages) <> 'array' or jsonb_array_length(v_ouvrages) <> 3 then
    raise exception 'Reprise PROD''HOMME : le phasage complémentaire n''a pas 3 ouvrages, rien n''est modifié';
  end if;
  select count(*) into n from jsonb_array_elements(v_ouvrages) o,
    jsonb_array_elements(case when jsonb_typeof(o->'taches') = 'array' then o->'taches' else '[]'::jsonb end) t;
  if n <> 0 then raise exception 'Reprise PROD''HOMME : % tâche(s) dans le complémentaire au lieu de 0, rien n''est modifié', n; end if;
end
$do$;

-- 1. Sauvegardes datées ------------------------------------------------------
create table public.sauvegarde_20261212_reprise_prodhomme_chantiers (
  like public.chantiers,
  sauvegarde_le timestamptz not null default now()
);
alter table public.sauvegarde_20261212_reprise_prodhomme_chantiers enable row level security;
create policy profero_collaborateurs_seulement on public.sauvegarde_20261212_reprise_prodhomme_chantiers
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
revoke all on table public.sauvegarde_20261212_reprise_prodhomme_chantiers from anon, authenticated;

create table public.sauvegarde_20261212_reprise_prodhomme_phasages (
  like public.phasages,
  sauvegarde_le timestamptz not null default now()
);
alter table public.sauvegarde_20261212_reprise_prodhomme_phasages enable row level security;
create policy profero_collaborateurs_seulement on public.sauvegarde_20261212_reprise_prodhomme_phasages
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
revoke all on table public.sauvegarde_20261212_reprise_prodhomme_phasages from anon, authenticated;

do $do$
declare n integer;
begin
  insert into public.sauvegarde_20261212_reprise_prodhomme_chantiers
  select c.*, now() from public.chantiers c
  where c.id in ('prodhomme-les-ponts-de-ce-1796977480088', 'prodhomme-les-ponts-de-ce-devis-complementaire-1796986560558');
  get diagnostics n = row_count;
  if n <> 2 then raise exception 'Sauvegarde chantiers : % lignes au lieu de 2, rien n''est modifié', n; end if;

  insert into public.sauvegarde_20261212_reprise_prodhomme_phasages
  select p.*, now() from public.phasages p
  where p.chantier_id = 'prodhomme-les-ponts-de-ce-1796977480088';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Sauvegarde phasages : % lignes au lieu de 1, rien n''est modifié', n; end if;
end
$do$;

-- 2. Les deux chantiers passent en « sous-traité » ---------------------------
do $do$
declare n integer;
begin
  update public.chantiers set mode_execution = 'sous_traite'
  where id in ('prodhomme-les-ponts-de-ce-1796977480088', 'prodhomme-les-ponts-de-ce-devis-complementaire-1796986560558')
    and mode_execution = 'interne';
  get diagnostics n = row_count;
  if n <> 2 then raise exception 'Chantiers : % lignes passées en sous-traité au lieu de 2, tout est annulé', n; end if;
end
$do$;

-- 3 et 4. Tâches sans nom → tâche gérée « Réalisé par le sous-traitant » ----
do $do$
declare
  c_principal constant text := 'prodhomme-les-ponts-de-ce-1796977480088';
  c_auteur    constant text := 'Reprise PROD''HOMME (tâche 9) : tâche sans nom remplacée par « Réalisé par le sous-traitant », avancement inchangé';
  v_id     uuid;
  v_avant  jsonb;
  v_apres  jsonb;
  v_dates  jsonb;
  n        integer;
  v_av_avant numeric;
  v_av_apres numeric;
begin
  select p.id, p.ouvrages into v_id, v_avant
  from public.phasages p where p.chantier_id = c_principal for update;

  -- Nouvelle liste d'ouvrages : même ordre, seule la liste « taches » des
  -- 8 ouvrages change (forme de nouvelleTacheSousTraitance, même %).
  select jsonb_agg(
           case when jsonb_array_length(o->'taches') = 1 then
             o || jsonb_build_object('taches', jsonb_build_array(jsonb_build_object(
               'id', 'st_' || (o->>'id'),
               'nom', 'Réalisé par le sous-traitant',
               'geree_par', 'sous_traitance',
               'avancement', round(public._avancement_valeur(o->'taches'->0))::int,
               'ratio', null,
               'ouvriers', '[]'::jsonb,
               'heures_estimees', 0,
               'heures_vendues', 0,
               'heures_reelles', null)))
           else o end
           order by e.ord)
    into v_apres
  from jsonb_array_elements(v_avant) with ordinality e(o, ord);

  -- Date de réalisation de chaque nouvelle tâche = celle de la dernière ligne
  -- de journal de la tâche qu'elle remplace.
  select jsonb_object_agg('st_' || (o->>'id'), (
           select j.date_realisation from public.avancement_journal j
           where j.chantier_id = c_principal and j.tache_id = o->'taches'->0->>'id'
           order by j.created_at desc limit 1))
    into v_dates
  from jsonb_array_elements(v_avant) o
  where jsonb_array_length(o->'taches') = 1;

  -- Même écriture que conducteur_sauvegarder_phasage_v2 : contexte du journal
  -- pour cette transaction, puis mise à jour de ouvrages et updated_at.
  perform set_config('profero.journal_avancement',
    jsonb_build_object('source', 'correction', 'auteur', c_auteur, 'dates', v_dates)::text, true);
  update public.phasages set ouvrages = v_apres, updated_at = now() where id = v_id;
  get diagnostics n = row_count;
  perform set_config('profero.journal_avancement', '', true);
  if n <> 1 then raise exception 'Phasage : % lignes réécrites au lieu de 1, tout est annulé', n; end if;

  -- Le déclencheur a dû écrire exactement 8 lignes 0 → 100, datées comme les
  -- tâches remplacées (il ne bloque jamais : on le vérifie ici).
  select count(*) into n from public.avancement_journal j
  where j.chantier_id = c_principal and j.created_at = now() and j.auteur = c_auteur
    and j.source = 'correction' and j.tache_id like 'st\_%'
    and j.avancement_avant = 0 and j.avancement_apres = 100
    and j.date_realisation = (v_dates->>j.tache_id)::date;
  if n <> 8 then raise exception 'Journal : % lignes écrites au lieu de 8, tout est annulé', n; end if;
  select count(*) into n from public.avancement_journal j
  where j.chantier_id like 'prodhomme%' and j.created_at = now();
  if n <> 8 then raise exception 'Journal : % lignes écrites sur PROD''HOMME au lieu de 8, tout est annulé', n; end if;

  -- Pas un mouvement : source « reconstitution » (écartée par le Bilan).
  update public.avancement_journal j set source = 'reconstitution'
  where j.chantier_id = c_principal and j.created_at = now() and j.auteur = c_auteur and j.source = 'correction';
  get diagnostics n = row_count;
  if n <> 8 then raise exception 'Journal : % lignes passées en reconstitution au lieu de 8, tout est annulé', n; end if;

  -- Contrôle final : avancement de chaque ouvrage et production identiques.
  select count(*) into n
  from jsonb_array_elements(v_avant) with ordinality a(o, ord)
  join jsonb_array_elements(v_apres) with ordinality b(o, ord) on a.ord = b.ord
  where a.o->>'id' is distinct from b.o->>'id'
     or (select coalesce(avg(public._avancement_valeur(t)), 0) from jsonb_array_elements(a.o->'taches') t)
        is distinct from
        (select coalesce(avg(public._avancement_valeur(t)), 0) from jsonb_array_elements(b.o->'taches') t);
  if n <> 0 then raise exception 'Contrôle : % ouvrage(s) dont l''avancement change, tout est annulé', n; end if;

  select sum((o->>'prix_ht')::numeric * coalesce((select avg(public._avancement_valeur(t)) from jsonb_array_elements(o->'taches') t), 0) / 100)
    into v_av_avant from jsonb_array_elements(v_avant) o;
  select sum((o->>'prix_ht')::numeric * coalesce((select avg(public._avancement_valeur(t)) from jsonb_array_elements(o->'taches') t), 0) / 100)
    into v_av_apres from jsonb_array_elements(v_apres) o;
  if v_av_avant is distinct from v_av_apres or v_av_apres <> 10404 then
    raise exception 'Contrôle : production % € avant, % € après (attendu 10 404 €), tout est annulé', v_av_avant, v_av_apres;
  end if;
end
$do$;
-- <<< FIN DE LA MIGRATION

-- Résultat ------------------------------------------------------------------
do $do$
declare v jsonb;
begin
  select jsonb_build_object(
    'lignes_touchees', jsonb_build_object(
      'chantiers_passes_sous_traite', (select count(*) from public.chantiers where id like 'prodhomme%' and mode_execution = 'sous_traite'),
      'phasages_reecrits', (select count(*) from public.phasages where chantier_id like 'prodhomme%' and updated_at = now()),
      'revision_principal_avant_apres', jsonb_build_array(a.revision_principal, (select revision from public.phasages where chantier_id = 'prodhomme-les-ponts-de-ce-1796977480088')),
      'journal_lignes_ajoutees', (select count(*) from public.avancement_journal) - a.nb_journal,
      'phasages_history_lignes_ajoutees', (select count(*) from public.phasages_history) - a.nb_history),
    'rien_d_autre', jsonb_build_object(
      'autres_chantiers_identiques', a.h_autres_chantiers = (select md5(string_agg(c::text, '|' order by id)) from public.chantiers c where id not like 'prodhomme%'),
      'autres_phasages_identiques', a.h_autres_phasages = (select md5(string_agg(p::text, '|' order by id)) from public.phasages p where chantier_id is distinct from 'prodhomme-les-ponts-de-ce-1796977480088'),
      'lignes_de_journal_existantes_identiques', a.h_journal = (select md5(string_agg(j::text, '|' order by id)) from public.avancement_journal j where j.created_at <> now()),
      'fournisseurs_identiques', a.h_fournisseurs = (select md5(string_agg(f::text, '|' order by id)) from public.fournisseurs f),
      'operations_identiques', a.h_operations = (select md5(string_agg(o::text, '|' order by id)) from public.operations o),
      'autres_reglages_identiques', a.h_config_autres = (select md5(string_agg(pc::text, '|' order by key)) from public.planning_config pc where key <> 'chantiers'),
      'pointages_identiques', a.nb_pointages = (select count(*) from public.pointages)),
    'chantiers_avant', a.chantiers,
    'chantiers_apres', (select jsonb_agg(jsonb_build_object('id', id, 'mode_execution', mode_execution, 'sous_traitant_id', sous_traitant_id, 'montant_sous_traite_ht', montant_sous_traite_ht) order by id)
       from public.chantiers where id like 'prodhomme%'),
    'copie_chantiers_sous_traites', (select count(*) from public.planning_config pc, jsonb_array_elements(case when jsonb_typeof(pc.value) = 'array' then pc.value else '[]'::jsonb end) e
       where pc.key = 'chantiers' and e->>'mode_execution' = 'sous_traite'),
    'principal', jsonb_build_object(
      'avant', a.principal, 'apres', pg_temp.mesure('prodhomme-les-ponts-de-ce-1796977480088'),
      'production_au_11_12_avant_apres', jsonb_build_array(a.prod_11, pg_temp.production_au('prodhomme-les-ponts-de-ce-1796977480088', '2026-12-11')),
      'production_au_12_12_avant_apres', jsonb_build_array(a.prod_12, pg_temp.production_au('prodhomme-les-ponts-de-ce-1796977480088', '2026-12-12'))),
    'complementaire', jsonb_build_object(
      'avant', a.complement, 'apres', pg_temp.mesure('prodhomme-les-ponts-de-ce-devis-complementaire-1796986560558')),
    'taches_gerees_ecrites', (select jsonb_agg(t order by o->>'id') from public.phasages p, jsonb_array_elements(p.ouvrages) o, jsonb_array_elements(o->'taches') t
       where p.chantier_id = 'prodhomme-les-ponts-de-ce-1796977480088' and t->>'geree_par' = 'sous_traitance'),
    'journal_lignes_creees', (select jsonb_agg(jsonb_build_object('ouvrage', ouvrage_id, 'tache', tache_id, 'avant', avancement_avant, 'apres', avancement_apres,
         'date_realisation', date_realisation, 'source', source, 'auteur', auteur) order by tache_id)
       from public.avancement_journal where created_at = now()),
    'sauvegardes', (select jsonb_agg(jsonb_build_object(
         'table', c.relname,
         'lignes', case c.relname
                     when 'sauvegarde_20261212_reprise_prodhomme_chantiers' then (select count(*) from public.sauvegarde_20261212_reprise_prodhomme_chantiers)
                     when 'sauvegarde_20261212_reprise_prodhomme_phasages' then (select count(*) from public.sauvegarde_20261212_reprise_prodhomme_phasages) end,
         'rls', c.relrowsecurity,
         'policy_restrictive', exists (select 1 from pg_policies pp where pp.schemaname = 'public' and pp.tablename = c.relname
                                       and pp.policyname = 'profero_collaborateurs_seulement' and pp.permissive = 'RESTRICTIVE'),
         'droit_anon', has_table_privilege('anon', c.oid, 'select,insert,update,delete'),
         'droit_authenticated', has_table_privilege('authenticated', c.oid, 'select,insert,update,delete')) order by c.relname)
       from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
       where ns.nspname = 'public' and c.relname like 'sauvegarde_20261212_reprise_prodhomme%'),
    'sauvegarde_phasage_identique_a_l_original', (select s.ouvrages = h.ouvrages
       from public.sauvegarde_20261212_reprise_prodhomme_phasages s
       join lateral (select ouvrages from public.phasages_history where phasage_id = s.id order by saved_at desc limit 1) h on true)
  ) into v
  from t_avant a;
  raise exception 'RESULTAT %', v::text;
end
$do$;
