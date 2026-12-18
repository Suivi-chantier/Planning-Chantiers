-- ============================================================================
-- Pôle Énergie, tâche 4.2 — registre des envois de l'attestation d'entretien
-- (docs/projets/pole-energie.md, étape 4 ; plan de lancement de François :
-- « Entretien des PAC et climatiseurs de 4 à 70 kW — attestation d'entretien
-- remise au client dans les 15 jours » ; « Attestation d'entretien —
-- Intervention d'entretien — E-mail automatique sous 15 jours »).
--
-- ÉTAT : EN ATTENTE DE L'ACCORD DE FRANÇOIS (règle d'accès d'une table
-- nouvelle = arrêt obligatoire de CLAUDE.md). Rien n'est appliqué avant.
--
-- Pourquoi une table nouvelle : une intervention validée est figée par le
-- déclencheur energie_interventions_verrou (tâche 1.3a). Y ajouter une
-- colonne « envoyée le » aurait demandé de réécrire ce verrou. Le registre
-- garde l'intervention intacte et trace CHAQUE envoi (un renvoi = une ligne
-- de plus), sans modification ni suppression possibles.
--
-- Ce que fait la migration (création seulement : aucune table, colonne,
-- fonction, règle d'accès ni droit EXISTANT n'est modifié ou supprimé) :
--   1. une table nouvelle, public.energie_attestations_entretien : une ligne
--      par envoi de l'attestation d'entretien d'une intervention ;
--        - canal 'email' : envoi par l'application (relais e-mail existant
--          /api/send-email) ; destinataire obligatoire ; date posée par la
--          base (jour de l'envoi, heure de Paris) ;
--        - canal 'manuel' : envoi fait hors de l'application (messagerie
--          personnelle, remise en main propre), date saisie par le bureau ;
--   2. un déclencheur de verrou ORDINAIRE (plpgsql, search_path vide, PAS
--      SECURITY DEFINER) :
--        - seule une intervention d'ENTRETIEN VALIDÉE reçoit une attestation ;
--        - date d'envoi ni dans le futur, ni avant l'intervention ;
--        - aucune modification, aucune suppression, TRUNCATE refusé.
--      Il lit l'intervention avec les droits de l'utilisateur (règle
--      « bureau » de energie_interventions).
--
-- Accès : même schéma que public.energie_interventions (validé par François
-- le 17/12/2026), en plus restreint (pas de droit de modification) :
--   - droits SQL : rien pour anon ; lecture et création pour authenticated ;
--     ni modification, ni suppression, ni TRUNCATE ;
--   - RLS + policy RESTRICTIVE profero_collaborateurs_seulement (invariant) ;
--   - policy permissive « bureau » (tous les collaborateurs sauf les ouvriers).
--
-- Retour arrière : sql/202612_energie_attestations_entretien_rollback.sql
-- ============================================================================

-- 1. Table
create table public.energie_attestations_entretien (
  id               uuid primary key default gen_random_uuid(),
  intervention_id  uuid not null references public.energie_interventions(id) on delete restrict,
  canal            text not null check (canal in ('email', 'manuel')),
  envoyee_le       date not null,
  destinataire     text,
  reference_envoi  text,
  observations     text,
  created_at       timestamptz not null default now(),
  created_by       text,
  constraint energie_attestations_entretien_email_destinataire
    check (canal <> 'email' or nullif(btrim(destinataire), '') is not null)
);

comment on table public.energie_attestations_entretien is
  'Pôle Énergie (tâche 4.2) : registre des envois de l''attestation d''entretien d''une intervention validée (e-mail par l''application ou envoi saisi à la main). Aucune modification ni suppression. Délai de 15 jours : src/Energie/attestationEntretien.mjs.';

create index energie_attestations_entretien_intervention_idx
  on public.energie_attestations_entretien (intervention_id, envoyee_le);

-- 2. Verrou (fonction ordinaire, PAS SECURITY DEFINER)
create function public.energie_attestation_entretien_verrou()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_type   text;
  v_statut text;
  v_date   date;
  v_jour   date := (now() at time zone 'Europe/Paris')::date;
begin
  if tg_op = 'TRUNCATE' then
    raise exception 'Le registre des attestations d''entretien ne peut pas être effacé en bloc';
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Un envoi d''attestation d''entretien ne se supprime pas';
  end if;
  if tg_op = 'UPDATE' then
    raise exception 'Un envoi d''attestation d''entretien ne se modifie pas (enregistrer un nouvel envoi)';
  end if;
  -- INSERT
  select i.type, i.statut, i.date_intervention into v_type, v_statut, v_date
    from public.energie_interventions i where i.id = new.intervention_id;
  if v_type is distinct from 'entretien' then
    raise exception 'Une attestation d''entretien se rattache à une intervention d''entretien';
  end if;
  if v_statut is distinct from 'validee' then
    raise exception 'L''attestation d''entretien s''envoie après la validation de l''intervention par le bureau';
  end if;
  if new.canal = 'email' then
    new.envoyee_le := v_jour;   -- envoi par l'application : le jour réel de l'envoi
  end if;
  if new.envoyee_le > v_jour then
    raise exception 'Date d''envoi dans le futur';
  end if;
  if new.envoyee_le < v_date then
    raise exception 'Date d''envoi antérieure à l''intervention';
  end if;
  return new;
end $$;

comment on function public.energie_attestation_entretien_verrou() is
  'Pôle Énergie (tâche 4.2) : un envoi d''attestation se rattache à un entretien validé, date ni future ni antérieure à l''intervention ; aucune modification ni suppression. Fonction ordinaire.';

create trigger energie_attestations_entretien_verrou
  before insert or update or delete on public.energie_attestations_entretien
  for each row execute function public.energie_attestation_entretien_verrou();
create trigger energie_attestations_entretien_sans_truncate
  before truncate on public.energie_attestations_entretien
  for each statement execute function public.energie_attestation_entretien_verrou();

-- 3. Droits SQL : rien pour anon ; lecture et création seulement.
revoke all on public.energie_attestations_entretien from anon, authenticated;
grant select, insert on public.energie_attestations_entretien to authenticated;

-- RLS
alter table public.energie_attestations_entretien enable row level security;

-- garde-fou commun (invariant « réservé aux collaborateurs »)
create policy profero_collaborateurs_seulement on public.energie_attestations_entretien
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));

-- bureau (tous les collaborateurs sauf les ouvriers), identique à "interventions bureau"
create policy "attestations entretien bureau" on public.energie_attestations_entretien
  for all to authenticated
  using ((select not public.est_ouvrier())) with check ((select not public.est_ouvrier()));
