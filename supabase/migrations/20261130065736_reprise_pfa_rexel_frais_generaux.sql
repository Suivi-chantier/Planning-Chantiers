-- Rapprochement factures (tâche 4, suite) : reprise décidée par François le
-- 30/11/2026 (« oui reprends les 3 P.F.A. en frais généraux »).
-- Trois frais « P.F.A. » Rexel de 9,90 € HT, sur factures déjà validées
-- (960676175, 961106792, 960262757), avaient été imputés à un chantier.
-- Ils passent en frais généraux : facture_frais réécrit (imputation,
-- chantier_id, justification) et la ligne de coût chantier correspondante
-- (facture_couts_chantiers, nature 'frais') supprimée.
-- Chantiers touchés : FOURMOND 001, FOURMOND 101, TOURBOUTON 102 : −9,90 € chacun.
-- Sauvegarde : public.sauvegarde_20261130_pfa_rexel (lignes avant, en jsonb).
-- Retour arrière : réinsérer les coûts et remettre les frais depuis la sauvegarde.

create table public.sauvegarde_20261130_pfa_rexel as
select 'facture_frais'::text as table_source, x.id, to_jsonb(x) as ligne, now() as sauvegarde_le
from public.facture_frais x
where x.id in ('6e296041-63b0-4356-adf3-2bd9eac29645','46d605a8-db4c-4651-8f71-c1ff3231f7d5','25bfce06-cdc6-4ede-8e83-0532cc644e5a')
union all
select 'facture_couts_chantiers', c.id, to_jsonb(c), now()
from public.facture_couts_chantiers c
where c.facture_frais_id in ('6e296041-63b0-4356-adf3-2bd9eac29645','46d605a8-db4c-4651-8f71-c1ff3231f7d5','25bfce06-cdc6-4ede-8e83-0532cc644e5a');

alter table public.sauvegarde_20261130_pfa_rexel enable row level security;
create policy profero_collaborateurs_seulement on public.sauvegarde_20261130_pfa_rexel
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

do $$
declare n int;
begin
  if (select count(*) from public.sauvegarde_20261130_pfa_rexel) <> 6 then
    raise exception 'Sauvegarde incomplète : 6 lignes attendues (3 frais + 3 coûts)';
  end if;
  delete from public.facture_couts_chantiers
   where nature = 'frais' and montant_ht = 9.90
     and facture_frais_id in ('6e296041-63b0-4356-adf3-2bd9eac29645','46d605a8-db4c-4651-8f71-c1ff3231f7d5','25bfce06-cdc6-4ede-8e83-0532cc644e5a');
  get diagnostics n = row_count;
  if n <> 3 then raise exception 'Coûts supprimés : % au lieu de 3', n; end if;
  update public.facture_frais
     set imputation = 'frais_generaux', chantier_id = null,
         justification = 'P.F.A. Rexel : frais du compte, repris en frais généraux (décision du 30/11/2026)'
   where libelle = 'P.F.A.' and montant_ht = 9.90 and imputation = 'chantier'
     and id in ('6e296041-63b0-4356-adf3-2bd9eac29645','46d605a8-db4c-4651-8f71-c1ff3231f7d5','25bfce06-cdc6-4ede-8e83-0532cc644e5a');
  get diagnostics n = row_count;
  if n <> 3 then raise exception 'Frais repris : % au lieu de 3', n; end if;
end $$;
