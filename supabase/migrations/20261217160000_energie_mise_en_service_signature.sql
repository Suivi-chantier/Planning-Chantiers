-- ============================================================================
-- Profero Énergie, tâche 5 — signature du client, verrouillage de la fiche de
-- mise en service clim (docs/projets/profero-energie.md, étape 5).
--
-- Règle du projet : « La fiche de mise en service signée ne se modifie plus
-- après signature (on peut en refaire une nouvelle, l'ancienne reste
-- consultable). »
--
-- Ce que fait la migration, sur la seule table
-- public.chantier_mises_en_service_clim (créée par la tâche 4) :
--   1. colonnes nouvelles (toutes vides pour les fiches existantes) :
--        contenu_signe        contenu figé au moment de la signature ;
--        empreinte            sha256 de ce contenu (sérialisation canonique,
--                             comme la fiche sécurité, securiteVersion.mjs) ;
--        signature_client     { nom, image } — image = data URL PNG, stockée
--                             DANS la ligne (aucun bucket, aucune table
--                             nouvelle, donc aucune règle d'accès nouvelle) ;
--        signature_technicien { nom, image } facultative ;
--        signee_le            heure de la base au moment de la signature ;
--        signee_par           compte qui a fait signer ;
--        refait_depuis        fiche signée que celle-ci refait (« Refaire une
--                             mise en service »), l'ancienne restant en place ;
--   2. contrôle de statut remplacé : 'brouillon' ou 'signee' (au lieu de
--      'brouillon' seul) ; une fiche signée porte forcément contenu,
--      empreinte, signature du client et heure ; taille des images bornée ;
--   3. déclencheurs d'immuabilité ORDINAIRES (plpgsql, search_path vide, PAS
--      SECURITY DEFINER), sur le modèle de securite_fiche_verrouillee :
--        - une fiche se crée toujours en brouillon ;
--        - passage brouillon → signée : seules les colonnes de signature
--          changent, et le contenu figé doit être celui de la ligne ;
--        - une fiche signée ne peut plus être ni modifiée ni supprimée ;
--        - TRUNCATE refusé.
--
-- Aucune donnée n'est réécrite (0 ligne dans la table le 17/12/2026, vérifié
-- avant application). Aucun droit (grant), aucune règle d'accès (policy),
-- aucune fonction SECURITY DEFINER, aucun bucket. Les droits existants de la
-- table (authenticated : lecture, ajout, modification ; ni suppression ni
-- TRUNCATE) couvrent les colonnes ajoutées.
-- Retour arrière : sql/202612_energie_mise_en_service_signature_rollback.sql
-- ============================================================================

-- 1. Colonnes
alter table public.chantier_mises_en_service_clim
  add column contenu_signe        jsonb,
  add column empreinte            text,
  add column signature_client     jsonb,
  add column signature_technicien jsonb,
  add column signee_le            timestamptz,
  add column signee_par           text,
  add column refait_depuis        uuid references public.chantier_mises_en_service_clim(id) on delete restrict;

-- 2. Contrôles
alter table public.chantier_mises_en_service_clim
  drop constraint chantier_mises_en_service_clim_statut_check;

alter table public.chantier_mises_en_service_clim
  add constraint chantier_mises_en_service_clim_statut_check
    check (statut in ('brouillon', 'signee')),
  add constraint chantier_mises_en_service_clim_signee_complete
    check (statut <> 'signee' or (
      contenu_signe is not null and jsonb_typeof(contenu_signe) = 'object'
      and empreinte is not null and signee_le is not null
      and signature_client is not null and jsonb_typeof(signature_client) = 'object'
      and coalesce(signature_client->>'nom', '') <> ''
      and coalesce(signature_client->>'image', '') like 'data:image/png;base64,%'
    )),
  add constraint chantier_mises_en_service_clim_empreinte_format
    check (empreinte is null or empreinte ~ '^[0-9a-f]{64}$'),
  add constraint chantier_mises_en_service_clim_signature_technicien_forme
    check (signature_technicien is null or (
      jsonb_typeof(signature_technicien) = 'object'
      and coalesce(signature_technicien->>'image', '') like 'data:image/png;base64,%'
    )),
  add constraint chantier_mises_en_service_clim_signatures_taille
    check (octet_length(coalesce(signature_client::text, '')) <= 400000
       and octet_length(coalesce(signature_technicien::text, '')) <= 400000);

