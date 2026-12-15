-- Appliquée en production le 15/12/2026 (version enregistrée : 20261215172529, attribuée par l'outil d'application) ;
-- contenu ci-dessous identique à ce qui a été appliqué (il cite l'ancien numéro prévu, 20261215180000).
-- 20261215180000_invest_biens_statut_avis — Projet « statut d'un bien = avis du conseiller », tâche 3.
-- Reprise des biens existants selon la correspondance validée par Matthieu le 15/12/2026
-- (docs/projets/statuts-biens-avis.md, « Correspondance proposée pour la reprise »).
--
-- Ce script RÉÉCRIT des données (après sauvegarde) :
--   (a) invest_biens.statut : les 12 anciens statuts deviennent l'un des 4 avis — 122 biens au 15/12/2026 ;
--   (b) invest_biens.visite_data -> offre_achat -> statut : écrit SEULEMENT s'il est vide, pour garder l'étape
--       d'offre de l'ancien statut — 12 biens au 15/12/2026 ;
--   (c) valeur par défaut de la colonne statut : « À analyser » → « À qualifier ».
-- Rien d'autre n'est modifié (ni updated_at, ni chiffres, ni archive_le).
--
-- Garde-fous : (1) arrêt sans rien changer si une valeur de statut inconnue existe, ou si le nombre de biens à
-- reprendre n'est ni 122 (premier passage) ni 0 (déjà fait) ; (2) chaque bien est copié dans la sauvegarde datée
-- AVANT modification, et seul un bien sauvegardé est modifié ; (3) un seul bloc : tout ou rien. Rejouable.
--
-- Retour arrière :
--   update public.invest_biens b set statut = s.statut_avant,
--          visite_data = case when s.offre_ecrite then b.visite_data #- '{offre_achat,statut}' else b.visite_data end
--     from public.sauvegarde_20261215_invest_biens_statut s where s.id = b.id;
--   alter table public.invest_biens alter column statut set default 'À analyser';

create table if not exists public.sauvegarde_20261215_invest_biens_statut (
  id                 uuid primary key,
  statut_avant       text,
  offre_statut_avant text,
  offre_ecrite       boolean not null default false,
  sauvegarde_le      timestamptz not null default now()
);
alter table public.sauvegarde_20261215_invest_biens_statut enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sauvegarde_20261215_invest_biens_statut'
                 and policyname = 'profero_collaborateurs_seulement') then
    create policy profero_collaborateurs_seulement on public.sauvegarde_20261215_invest_biens_statut
      as restrictive for all to authenticated
      using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
  end if;
end $$;
revoke all on public.sauvegarde_20261215_invest_biens_statut from public, anon, authenticated;
comment on table public.sauvegarde_20261215_invest_biens_statut is
  'Sauvegarde du 15/12/2026 : statut des biens et statut de la carte « Offre d''achat » avant la reprise en avis (20261215180000_invest_biens_statut_avis).';

do $$
declare
  n_inconnus integer;
  n integer;
  n_offres integer;
begin
  -- (1) aucune valeur hors correspondance
  select count(*) into n_inconnus from public.invest_biens
   where statut is not null and statut not in (
     'À analyser','Agent contacté','Visite programmée','Visité','À relancer','Proposé à un client',
     'Offre à faire','Offre envoyée','Offre acceptée','En cours d''acquisition','Offre refusée','Abandonné',
     'À qualifier','Intéressant','À négocier','Pas intéressant');
  if n_inconnus > 0 then
    raise exception 'Reprise des statuts arrêtée : % bien(s) avec un statut hors correspondance. Rien n''a été changé.', n_inconnus;
  end if;

  select count(*) into n from public.invest_biens
   where statut is null or statut not in ('À qualifier','Intéressant','À négocier','Pas intéressant');
  if n not in (0, 122) then
    raise exception 'Reprise des statuts arrêtée : % bien(s) à reprendre, 122 attendus (ou 0 si déjà fait). Rien n''a été changé.', n;
  end if;

  select count(*) into n_offres from public.invest_biens
   where statut in ('Offre à faire','Offre envoyée','Offre acceptée','En cours d''acquisition','Offre refusée')
     and coalesce(visite_data->'offre_achat'->>'statut', '') = '';
  if n_offres not in (0, 12) then
    raise exception 'Reprise des statuts arrêtée : % carte(s) « Offre d''achat » à compléter, 12 attendues (ou 0 si déjà fait). Rien n''a été changé.', n_offres;
  end if;
  raise notice 'Reprise des statuts : % bien(s) à reprendre, dont % carte(s) offre à compléter.', n, n_offres;

  -- (2) sauvegarde
  insert into public.sauvegarde_20261215_invest_biens_statut (id, statut_avant, offre_statut_avant, offre_ecrite)
  select id, statut, nullif(visite_data->'offre_achat'->>'statut', ''),
         statut in ('Offre à faire','Offre envoyée','Offre acceptée','En cours d''acquisition','Offre refusée')
           and coalesce(visite_data->'offre_achat'->>'statut', '') = ''
    from public.invest_biens
   where statut is null or statut not in ('À qualifier','Intéressant','À négocier','Pas intéressant')
  on conflict (id) do nothing;

  -- (b) carte « Offre d'achat », seulement si vide
  update public.invest_biens b
     set visite_data = jsonb_set(
           case when jsonb_typeof(b.visite_data) = 'object' then b.visite_data else '{}'::jsonb end,
           '{offre_achat}',
           coalesce(case when jsonb_typeof(b.visite_data->'offre_achat') = 'object' then b.visite_data->'offre_achat' end, '{}'::jsonb)
             || jsonb_build_object('statut', case b.statut
                  when 'Offre à faire' then 'À préparer'
                  when 'Offre envoyée' then 'Envoyée'
                  when 'Offre acceptée' then 'Acceptée'
                  when 'En cours d''acquisition' then 'Acceptée'
                  when 'Offre refusée' then 'Refusée' end),
           true)
    from public.sauvegarde_20261215_invest_biens_statut s
   where s.id = b.id and s.offre_ecrite
     and b.statut in ('Offre à faire','Offre envoyée','Offre acceptée','En cours d''acquisition','Offre refusée')
     and coalesce(b.visite_data->'offre_achat'->>'statut', '') = '';

  -- (a) statut → avis
  update public.invest_biens b
     set statut = case
           when b.statut in ('Offre à faire','Offre envoyée','Offre acceptée','En cours d''acquisition') then 'Intéressant'
           when b.statut = 'Abandonné' then 'Pas intéressant'
           else 'À qualifier' end
    from public.sauvegarde_20261215_invest_biens_statut s
   where s.id = b.id
     and (b.statut is null or b.statut not in ('À qualifier','Intéressant','À négocier','Pas intéressant'));
end $$;

-- (c) nouveau bien : « À qualifier »
alter table public.invest_biens alter column statut set default 'À qualifier';
