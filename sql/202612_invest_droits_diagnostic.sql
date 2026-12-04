-- LECTURE SEULE — rien n'est modifié. À passer dans l'éditeur SQL Supabase.
-- Objet : repérer les comptes Invest que la PR « rôle inconnu → aucune page » bloquerait.

-- 0) Type réel de utilisateurs.branches (text[] ou jsonb) : conditionne les requêtes suivantes.
select data_type, udt_name from information_schema.columns
where table_schema='public' and table_name='utilisateurs' and column_name in ('branches','role','actif');

-- 1) Inventaire des rôles portés par les comptes ayant la branche invest.
select role, count(*) as comptes
from public.utilisateurs u
where ('|' || regexp_replace(u.branches::text, '[^a-zA-Z0-9_]+', '|', 'g') || '|') like '%|invest|%'
group by role order by comptes desc;

-- 2) Comptes bloqués par la PR : rôle vide, ou absent de la matrice des pages Invest.
--    (la matrice est planning_config.access_pages_invest ; sinon les défauts du code :
--     admin, direction, commercial, conseiller)
with cfg as (select value from public.planning_config where key='access_pages_invest'),
roles_ok as (
  select unnest(array['admin','super_admin','administrateur','direction','commercial','conseiller']) as r
  union select jsonb_object_keys(value) from cfg where jsonb_typeof(value)='object'
)
select u.id, u.email, u.role, u.branches, u.actif
from public.utilisateurs u
where ('|' || regexp_replace(u.branches::text, '[^a-zA-Z0-9_]+', '|', 'g') || '|') like '%|invest|%'
  and (coalesce(trim(u.role),'')='' or lower(replace(u.role,' ','_')) not in (select lower(r) from roles_ok))
order by u.actif desc, u.role;

-- 3) Règles Supabase réellement actives : fonctions d'aide présentes ?
select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and proname in ('est_collaborateur_actif','invest_role_courant','invest_peut_voir');

-- 4) Politiques RLS actives sur les tables Invest, et celles qui utilisent ces fonctions.
select tablename, policyname, cmd, permissive, roles, qual
from pg_policies
where schemaname='public' and tablename like 'invest\_%' escape '\'
order by tablename, policyname;

-- 5) Tables Invest SANS RLS activée (deny-by-default non garanti).
select c.relname as table_sans_rls
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r' and c.relname like 'invest\_%' escape '\'
  and not c.relrowsecurity;
