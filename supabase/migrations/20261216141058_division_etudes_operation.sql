-- ============================================================================
-- Profero Plan — une étude de découpe est rattachée à un BIEN (Invest, avant
-- l'achat) OU à une OPÉRATION (Réno, l'immeuble), plus jamais à un chantier.
-- Projet : docs/projets/visite-terrain-plan-decoupe.md, tâche 5a.
-- Décision de François du 16/12/2026 : « Oui, je valide les deux, vas-y »
-- (un chantier = un logement, il n'existe qu'après la découpe ; la découpe se
-- fait sur l'opération ou, avant l'achat, sur le bien).
--
-- ÉTAT : APPLIQUÉE le 16/12/2026 (version enregistrée 20261216141058 ; fichier
-- préparé sous 20261216180000, renommé). Appliquée avec un en-tête raccourci,
-- instructions identiques. Vérifié avant : colonne absente, 1 ligne à
-- réécrire, essai dans une transaction annulée. Vérifié après : 1 étude
-- (« TEST ») rattachée à l'opération DÉPOT, chantier conservé ; sauvegarde
-- 1 ligne ; contrainte num_nonnulls = 1 ; policies de division_etudes
-- inchangées (bureau_all, profero_collaborateurs_seulement).
--
-- CE QUE CE FICHIER CHANGE (une seule table modifiée : public.division_etudes)
--   1. sauvegarde datée public.division_etudes_sauvegarde_20261216 : copie
--      complète des études réécrites à l'étape 4 (celles qui n'ont pas de bien),
--      RLS + seule policy RESTRICTIVE profero_collaborateurs_seulement (copie
--      exacte du modèle), aucun droit pour anon / authenticated ;
--   2. nouvelle colonne operation_id text NULL → operations(id)
--      (on update cascade, comme chantiers.operation_id ; on delete restrict :
--      une opération qui a une étude ne peut pas être supprimée) + index partiel ;
--   3. chantier_id reste facultatif (déjà le cas depuis 20261216125301) et est
--      conservé pour l'historique ; il n'est plus écrit par l'application ;
--   4. RÉÉCRITURE : chaque étude sans bien reçoit l'opération de son chantier
--      (chantiers.operation_id, obligatoire). En production le 16/12/2026 :
--      1 étude, « TEST », chantier « DÉPOT » → opération « DÉPOT ».
--      Arrêt sans rien changer si plus d'une étude est concernée, ou si une
--      étude sans bien n'a pas d'opération retrouvable ;
--   5. contrainte division_etudes_rattachement remplacée : EXACTEMENT UN des
--      deux, bien ou opération (num_nonnulls(invest_bien_id, operation_id) = 1).
--      Une étude faite sur un bien reste sur le bien quand il devient une
--      opération : l'écran la retrouve par operations.invest_bien_id (rien
--      n'est recopié).
--
-- CE QU'IL NE CHANGE PAS
--   - aucune policy de division_etudes ni d'aucune autre table existante,
--     aucun droit (grant), aucune fonction, aucun déclencheur, aucun bucket ;
--     la seule policy créée est profero_collaborateurs_seulement sur la table
--     de sauvegarde (invariant « Réservé aux collaborateurs »). Aucune fonction
--     SECURITY DEFINER. Les policies de division_etudes (bureau_all,
--     profero_collaborateurs_seulement) ne lisent ni chantier_id ni
--     operation_id : mêmes personnes qu'avant.
--   - aucune ligne supprimée ; chantier_id, nom, adresse, notes des études
--     inchangés.
--
-- COMPTES ATTENDUS AVANT (relevés le 16/12/2026)
--   select count(*) from public.division_etudes;                               -- 1
--   select count(*) from public.division_etudes where invest_bien_id is null;  -- 1 (lignes réécrites)
--   colonne operation_id absente.
-- APRÈS : 1 étude, operation_id = opération du chantier DÉPOT, sauvegarde = 1 ligne,
--   select count(*) from public.division_etudes where num_nonnulls(invest_bien_id, operation_id) <> 1; -- 0
--
-- RETOUR ARRIÈRE : sql/202612_division_etudes_operation_rollback.sql
--   (refusé tant qu'une étude n'a qu'une opération sans chantier).
-- Vérification : node scripts/verif-plan-etude-operation-base.mjs (base
-- embarquée, sur GitHub).
-- ============================================================================

-- 1. Sauvegarde des études qui vont être réécrites (avant toute modification)
create table public.division_etudes_sauvegarde_20261216 as
  select e.*, now() as sauvegarde_le
    from public.division_etudes e
   where e.invest_bien_id is null;
alter table public.division_etudes_sauvegarde_20261216 add primary key (id);
alter table public.division_etudes_sauvegarde_20261216 enable row level security;
create policy profero_collaborateurs_seulement on public.division_etudes_sauvegarde_20261216
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
revoke all on public.division_etudes_sauvegarde_20261216 from public, anon, authenticated;
comment on table public.division_etudes_sauvegarde_20261216 is
  'Sauvegarde du 16/12/2026 : études de découpe (division_etudes) avant leur rattachement à l''opération de leur chantier (20261216180000_division_etudes_operation).';

-- 2. Rattachement à une opération
alter table public.division_etudes
  add column operation_id text references public.operations(id) on update cascade on delete restrict;

create index division_etudes_operation_idx
  on public.division_etudes (operation_id, created_at desc)
  where operation_id is not null;

-- 4. Réécriture : l'étude d'un chantier passe à l'opération de ce chantier
do $$
declare
  n integer;
  n_sans_op integer;
begin
  select count(*) into n from public.division_etudes where invest_bien_id is null and operation_id is null;
  if n > 1 then
    raise exception 'Rattachement des études arrêté : % études à réécrire, 1 attendue. Rien n''a été changé.', n;
  end if;
  select count(*) into n_sans_op
    from public.division_etudes e
    left join public.chantiers c on c.id = e.chantier_id
   where e.invest_bien_id is null and e.operation_id is null and c.operation_id is null;
  if n_sans_op > 0 then
    raise exception 'Rattachement des études arrêté : % étude(s) sans opération retrouvable. Rien n''a été changé.', n_sans_op;
  end if;
  if (select count(*) from public.division_etudes_sauvegarde_20261216) <> n then
    raise exception 'Rattachement des études arrêté : sauvegarde incomplète. Rien n''a été changé.';
  end if;

  update public.division_etudes e
     set operation_id = c.operation_id
    from public.chantiers c, public.division_etudes_sauvegarde_20261216 s
   where c.id = e.chantier_id and s.id = e.id
     and e.invest_bien_id is null and e.operation_id is null;
  raise notice 'Rattachement des études : % étude(s) rattachée(s) à l''opération de leur chantier.', n;
end $$;

-- 5. Exactement un rattachement : bien OU opération
alter table public.division_etudes drop constraint division_etudes_rattachement;
alter table public.division_etudes
  add constraint division_etudes_rattachement
  check (num_nonnulls(invest_bien_id, operation_id) = 1);

comment on column public.division_etudes.operation_id is
  'Opération Réno (l''immeuble) étudiée. Exactement un des deux (invest_bien_id, operation_id) est renseigné.';
comment on column public.division_etudes.chantier_id is
  'Historique seulement (études créées avant le 16/12/2026) : une étude n''est plus rattachée à un chantier.';
comment on table public.division_etudes is
  'Division de bâtiments : une étude de préfaisabilité, rattachée à un bien Invest (avant l''achat) ou à une opération Réno (Profero Plan : projects).';
