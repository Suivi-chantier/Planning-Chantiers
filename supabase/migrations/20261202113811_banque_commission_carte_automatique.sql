-- ============================================================================
-- Banque connectée et toutes les factures — tâche 5 : la règle « commission
-- bancaire sur paiement carte à l'étranger » devient AUTOMATIQUE (décision de
-- François du 02/12/2026 : « 3 oui »). Les débits « FRAIS CARTE A L ETRANGER »
-- passent « pas de justificatif attendu » sans confirmation.
--
-- RÉÉCRITURE DE DONNÉE : 1 ligne de banque_regles_justificatif
--   (critere = 'texte', valeur = 'FRAIS CARTE A L ETRANGER',
--   application 'proposition' → 'automatique').
--
-- Garde-fous :
--   - la migration compte d'abord les lignes visées et s'ARRÊTE (exception,
--     rien n'est écrit) s'il n'y en a pas exactement une ;
--   - la ligne est copiée telle quelle dans
--     sauvegarde_20261202_banque_regle_commission_carte avant la mise à jour
--     (RLS + policy RESTRICTIVE profero_collaborateurs_seulement, aucune policy
--     permissive, droits d'anon et authenticated retirés : fermée au
--     navigateur, comme les tables de la banque).
--
-- CE QU'IL NE MODIFIE PAS : aucune autre règle, aucune décision, aucun
-- mouvement, aucune policy existante, aucune fonction.
--
-- Retour arrière :
--   update public.banque_regles_justificatif r set application = s.application,
--     mis_a_jour_le = now()
--   from public.sauvegarde_20261202_banque_regle_commission_carte s where s.id = r.id;
-- ============================================================================

create table public.sauvegarde_20261202_banque_regle_commission_carte (
  like public.banque_regles_justificatif,
  sauvegarde_le timestamptz not null default now()
);
alter table public.sauvegarde_20261202_banque_regle_commission_carte enable row level security;
create policy profero_collaborateurs_seulement on public.sauvegarde_20261202_banque_regle_commission_carte
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
revoke all on table public.sauvegarde_20261202_banque_regle_commission_carte from anon, authenticated;

do $do$
declare
  n integer;
begin
  select count(*) into n from public.banque_regles_justificatif
  where critere = 'texte' and valeur = 'FRAIS CARTE A L ETRANGER' and application = 'proposition';
  if n <> 1 then
    raise exception 'Règle commission carte : % ligne(s) visée(s), 1 attendue — migration arrêtée', n;
  end if;

  insert into public.sauvegarde_20261202_banque_regle_commission_carte
  select r.*, now() from public.banque_regles_justificatif r
  where critere = 'texte' and valeur = 'FRAIS CARTE A L ETRANGER' and application = 'proposition';

  update public.banque_regles_justificatif
  set application = 'automatique', mis_a_jour_le = now()
  where critere = 'texte' and valeur = 'FRAIS CARTE A L ETRANGER' and application = 'proposition';
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'Règle commission carte : % ligne(s) mise(s) à jour, 1 attendue — migration arrêtée', n;
  end if;
end
$do$;
