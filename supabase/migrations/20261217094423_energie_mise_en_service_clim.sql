-- ============================================================================
-- Profero Énergie, tâche 4 — fiches de mise en service clim
-- (docs/projets/profero-energie.md, étape 4).
--
-- Additive : une seule table nouvelle, public.chantier_mises_en_service_clim,
-- son index, son déclencheur de date de mise à jour (fonction EXISTANTE
-- public.set_updated_at(), ordinaire, pas SECURITY DEFINER), ses droits et ses
-- règles d'accès. Aucune table, fonction ni règle existante n'est modifiée.
--
-- Choix :
--   - chantier_id → chantiers ON DELETE RESTRICT : convention des tables
--     métier rattachées à un chantier (securite_fiches, division_*) ; une fiche
--     de mise en service est une trace réglementaire, elle ne doit pas
--     disparaître avec un chantier effacé par erreur (les chantiers
--     s'archivent, ils ne se suppriment pas).
--   - plusieurs fiches par chantier (pas d'unicité) : on peut refaire une mise
--     en service, l'ancienne reste consultable (règle du projet).
--   - jsonb pour le matériel (liste de longueur variable d'unités) et pour les
--     groupes fluide / étanchéité / tirage au vide / mesures / technicien,
--     comme securite_fiches (intervenants, reponses) : une fiche = une ligne,
--     ce qui permettra à la tâche 5 de figer la fiche signée en un bloc
--     (empreinte, verrouillage). La date d'intervention reste une colonne
--     (tri et liste).
--   - statut : 'brouillon' seulement ; la tâche 5 ajoutera l'état signé et le
--     verrouillage en base.
--
-- Accès : même schéma que public.securite_fiches (fiche sécurité chantier) et
-- public.chantiers, côté bureau :
--   - droits SQL : rien pour anon ; lecture, création, modification pour
--     authenticated ; ni suppression ni TRUNCATE ;
--   - RLS + policy RESTRICTIVE profero_collaborateurs_seulement (invariant) ;
--   - policy permissive « bureau » (tous les collaborateurs sauf les
--     ouvriers), identique à "securite fiches bureau". Les ouvriers n'y ont pas
--     accès (la fiche se saisit au bureau, l'espace Énergie est réservé à
--     l'admin).
-- ============================================================================

create table public.chantier_mises_en_service_clim (
  id                uuid primary key default gen_random_uuid(),
  chantier_id       text not null references public.chantiers(id) on delete restrict,
  statut            text not null default 'brouillon' check (statut in ('brouillon')),
  date_intervention date,
  unites            jsonb not null default '[]'::jsonb check (jsonb_typeof(unites) = 'array'),
  fluide            jsonb not null default '{}'::jsonb check (jsonb_typeof(fluide) = 'object'),
  etancheite        jsonb not null default '{}'::jsonb check (jsonb_typeof(etancheite) = 'object'),
  tirage_vide       jsonb not null default '{}'::jsonb check (jsonb_typeof(tirage_vide) = 'object'),
  mesures           jsonb not null default '{}'::jsonb check (jsonb_typeof(mesures) = 'object'),
  technicien        jsonb not null default '{}'::jsonb check (jsonb_typeof(technicien) = 'object'),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        text,
  updated_by        text
);

comment on table public.chantier_mises_en_service_clim is
  'Profero Énergie : fiches de mise en service clim d''un chantier (brouillon ; signature et PDF : tâche 5).';

create index chantier_mises_en_service_clim_chantier_idx
  on public.chantier_mises_en_service_clim (chantier_id, created_at desc);

create trigger chantier_mises_en_service_clim_updated_at
  before update on public.chantier_mises_en_service_clim
  for each row execute function public.set_updated_at();

-- Droits SQL (modèle securite_fiches) : rien pour anon, pas de DELETE ni TRUNCATE.
revoke all on public.chantier_mises_en_service_clim from anon, authenticated;
grant select, insert, update on public.chantier_mises_en_service_clim to authenticated;

-- RLS
alter table public.chantier_mises_en_service_clim enable row level security;

-- garde-fou commun (invariant « réservé aux collaborateurs »)
create policy profero_collaborateurs_seulement on public.chantier_mises_en_service_clim
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

-- bureau (tous les collaborateurs sauf les ouvriers), identique à "securite fiches bureau"
create policy "mise en service clim bureau" on public.chantier_mises_en_service_clim
  for all to authenticated
  using ((select not public.est_ouvrier())) with check ((select not public.est_ouvrier()));
