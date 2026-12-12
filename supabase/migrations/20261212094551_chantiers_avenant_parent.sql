-- ============================================================================
-- Avenants rattachés à leur chantier initial, tâche 1 (12/12/2026) — la base
-- sait qu'un chantier est un avenant de tel chantier initial.
-- Fichier projet : docs/projets/avenants-en-branche.md.
--
-- Migration PUREMENT ADDITIVE : une colonne, une contrainte, un index, une
-- fonction de contrôle (SECURITY INVOKER) et son déclencheur. Aucune table
-- créée (donc aucune nouvelle policy), aucune donnée existante lue pour être
-- réécrite ni supprimée, aucune policy, aucun droit, aucune fonction SECURITY
-- DEFINER. Miroir planning_config inchangé (il ne recopie que id, nom,
-- couleur, statut, operation_id, mode_execution et donnees).
--
--   1. chantiers.chantier_parent_id : le chantier initial dont ce chantier est
--      un avenant. Vide = devis classique : tous les chantiers existants
--      restent des devis classiques (aucune valeur écrite).
--      ON DELETE RESTRICT (et non SET NULL) : un chantier n'est jamais
--      supprimé dans l'application (on l'archive). Si une suppression arrivait
--      malgré tout, SET NULL ferait d'un avenant un « devis classique » sans
--      que personne ne le voie ; RESTRICT bloque la suppression du chantier
--      initial tant qu'il a des avenants. Une impossibilité reste visible.
--      CHECK : un chantier n'est pas l'avenant de lui-même.
--   2. Garde-fous vérifiés en fin de transaction (déclencheur de contrainte
--      différé, pour qu'un renommage d'opération propagé en cascade sur le
--      chantier initial et ses avenants ne soit pas refusé à tort) :
--        - pas d'avenant d'avenant : le chantier initial n'est pas lui-même
--          un avenant, et un chantier qui a des avenants ne peut pas devenir
--          un avenant (une seule profondeur de branche) ;
--        - même opération : un avenant appartient à l'opération de son
--          chantier initial.
--      La fonction est SECURITY INVOKER (valeur par défaut, écrite en clair) :
--      elle lit public.chantiers avec les droits de la personne qui écrit, et
--      n'écrit rien.
--
-- Retour arrière :
--   drop trigger chantiers_avenant_garde_fous on public.chantiers;
--   drop function public.chantiers_avenant_garde_fous();
--   alter table public.chantiers drop column chantier_parent_id;
-- (aucune donnée antérieure n'était stockée dans cette colonne).
-- ============================================================================

-- ─── 1. Colonne, contrainte, index ──────────────────────────────────────────
alter table public.chantiers
  add column if not exists chantier_parent_id text null
    references public.chantiers(id) on update cascade on delete restrict,
  add constraint chantiers_parent_pas_soi_meme
    check (chantier_parent_id is null or chantier_parent_id <> id);
create index if not exists chantiers_chantier_parent_id_idx on public.chantiers (chantier_parent_id);

-- ─── 2. Garde-fous : pas d'avenant d'avenant, même opération ────────────────
create function public.chantiers_avenant_garde_fous()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  ligne  record;
  parent record;
begin
  -- État courant de la ligne (fin de transaction).
  select c.id, c.operation_id, c.chantier_parent_id
    into ligne
    from public.chantiers c where c.id = new.id;
  if not found then
    return null;
  end if;

  if ligne.chantier_parent_id is not null then
    select c.id, c.operation_id, c.chantier_parent_id
      into parent
      from public.chantiers c where c.id = ligne.chantier_parent_id;
    if found then
      if parent.chantier_parent_id is not null then
        raise exception 'Avenant d''avenant interdit : le chantier initial % est lui-même un avenant (rattacher % au chantier initial %).',
          parent.id, ligne.id, parent.chantier_parent_id
          using errcode = 'check_violation';
      end if;
      if parent.operation_id is distinct from ligne.operation_id then
        raise exception 'Un avenant appartient à l''opération de son chantier initial : % est dans l''opération %, son chantier initial % dans l''opération %.',
          ligne.id, ligne.operation_id, parent.id, parent.operation_id
          using errcode = 'check_violation';
      end if;
    end if;
  end if;

  if exists (select 1 from public.chantiers a where a.chantier_parent_id = ligne.id) then
    if ligne.chantier_parent_id is not null then
      raise exception 'Avenant d''avenant interdit : % a déjà des avenants, il ne peut pas devenir l''avenant de %.',
        ligne.id, ligne.chantier_parent_id
        using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.chantiers a
                where a.chantier_parent_id = ligne.id
                  and a.operation_id is distinct from ligne.operation_id) then
      raise exception 'Le chantier initial % ne peut pas changer d''opération sans ses avenants.',
        ligne.id
        using errcode = 'check_violation';
    end if;
  end if;

  return null;
end;
$$;

create constraint trigger chantiers_avenant_garde_fous
  after insert or update of chantier_parent_id, operation_id on public.chantiers
  deferrable initially deferred
  for each row execute function public.chantiers_avenant_garde_fous();