create index chantier_mises_en_service_clim_refait_depuis_idx
  on public.chantier_mises_en_service_clim (refait_depuis) where refait_depuis is not null;

-- 3. Immuabilité (fonctions ordinaires, PAS SECURITY DEFINER)
create function public.mise_en_service_clim_verrou()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'TRUNCATE' then
    raise exception 'Les fiches de mise en service clim ne peuvent pas être effacées en bloc';
  end if;
  if tg_op = 'INSERT' then
    if new.statut <> 'brouillon' or new.contenu_signe is not null or new.empreinte is not null
       or new.signature_client is not null or new.signature_technicien is not null or new.signee_le is not null then
      raise exception 'Une fiche de mise en service se crée en brouillon, sans signature';
    end if;
    return new;
  end if;
  if old.statut = 'signee' then
    if tg_op = 'DELETE' then
      raise exception 'Fiche de mise en service signée : elle ne peut pas être supprimée';
    end if;
    raise exception 'Fiche de mise en service signée : elle ne peut plus être modifiée (refaire une mise en service crée une nouvelle fiche)';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if new.statut = 'signee' then
    -- passage brouillon → signée : le contenu de la fiche ne bouge pas en même temps
    if (to_jsonb(new) - array['statut','contenu_signe','empreinte','signature_client','signature_technicien','signee_le','signee_par','updated_at','updated_by'])
       is distinct from (to_jsonb(old) - array['statut','contenu_signe','empreinte','signature_client','signature_technicien','signee_le','signee_par','updated_at','updated_by']) then
      raise exception 'Signature refusée : la fiche a changé pendant la signature, rechargez-la';
    end if;
    -- le contenu figé est bien celui de la ligne
    if new.contenu_signe->'unites' is distinct from new.unites
       or new.contenu_signe->'fluide' is distinct from new.fluide
       or new.contenu_signe->'etancheite' is distinct from new.etancheite
       or new.contenu_signe->'tirage_vide' is distinct from new.tirage_vide
       or new.contenu_signe->'mesures' is distinct from new.mesures
       or new.contenu_signe->'technicien' is distinct from new.technicien
       or (new.contenu_signe->>'date_intervention') is distinct from (new.date_intervention::text)
       or (new.contenu_signe->>'fiche_id') is distinct from (new.id::text)
       or (new.contenu_signe->'chantier'->>'id') is distinct from new.chantier_id then
      raise exception 'Signature refusée : le contenu signé ne correspond pas à la fiche enregistrée';
    end if;
    new.signee_le := now();
    return new;
  end if;
  -- brouillon qui reste brouillon : aucune colonne de signature ne peut être posée
  if new.contenu_signe is not null or new.empreinte is not null or new.signature_client is not null
     or new.signature_technicien is not null or new.signee_le is not null then
    raise exception 'Une fiche en brouillon ne porte pas de signature';
  end if;
  return new;
end $$;

create trigger chantier_mises_en_service_clim_verrou
  before insert or update or delete on public.chantier_mises_en_service_clim
  for each row execute function public.mise_en_service_clim_verrou();
create trigger chantier_mises_en_service_clim_sans_truncate
  before truncate on public.chantier_mises_en_service_clim
  for each statement execute function public.mise_en_service_clim_verrou();

comment on table public.chantier_mises_en_service_clim is
  'Profero Énergie : fiches de mise en service clim d''un chantier (brouillon, puis signée par le client : figée, empreinte sha256, non modifiable).';
