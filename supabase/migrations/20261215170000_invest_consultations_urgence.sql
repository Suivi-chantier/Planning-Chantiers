-- ============================================================================
-- CRM Invest suivi avec rigueur — tâche 3b : journal des consultations
-- d'urgence et date de blocage des commerciaux.
-- Projet : docs/projets/crm-rigueur-commerciaux.md.
--
-- CONTEXTE
--   À partir de la date de bascule, un commercial qui a des prospects en
--   retard ou sans suite n'a plus accès qu'à l'écran « À mettre à jour » de
--   la partie Invest (blocage d'INTERFACE : aucune policy existante n'est
--   modifiée). Porte de sortie unique : ouvrir UNE fiche (prospect ou client)
--   en lecture seule, avec un motif court obligatoire. Chaque consultation est
--   inscrite ici AVANT que la fiche s'affiche ; si l'inscription échoue (table
--   absente, refus), la fiche ne s'ouvre pas.
--
-- CHANGEMENT
--   1. public.invest_consultations_urgence — journal : qui (e-mail fixé par la
--      base = auth.email(), nom affiché), quand, quelle fiche (type, id, nom
--      au moment de la consultation), motif.
--      RLS :
--        - RESTRICTIVE profero_collaborateurs_seulement (invariant du projet) ;
--        - INSERT (NOUVEAU DROIT) : un utilisateur dont le rôle Invest est
--          « commercial » peut inscrire SES PROPRES consultations
--          (auteur_email = son e-mail de connexion) ;
--        - SELECT (NOUVEAU DROIT) : rôle Invest admin, super_admin ou
--          direction (lecture par la direction, tâche 6) ;
--        - aucune policy UPDATE / DELETE : le journal ne se modifie pas et ne
--          s'efface pas depuis l'application. Le commercial ne relit pas le
--          journal (l'insertion se fait sans relecture).
--      S'appuie sur public.invest_role_courant() (SECURITY DEFINER EXISTANTE,
--      non modifiée). AUCUNE nouvelle fonction SECURITY DEFINER.
--   2. planning_config, clé « invest_blocage_commerciaux » : date de bascule
--      initiale { "date_bascule": "2027-01-04" } (décision de Matthieu du
--      15/12/2026), réglable ensuite dans Réglages Invest → Utilisateurs.
--      Insérée seulement si absente (on conflict do nothing). Sans cette
--      ligne, l'application applique la même date par défaut.
--
-- Jamais invest_dossier_etapes ; aucune policy existante modifiée ; aucune
-- donnée existante modifiée.
--
-- RETOUR ARRIÈRE (le journal est perdu) :
--   drop table public.invest_consultations_urgence;
--   delete from public.planning_config where key = 'invest_blocage_commerciaux';
-- ============================================================================

-- 1. Journal des consultations d'urgence -----------------------------------------------------------
create table public.invest_consultations_urgence (
  id           uuid primary key default gen_random_uuid(),
  cree_le      timestamptz not null default now(),
  auteur_email text not null default auth.email(),
  auteur_nom   text,
  fiche_type   text not null,
  fiche_id     uuid not null,
  fiche_nom    text,
  motif        text not null,
  constraint invest_consultations_urgence_type check (fiche_type in ('prospect', 'client')),
  constraint invest_consultations_urgence_motif check (length(btrim(motif)) between 5 and 200),
  constraint invest_consultations_urgence_longueurs check (
    length(coalesce(auteur_nom, '')) <= 200 and length(coalesce(fiche_nom, '')) <= 200 and length(auteur_email) <= 320
  )
);

create index invest_consultations_urgence_auteur_date on public.invest_consultations_urgence (lower(auteur_email), cree_le desc);

comment on table public.invest_consultations_urgence is
  'Journal des consultations d''urgence d''une fiche (lecture seule) par un commercial bloqué dans la partie Invest. Inscrit par le commercial lui-même avant l''ouverture de la fiche ; lu par admin / direction. Tâche 3b du projet crm-rigueur-commerciaux.';

alter table public.invest_consultations_urgence enable row level security;

create policy profero_collaborateurs_seulement on public.invest_consultations_urgence
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

create policy invest_consultations_urgence_inscription on public.invest_consultations_urgence
  for insert to authenticated
  with check (
    lower(auteur_email) = lower(coalesce((select auth.email()), ''))
    and (select public.invest_role_courant()) = 'commercial'
  );

create policy invest_consultations_urgence_lecture_direction on public.invest_consultations_urgence
  for select to authenticated
  using ((select public.invest_role_courant()) in ('admin', 'super_admin', 'direction'));

revoke all on public.invest_consultations_urgence from public, anon, authenticated;
grant select, insert on public.invest_consultations_urgence to authenticated;
grant select, insert, update, delete on public.invest_consultations_urgence to service_role;

-- 2. Date de bascule initiale ----------------------------------------------------------------------
insert into public.planning_config (key, value, updated_at)
values ('invest_blocage_commerciaux', '{"date_bascule": "2027-01-04"}'::jsonb, now())
on conflict (key) do nothing;
