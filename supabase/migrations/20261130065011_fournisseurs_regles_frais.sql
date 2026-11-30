-- Rapprochement factures (tâche 4, cahier §6 cas 7) : règles d'affectation
-- automatique des frais de facture, par fournisseur, dans
-- fournisseurs.regles_numero.regles_frais (clé du libellé → classement) :
--   REXEL    : « P.F.A. »                          → frais généraux
--   Partedis : « FRAIS FACTURATION » → frais généraux ; « PORT » → chantier du BL
--   ZOLPAN   : « FFVDF »                           → frais généraux
-- Libellé comparé sans casse, accents ni points (module classementFrais.mjs).
--
-- Réécriture de TROIS lignes (ajout d'une clé au jsonb existant, les autres
-- clés sont conservées). Sauvegarde de l'avant :
-- public.sauvegarde_20261128_fournisseurs_regles_frais.
-- Retour arrière : remettre regles_numero depuis la sauvegarde.

create table public.sauvegarde_20261128_fournisseurs_regles_frais as
select id, nom, regles_numero, now() as sauvegarde_le
from public.fournisseurs
where (id, nom) in (
  ('5803ab46-0400-443b-8ec9-40840c6efa82'::uuid, 'REXEL'),
  ('ea6f55a3-d762-49ed-b439-80fd386c1797'::uuid, 'Partedis'),
  ('a204ae78-317d-4647-88e4-6794bc7f4189'::uuid, 'ZOLPAN'));

alter table public.sauvegarde_20261128_fournisseurs_regles_frais enable row level security;
create policy profero_collaborateurs_seulement on public.sauvegarde_20261128_fournisseurs_regles_frais
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

do $$
declare n int; total int := 0;
begin
  if (select count(*) from public.sauvegarde_20261128_fournisseurs_regles_frais) <> 3 then
    raise exception 'Sauvegarde incomplète : 3 fournisseurs attendus';
  end if;
  update public.fournisseurs
     set regles_numero = coalesce(regles_numero, '{}'::jsonb) || '{"regles_frais":{"P.F.A.":"frais_generaux"}}'::jsonb
   where id = '5803ab46-0400-443b-8ec9-40840c6efa82' and nom = 'REXEL' and not (coalesce(regles_numero, '{}'::jsonb) ? 'regles_frais');
  get diagnostics n = row_count; total := total + n;
  update public.fournisseurs
     set regles_numero = coalesce(regles_numero, '{}'::jsonb) || '{"regles_frais":{"FRAIS FACTURATION":"frais_generaux","PORT":"chantier_bl"}}'::jsonb
   where id = 'ea6f55a3-d762-49ed-b439-80fd386c1797' and nom = 'Partedis' and not (coalesce(regles_numero, '{}'::jsonb) ? 'regles_frais');
  get diagnostics n = row_count; total := total + n;
  update public.fournisseurs
     set regles_numero = coalesce(regles_numero, '{}'::jsonb) || '{"regles_frais":{"FFVDF":"frais_generaux"}}'::jsonb
   where id = 'a204ae78-317d-4647-88e4-6794bc7f4189' and nom = 'ZOLPAN' and not (coalesce(regles_numero, '{}'::jsonb) ? 'regles_frais');
  get diagnostics n = row_count; total := total + n;
  if total <> 3 then raise exception 'Fournisseurs mis à jour : % au lieu de 3', total; end if;
end $$;
