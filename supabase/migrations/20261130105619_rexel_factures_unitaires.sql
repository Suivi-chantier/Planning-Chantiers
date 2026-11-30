-- Rapprochement factures (tâche 14, cahier §6 cas 2) : factures Rexel comptant
-- à l'unité (série 4900681xx, « Paiement au comptant. Tient lieu de bon de
-- livraison »). Rexel reste « recapitulative » (facture mensuelle) ; une
-- facture à l'unité est traitée comme « par_livraison » (1 facture = 1 BL,
-- aucun autre achat du mois déclaré absent de la facture).
-- Règle fournisseur regles_numero.factures_unitaires :
--   numero   : n° de facture de la série à l'unité (agence 4900 + 5 chiffres ;
--              les factures mensuelles commencent par 96 ou 99) ;
--   comptant : « Paiement au comptant » avec un seul BL suffit aussi.
-- Lu par src/Renovation/factureUnitaire.mjs.
--
-- Réécriture d'UNE ligne (fournisseur REXEL), ajout d'une clé. Sauvegarde de
-- l'avant : public.sauvegarde_20261130_fournisseur_rexel_unitaires.
-- Retour arrière : remettre regles_numero depuis la sauvegarde.

create table public.sauvegarde_20261130_fournisseur_rexel_unitaires as
select id, nom, regles_numero, now() as sauvegarde_le
from public.fournisseurs
where id = '5803ab46-0400-443b-8ec9-40840c6efa82' and nom = 'REXEL';

alter table public.sauvegarde_20261130_fournisseur_rexel_unitaires enable row level security;
create policy profero_collaborateurs_seulement on public.sauvegarde_20261130_fournisseur_rexel_unitaires
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

do $$
declare n int;
begin
  if (select count(*) from public.sauvegarde_20261130_fournisseur_rexel_unitaires) <> 1 then
    raise exception 'Sauvegarde incomplète : 1 fournisseur REXEL attendu';
  end if;
  update public.fournisseurs
     set regles_numero = coalesce(regles_numero, '{}'::jsonb)
       || jsonb_build_object('factures_unitaires', jsonb_build_object('numero', '^4900\d{5}$', 'comptant', true))
   where id = '5803ab46-0400-443b-8ec9-40840c6efa82' and nom = 'REXEL'
     and type_facturation = 'recapitulative'
     and not (coalesce(regles_numero, '{}'::jsonb) ? 'factures_unitaires');
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Fournisseurs mis à jour : % au lieu de 1', n; end if;
end $$;
