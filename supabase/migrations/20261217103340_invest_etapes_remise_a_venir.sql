-- Projet « Issue d'un projet client », tâche 1 (17/12/2026).
-- Retour d'une étape de mission à « À venir », UNIQUEMENT avec un motif.
--
-- Besoin : quand un projet tombe après le compromis (financement ou urbanisme
-- refusé…), la mission revient à la Recherche et les étapes suivantes doivent
-- redevenir « à venir ». La règle de la base l'interdisait.
--
-- Ce que change cette migration, et rien d'autre :
--   1. Matrice (invest_transition_etape_autorisee) : « → à venir » est permis
--      depuis en_cours, en_attente, bloquee, terminee et non_applicable.
--      Aucun autre enchaînement ne change.
--   2. Règles de pilotage (invest_etapes_regles_pilotage) : ce passage exige un
--      motif, vérifié exactement comme « Non applicable » et « Rouvrir » (le
--      commentaire change et n'est pas vide). Une étape à venir n'a ni début ni
--      fin : date_debut et date_fin sont remises à vide. Le blocage
--      (blocage_motif, bloquee_depuis) et la balle sont déjà remis à vide par
--      invest_etapes_avant_ecriture (Tranche 1, non modifiée).
--
-- Les deux fonctions sont recréées à partir de leur définition RÉELLE en
-- production (relue le 17/12/2026, identique à la migration 20260930210000) :
-- même signature, même search_path, invest_etapes_regles_pilotage toujours aux
-- droits de l'appelant (security invoker). Aucune table, aucune policy, aucune
-- fonction « security definer », aucune donnée touchée.
-- La matrice reste identique à TRANSITIONS de src/Invest/dossiers/transitions.mjs.

create or replace function public.invest_transition_etape_autorisee(p_de text, p_vers text)
returns boolean language sql immutable set search_path = '' as $$
  select p_de is not distinct from p_vers or case p_de
    when 'a_venir'        then p_vers in ('en_cours','non_applicable')
    when 'en_cours'       then p_vers in ('en_attente','bloquee','terminee','non_applicable','a_venir')
    when 'en_attente'     then p_vers in ('en_cours','bloquee','terminee','non_applicable','a_venir')
    when 'bloquee'        then p_vers in ('en_cours','en_attente','a_venir')
    when 'terminee'       then p_vers in ('en_cours','a_venir')
    when 'non_applicable' then p_vers in ('en_cours','a_venir')
    else false end;
$$;

-- INVARIANT : toute future fonction SECURITY DEFINER susceptible d'écrire dans
-- invest_dossier_etapes doit faire l'objet d'un audit explicite, car une
-- fonction appartenant à postgres contourne les règles de pilotage.
create or replace function public.invest_etapes_regles_pilotage()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  v_motif_nouveau boolean;
begin
  if current_user in ('postgres', 'supabase_admin') then
    return new;
  end if;
  -- Seul « Confirmer la reprise » touche ce drapeau, et seulement de vrai à faux.
  if new.reprise_a_confirmer and not old.reprise_a_confirmer then
    raise exception 'Une étape confirmée ne redevient pas « à confirmer ».' using errcode = '23514';
  end if;
  if new.statut is distinct from old.statut then
    if not public.invest_transition_etape_autorisee(old.statut, new.statut) then
      raise exception 'Enchaînement interdit : % → %.', public.invest_libelle_statut_etape(old.statut),
        public.invest_libelle_statut_etape(new.statut) using errcode = '23514';
    end if;
    v_motif_nouveau := btrim(coalesce(new.commentaire, '')) <> ''
                       and new.commentaire is distinct from old.commentaire;
    if new.statut = 'non_applicable' and not v_motif_nouveau then
      raise exception 'Passer une étape en « Non applicable » exige un motif (commentaire).' using errcode = '23514';
    end if;
    -- Retour à « À venir » (projet qui ne se fait pas) : motif exigé ; une étape
    -- à venir n'a ni début ni fin.
    if new.statut = 'a_venir' then
      if not v_motif_nouveau then
        raise exception 'Remettre une étape « À venir » exige un motif (commentaire).' using errcode = '23514';
      end if;
      new.date_debut := null;
      new.date_fin := null;
    end if;
    if old.statut in ('terminee','non_applicable') and not v_motif_nouveau then
      raise exception 'Rouvrir une étape % exige un motif (commentaire).',
        lower(public.invest_libelle_statut_etape(old.statut)) using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.invest_transition_etape_autorisee(text, text) from public, anon;
revoke execute on function public.invest_etapes_regles_pilotage() from public, anon;
