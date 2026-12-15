-- Appliquée en production le 15/12/2026 (version enregistrée : 20261215110725, attribuée par l'outil d'application) ;
-- contenu ci-dessous identique à ce qui a été appliqué (il cite l'ancien numéro prévu, 20261215100000).
-- 20261215100000_invest_prospects_responsable_unifie — Projet « CRM rigueur commerciaux », tâche 1b.
-- Un seul nom pour Matthieu comme responsable de prospects : « Matthieu » devient « Matthieu Fumoleau »
-- (nom déjà utilisé par 22 prospects et par tous les clients du CRM). Accord de Matthieu le 15/12/2026.
--
-- Ce script RÉÉCRIT une colonne (après sauvegarde). Lignes touchées : invest_prospects dont responsable vaut
-- exactement 'Matthieu' — 14 au 15/12/2026 (4 visibles, 10 supprimées). Rien d'autre n'est modifié.
--
-- Garde-fous : (1) si le nombre de lignes trouvées n'est ni 14 (premier passage) ni 0 (déjà fait), arrêt sans rien
-- changer ; (2) chaque ligne est copiée dans la sauvegarde datée AVANT modification, et seule une ligne sauvegardée
-- est modifiée ; (3) un seul bloc : tout ou rien. Rejouable : un second passage ne fait rien.
--
-- Retour arrière :
--   update public.invest_prospects p set responsable = s.responsable_avant
--     from public.sauvegarde_20261215_invest_prospects_responsable s where s.id = p.id;

create table if not exists public.sauvegarde_20261215_invest_prospects_responsable (
  id                uuid primary key,
  responsable_avant text not null,
  sauvegarde_le     timestamptz not null default now()
);
alter table public.sauvegarde_20261215_invest_prospects_responsable enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sauvegarde_20261215_invest_prospects_responsable'
                 and policyname = 'profero_collaborateurs_seulement') then
    create policy profero_collaborateurs_seulement on public.sauvegarde_20261215_invest_prospects_responsable
      as restrictive for all to authenticated
      using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
  end if;
end $$;
revoke all on public.sauvegarde_20261215_invest_prospects_responsable from public, anon, authenticated;
comment on table public.sauvegarde_20261215_invest_prospects_responsable is
  'Sauvegarde du 15/12/2026 : responsable « Matthieu » des prospects avant unification en « Matthieu Fumoleau » (20261215100000_invest_prospects_responsable_unifie).';

do $$
declare
  n integer;
begin
  select count(*) into n from public.invest_prospects where responsable = 'Matthieu';
  if n not in (0, 14) then
    raise exception 'Unification du responsable arrêtée : % ligne(s) trouvée(s), 14 attendues (ou 0 si déjà fait). Rien n''a été changé.', n;
  end if;
  raise notice 'Unification du responsable : % ligne(s) à sauvegarder puis renommer.', n;

  insert into public.sauvegarde_20261215_invest_prospects_responsable (id, responsable_avant)
  select id, responsable from public.invest_prospects where responsable = 'Matthieu'
  on conflict (id) do nothing;

  update public.invest_prospects p set responsable = 'Matthieu Fumoleau'
   where p.responsable = 'Matthieu'
     and exists (select 1 from public.sauvegarde_20261215_invest_prospects_responsable s where s.id = p.id);
end $$;
