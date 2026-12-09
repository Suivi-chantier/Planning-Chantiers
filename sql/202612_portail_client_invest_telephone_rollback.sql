-- Retour arrière : portail client Invest — téléphone à vérifier (migration 20261209180000).
-- Le client corrige de nouveau son téléphone directement dans sa fiche (comportement d'avant).
-- Les demandes de changement de téléphone (section « telephone ») sont supprimées : en
-- attente ou traitées, elles n'ont plus de sens sans le circuit de validation. Les
-- conserver d'abord si besoin :
--   create table public.sauvegarde_202612_portail_telephone as
--     select * from public.invest_portail_reponses where section = 'telephone';
--   (et lui poser la policy profero_collaborateurs_seulement).
drop function if exists public.invest_traiter_telephone_portail(uuid, boolean, text);
drop index if exists public.invest_portail_reponses_telephone_attente_uniq;
delete from public.invest_portail_reponses where section = 'telephone';
alter table public.invest_portail_reponses drop constraint invest_portail_reponses_section_check;
alter table public.invest_portail_reponses add constraint invest_portail_reponses_section_check
  check (section in ('foyer', 'flux', 'patrimoine', 'dettes', 'objectifs'));
create or replace function public.portail_maj_telephone(p_telephone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare cid uuid := public.portail_client_id(); t text := btrim(coalesce(p_telephone, ''));
begin
  if cid is null then raise exception 'Accès refusé' using errcode = '42501'; end if;
  if t !~ '^[0-9+ ().-]{6,25}$' then raise exception 'Numéro de téléphone invalide' using errcode = '22023'; end if;
  update public.invest_clients set telephone = t where id = cid;
end;
$$;
revoke all on function public.portail_maj_telephone(text) from public, anon;
grant execute on function public.portail_maj_telephone(text) to authenticated;
