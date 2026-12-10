-- ============================================================================
-- Opportunités — canaux Facebook et Instagram (tâche 6 du projet
-- docs/projets/opportunites-reseaux-sociaux.md, audit point 5).
--
-- ÉLARGISSEMENT de deux contraintes CHECK existantes, rien d'autre :
--   - invest_opportunite_diffusions_canal_check (registre des diffusions) ;
--   - invest_opportunite_interets_canal_check (intérêts des investisseurs).
-- Même nom de contrainte, même liste qu'avant + 'facebook' + 'instagram'.
-- TikTok est hors périmètre (réponse de Matthieu du 09/12/2026).
-- Aucune table, colonne, policy, fonction ni droit modifié. Toutes les lignes
-- existantes restent valides (les anciennes valeurs sont toutes conservées).
-- Retour arrière : sql/202612_invest_opportunites_canaux_reseaux_rollback.sql
-- ============================================================================

alter table public.invest_opportunite_diffusions drop constraint if exists invest_opportunite_diffusions_canal_check;
alter table public.invest_opportunite_diffusions add constraint invest_opportunite_diffusions_canal_check
  check (canal in ('whatsapp', 'linkedin', 'email', 'groupe', 'salon', 'autre', 'facebook', 'instagram'));

alter table public.invest_opportunite_interets drop constraint if exists invest_opportunite_interets_canal_check;
alter table public.invest_opportunite_interets add constraint invest_opportunite_interets_canal_check
  check (canal in ('whatsapp', 'linkedin', 'email', 'groupe', 'salon', 'autre', 'page', 'facebook', 'instagram'));
