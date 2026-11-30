-- ============================================================================
-- Opportunités investisseurs — accès : ajoute la page « opportunites » à la
-- configuration planning_config.access_pages_invest. À appliquer APRÈS la
-- migration supabase/migrations/20261130150000_invest_opportunites.sql,
-- dans le SQL Editor de Supabase. Idempotent.
--
-- POURQUOI : la liste enregistrée en base remplace la liste par défaut du code
-- pour chaque rôle (sauf admin pour l'affichage de la page, par auto-grant).
-- Mais la base (policies, invest_peut_voir('opportunites')) lit cette
-- configuration SANS auto-grant : sans ce fichier, personne, administrateur
-- compris, ne lit les tables d'opportunités.
--
-- CE QU'IL FAIT : pour chaque rôle déjà présent dans la configuration
-- (direction, commercial, conseiller, et admin / super_admin, y compris leurs
-- variantes historiques « Direction », « Admin »…), ajoute « opportunites » en
-- fin de liste si absente. Il ne retire RIEN, ne crée aucun rôle, ne touche
-- aucune autre clé de planning_config. Les rôles agent_edl et autres ne
-- reçoivent rien.
-- Retour arrière : voir la fin du fichier.
-- ============================================================================

begin;

do $do$
begin
  if not exists (select 1 from public.planning_config where key = 'access_pages_invest') then
    raise exception 'access_pages_invest absente de planning_config : on ne crée pas une matrice partielle.';
  end if;
end
$do$;

-- Trace de la valeur avant modification (journaux Postgres).
do $do$
declare avant jsonb;
begin
  select value into avant from public.planning_config where key = 'access_pages_invest';
  raise notice 'access_pages_invest AVANT = %', avant::text;
end
$do$;

update public.planning_config pc
   set value = (
         select jsonb_object_agg(
                  e.key,
                  case
                    when e.key in ('admin', 'Admin', 'super_admin', 'Super Admin',
                                   'direction', 'Direction', 'commercial', 'Commercial',
                                   'conseiller', 'Conseiller')
                         and jsonb_typeof(e.value) = 'array'
                         and not (e.value ? 'opportunites')
                      then e.value || '["opportunites"]'::jsonb
                    else e.value
                  end)
           from jsonb_each(pc.value) as e(key, value)),
       updated_at = now()
 where pc.key = 'access_pages_invest'
   and jsonb_typeof(pc.value) = 'object';

-- Contrôle : une ligne par rôle, « opportunites » = true pour ceux ci-dessus.
select r.role, (r.pages ? 'opportunites') as opportunites, jsonb_array_length(r.pages) as nb_pages
  from public.planning_config pc, jsonb_each(pc.value) as r(role, pages)
 where pc.key = 'access_pages_invest'
 order by r.role;

commit;

-- ── RETOUR ARRIÈRE ──────────────────────────────────────────────────────────
-- update public.planning_config pc
--    set value = (select jsonb_object_agg(e.key,
--                   case when jsonb_typeof(e.value) = 'array' then e.value - 'opportunites' else e.value end)
--                 from jsonb_each(pc.value) as e(key, value)),
--        updated_at = now()
--  where pc.key = 'access_pages_invest';
