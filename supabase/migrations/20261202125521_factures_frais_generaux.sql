-- ============================================================================
-- Banque connectée et toutes les factures — tâche 6 : factures hors chantier
-- (frais généraux : loyer, assurance, téléphone, carburant, logiciels…).
--
-- CE QUE CE FICHIER CRÉE (rien d'autre)
--   - factures.nature : 'chantier' (défaut, valeur de TOUTES les factures
--     existantes) ou 'frais_generaux' ;
--   - factures.categorie_fg : catégorie d'une facture de frais généraux, liste
--     FERMÉE (même liste que src/Renovation/facturesFraisGeneraux.mjs,
--     contrôlée par scripts/verif-factures-frais-generaux.mjs). Obligatoire
--     pour une facture de frais généraux, toujours vide pour une facture de
--     chantier ;
--   - un index (nature, date_facture) pour la liste filtrée par mois ;
--   - une fonction de déclencheur (NON SECURITY DEFINER) et 4 déclencheurs
--     qui REFUSENT toute liaison BL, tout frais, tout coût chantier et toute
--     imputation d'avoir rattachés à une facture de frais généraux : une
--     facture hors chantier n'entre jamais dans un coût chantier, même par
--     erreur ou par une fonction existante.
--
-- CE QU'IL NE MODIFIE PAS
--   Aucune donnée existante (colonnes ajoutées avec défaut constant : les 16
--   factures existantes deviennent 'chantier', catégorie vide). Aucune table
--   nouvelle, aucune policy, aucun droit : les colonnes héritent des policies
--   existantes de `factures` (bureau_all + profero_collaborateurs_seulement).
--   Aucune fonction existante modifiée, aucun SECURITY DEFINER.
--
-- Retour arrière : sql/202612_factures_frais_generaux_rollback.sql
-- Vérification  : node scripts/verif-factures-frais-generaux.mjs (sur GitHub)
-- ============================================================================

alter table public.factures
  add column if not exists nature text not null default 'chantier';

alter table public.factures
  add column if not exists categorie_fg text;

alter table public.factures
  add constraint factures_nature_check
  check (nature in ('chantier', 'frais_generaux'));

alter table public.factures
  add constraint factures_categorie_fg_check
  check (categorie_fg is null or categorie_fg in (
    'loyer', 'assurance', 'telephone_internet', 'carburant', 'logiciel_abonnement',
    'banque', 'honoraires', 'vehicule', 'energie', 'fournitures_bureau',
    'formation', 'publicite', 'outillage', 'autre'
  ));

alter table public.factures
  add constraint factures_categorie_fg_nature_check
  check ((nature = 'frais_generaux') = (categorie_fg is not null));

create index if not exists factures_nature_date_idx
  on public.factures (nature, date_facture);

comment on column public.factures.nature is
  'chantier (défaut) ou frais_generaux. Une facture de frais généraux n''a ni BL, ni frais, ni coût chantier (déclencheurs factures_frais_generaux_sans_cout).';
comment on column public.factures.categorie_fg is
  'Catégorie de frais généraux (liste fermée, src/Renovation/facturesFraisGeneraux.mjs). Vide pour une facture de chantier.';

-- Garde-fou : rien de ce qui alimente un coût chantier ne peut être rattaché
-- à une facture de frais généraux.
create or replace function public.refuser_cout_facture_frais_generaux()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.facture_id is not null and exists (
    select 1 from public.factures f
    where f.id = new.facture_id and f.nature = 'frais_generaux'
  ) then
    raise exception 'Facture de frais généraux : aucune liaison BL, aucun frais ni coût chantier (table %).', tg_table_name
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger factures_frais_generaux_sans_cout
  before insert or update of facture_id on public.facture_bl
  for each row execute function public.refuser_cout_facture_frais_generaux();

create trigger factures_frais_generaux_sans_cout
  before insert or update of facture_id on public.facture_frais
  for each row execute function public.refuser_cout_facture_frais_generaux();

create trigger factures_frais_generaux_sans_cout
  before insert or update of facture_id on public.facture_couts_chantiers
  for each row execute function public.refuser_cout_facture_frais_generaux();

create trigger factures_frais_generaux_sans_cout
  before insert or update of facture_id on public.avoirs_fournisseurs_imputations
  for each row execute function public.refuser_cout_facture_frais_generaux();

-- Et dans l'autre sens : une facture déjà liée à des BL, des frais, des coûts
-- chantier ou des imputations d'avoir ne peut pas devenir « frais généraux ».
create or replace function public.refuser_facture_liee_en_frais_generaux()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.nature = 'frais_generaux' and old.nature is distinct from 'frais_generaux' and (
       exists (select 1 from public.facture_bl x where x.facture_id = new.id)
    or exists (select 1 from public.facture_frais x where x.facture_id = new.id)
    or exists (select 1 from public.facture_couts_chantiers x where x.facture_id = new.id)
    or exists (select 1 from public.avoirs_fournisseurs_imputations x where x.facture_id = new.id)
  ) then
    raise exception 'Cette facture est déjà liée à des BL, frais ou coûts chantier : elle ne peut pas passer en frais généraux.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger factures_frais_generaux_sans_liaison
  before update of nature on public.factures
  for each row execute function public.refuser_facture_liee_en_frais_generaux();
