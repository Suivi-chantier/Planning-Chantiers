-- ============================================================================
-- Profero Plan — étude de découpe rattachée directement à un bien Invest,
-- AVANT l'achat.
-- Projet : docs/projets/visite-terrain-plan-decoupe.md, tâche 5.
-- Décision de Matthieu du 16/12/2026 : « Oui, lance la première étape,
-- découpe avant l'achat » — une étude de découpe doit pouvoir exister sur un
-- bien du Stock de biens qui n'est pas (encore) une opération / un chantier.
--
-- ÉTAT : APPLIQUÉE le 16/12/2026 (version enregistrée 20261216125301), après
-- accord de Matthieu (« Oui, applique la modification et mets l'étape 5 en
-- ligne »). Vérifié après : 1 étude, 0 sans chantier, 0 rattachée à un bien,
-- colonne et contrainte présentes, policies inchangées.
--
-- CE QUE CE FICHIER CHANGE (une seule table : public.division_etudes)
--   1. nouvelle colonne invest_bien_id uuid NULL → invest_biens(id)
--      (on delete restrict : un bien qui a une étude ne peut pas être
--      supprimé, comme un chantier qui a des études ; même règle « aucune
--      cascade » que le reste de division_*), et son index partiel ;
--   2. chantier_id n'est plus obligatoire (drop not null) ;
--   3. contrainte division_etudes_rattachement : AU MOINS UN des deux est
--      renseigné (chantier_id ou invest_bien_id). Les DEUX peuvent l'être :
--      une étude commencée sur un bien avant l'achat pourra recevoir ensuite
--      le chantier quand le bien deviendra une opération, sans perdre son
--      lien avec le bien. « Exactement un » obligerait à choisir et à effacer
--      le lien d'origine : refusé.
--
-- CE QU'IL NE CHANGE PAS
--   - aucune donnée réécrite ni supprimée : la ou les études existantes
--     gardent leur chantier_id (la contrainte est vérifiée sur elles à
--     l'ajout : elle passe puisque chantier_id y est renseigné) ;
--   - aucune policy, aucun droit (grant), aucune fonction, aucun déclencheur,
--     aucun bucket. division_etudes garde sa RLS, sa policy RESTRICTIVE
--     profero_collaborateurs_seulement et sa policy bureau_all (tout le
--     bureau, pas les ouvriers), qui ne lisent PAS chantier_id : une étude
--     rattachée à un bien est visible et modifiable exactement par les mêmes
--     personnes qu'une étude de chantier. Aucune fonction SECURITY DEFINER.
--   - Audit (fait le 16/12/2026 sur supabase/migrations et sql/) de tout ce
--     qui touche division_etudes : seule 20261209132742_division_batiments.sql
--     la crée et la protège ; ses 3 fonctions groupées (security invoker)
--     n'écrivent pas division_etudes ; division_ajout_seul ne la concerne pas
--     (elle n'est pas en ajout seul) ; division_maj_date ne lit que updated_at ;
--     aucune vue, aucune RPC, aucune autre policy ne lit chantier_id.
--
-- COMPTES ATTENDUS AVANT (relevés le 16/12/2026)
--   select count(*) from public.division_etudes;                         -- 1
--   select count(*) from public.division_etudes where chantier_id is null; -- 0
--   colonne invest_bien_id absente ; contrainte division_etudes_rattachement absente.
-- APRÈS : mêmes comptes (1 / 0), colonne et contrainte présentes,
--   select count(*) from public.division_etudes where invest_bien_id is not null; -- 0
--
-- RETOUR ARRIÈRE (sql/202612_division_etudes_bien_invest_rollback.sql) —
-- possible seulement tant qu'aucune étude n'est rattachée au seul bien
-- (sinon « set not null » échoue : il faut d'abord leur donner un chantier) :
--   select count(*) from public.division_etudes where chantier_id is null;  -- doit être 0
--   alter table public.division_etudes drop constraint if exists division_etudes_rattachement;
--   alter table public.division_etudes alter column chantier_id set not null;
--   drop index if exists public.division_etudes_invest_bien_idx;
--   alter table public.division_etudes drop column if exists invest_bien_id;
--
-- Vérification : node scripts/verif-plan-etude-bien-base.mjs (base embarquée,
-- sur GitHub).
-- ============================================================================

alter table public.division_etudes
  add column invest_bien_id uuid references public.invest_biens(id) on delete restrict;

create index division_etudes_invest_bien_idx
  on public.division_etudes (invest_bien_id, created_at desc)
  where invest_bien_id is not null;

alter table public.division_etudes
  alter column chantier_id drop not null;

alter table public.division_etudes
  add constraint division_etudes_rattachement
  check (chantier_id is not null or invest_bien_id is not null);

comment on column public.division_etudes.invest_bien_id is
  'Bien du Stock de biens (Profero Invest) étudié AVANT l''achat. Vide = étude de chantier seulement. Au moins un des deux (chantier_id, invest_bien_id) est renseigné ; les deux peuvent l''être.';
comment on table public.division_etudes is
  'Division de bâtiments : une étude de préfaisabilité, rattachée à un chantier existant et/ou, avant l''achat, à un bien Invest (Profero Plan : projects).';
