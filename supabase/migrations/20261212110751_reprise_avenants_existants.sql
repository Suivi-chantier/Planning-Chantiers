-- ============================================================================
-- Avenants rattachés à leur chantier initial, tâche 7 (12/12/2026) — reprise
-- des avenants déjà créés comme chantiers séparés.
-- Fichier projet : docs/projets/avenants-en-branche.md.
--
-- Accord de François du 12/12/2026 : « oui très bien, pour Montillers ne le
-- rattache pas ». Deux rattachements, et seulement deux :
--   - « Kathleen BILLAUD — Faux plafond entrée » → KATHLEEN T2 ;
--   - « PROD'HOMME LES PONTS DE CE (DEVIS COMPLÉMENTAIRE) » → PROD'HOMME LES
--     PONTS DE CE.
-- Non rattachés : MONTILLERS (DEVIS COMPLÉMENTAIRE) (décision de François),
-- Sablé Île « reprise en T2 » (variante du devis, pas un avenant).
--
-- Seule la colonne chantier_parent_id change (vide → chantier initial). Aucun
-- montant, aucun phasage, aucun statut n'est modifié. Sauvegarde datée de
-- l'état avant reprise des deux lignes, protégée par
-- profero_collaborateurs_seulement.
--
-- Retour arrière :
--   update public.chantiers c set chantier_parent_id = s.chantier_parent_id
--     from public.sauvegarde_20261212_reprise_avenants_chantiers s where s.id = c.id;
-- ============================================================================

do $do$
declare n integer;
begin
  if to_regclass('public.sauvegarde_20261212_reprise_avenants_chantiers') is not null then
    raise exception 'Reprise avenants : table de sauvegarde déjà présente (reprise déjà faite ?), rien n''est modifié';
  end if;
  select count(*) into n from public.chantiers a join public.chantiers p on p.id = case a.id
      when 'kathleen-billaud-—-faux-plafond-entrée-1794385600957' then 'kathleen-t2-1790072111836'
      when 'prodhomme-les-ponts-de-ce-devis-complementaire-1796986560558' then 'prodhomme-les-ponts-de-ce-1796977480088' end
    where a.chantier_parent_id is null and p.chantier_parent_id is null
      and a.archive_le is null and p.archive_le is null
      and a.operation_id = p.operation_id;
  if n <> 2 then raise exception 'Reprise avenants : % couple(s) avenant / chantier initial conforme(s) au lieu de 2, rien n''est modifié', n; end if;
  select count(*) into n from public.chantiers where chantier_parent_id is not null;
  if n <> 0 then raise exception 'Reprise avenants : % chantier(s) déjà rattaché(s) au lieu de 0, rien n''est modifié', n; end if;
end
$do$;

-- 1. Sauvegarde datée ---------------------------------------------------------
create table public.sauvegarde_20261212_reprise_avenants_chantiers (
  like public.chantiers,
  sauvegarde_le timestamptz not null default now()
);
alter table public.sauvegarde_20261212_reprise_avenants_chantiers enable row level security;
create policy profero_collaborateurs_seulement on public.sauvegarde_20261212_reprise_avenants_chantiers
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
revoke all on table public.sauvegarde_20261212_reprise_avenants_chantiers from anon, authenticated;

insert into public.sauvegarde_20261212_reprise_avenants_chantiers
  select c.* from public.chantiers c
  where c.id in ('kathleen-billaud-—-faux-plafond-entrée-1794385600957',
                 'prodhomme-les-ponts-de-ce-devis-complementaire-1796986560558');

-- 2. Rattachements --------------------------------------------------------------
update public.chantiers set chantier_parent_id = 'kathleen-t2-1790072111836'
  where id = 'kathleen-billaud-—-faux-plafond-entrée-1794385600957';
update public.chantiers set chantier_parent_id = 'prodhomme-les-ponts-de-ce-1796977480088'
  where id = 'prodhomme-les-ponts-de-ce-devis-complementaire-1796986560558';

-- 3. Contrôle ---------------------------------------------------------------------
do $do$
declare n integer;
begin
  select count(*) into n from public.sauvegarde_20261212_reprise_avenants_chantiers;
  if n <> 2 then raise exception 'Reprise avenants : % ligne(s) sauvegardée(s) au lieu de 2', n; end if;
  select count(*) into n from public.chantiers where chantier_parent_id is not null;
  if n <> 2 then raise exception 'Reprise avenants : % chantier(s) rattaché(s) au lieu de 2', n; end if;
end
$do$;
