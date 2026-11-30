-- Accès : page « Commandes » retirée du menu de admin, conducteur et comptable
-- (décision de François du 30/11/2026 : « oui retire la du menu pour les
-- trois » ; les corrections d'achats se font dans « Saisie commande »).
-- La page reste dans l'appli et peut être redonnée dans Réglages → Accès.
-- Les autres rôles ne changent pas (super_admin, sans utilisateur, la garde).
-- Sauvegarde de la configuration avant changement ; retour arrière : recopier
-- « avant » dans planning_config.value.

create table public.sauvegarde_20261130_acces_commandes (
  table_source text not null, cle text not null, avant jsonb not null,
  sauvegarde_le timestamptz not null default now()
);
alter table public.sauvegarde_20261130_acces_commandes enable row level security;
create policy profero_collaborateurs_seulement on public.sauvegarde_20261130_acces_commandes
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
create policy sauvegarde_lecture_bureau on public.sauvegarde_20261130_acces_commandes
  for select to authenticated using ((select not public.est_ouvrier()));

insert into public.sauvegarde_20261130_acces_commandes (table_source, cle, avant)
select 'planning_config', key, value from public.planning_config where key = 'access_pages_renovation';

update public.planning_config set value = (
  select jsonb_object_agg(k, case when k in ('admin', 'conducteur', 'comptable')
    then (select coalesce(jsonb_agg(e), '[]'::jsonb) from jsonb_array_elements(v) e where e <> '"commandes"'::jsonb)
    else v end)
  from jsonb_each(value) as t(k, v)), updated_at = now()
where key = 'access_pages_renovation';
