-- ============================================================================
-- Chantiers sous-traités, tâche 12 — le sous-traitant lit les consignes de son
-- chantier. MODIFICATION D'UNE FONCTION SECURITY DEFINER (droits d'accès) :
-- arrêt obligatoire, à appliquer seulement après l'accord de François, et
-- APRÈS 20261212160000_chantiers_consignes_sous_traitant.sql (la colonne doit
-- exister).
--
-- CHANGEMENT (et rien d'autre) : public.sous_traitant_chantier(text), créée par
-- 20261212065940_acces_sous_traitant.sql (tâche 10, appliquée), renvoie un champ
-- de plus : « consignes » = chantiers.consignes_sous_traitant (texte écrit par
-- Profero pour lui, vide → null). Le reste du corps est IDENTIQUE à la version
-- en base (vérifié le 12/12/2026 : pg_get_functiondef, hors commentaires) :
-- même contrôle d'identité en tête (sous_traitant_fournisseur_id, erreur 42501),
-- mêmes filtres (son chantier, mode sous-traité), mêmes champs, aucun prix,
-- search_path vide, SECURITY DEFINER, propriétaire postgres inchangé
-- (create or replace garde propriétaire et droits ; ils sont rappelés en fin).
-- Aucune écriture, aucune table ouverte, aucune policy touchée, rien dans
-- invest_dossier_etapes.
--
-- RETOUR ARRIÈRE : réappliquer la définition de sous_traitant_chantier de
-- 20261212065940_acces_sous_traitant.sql (le champ « consignes » disparaît ;
-- l'espace sous-traitant affiche alors « consignes bientôt disponibles »).
-- VÉRIFICATION : node scripts/verif-espace-sous-traitant.mjs (contrôle 9 :
-- seul ajout = consignes).
-- ============================================================================

create or replace function public.sous_traitant_chantier(p_chantier_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_f uuid := public.sous_traitant_fournisseur_id();
  v_c record;
  v_nb_phasages int;
  v_ouvrages jsonb;
  v_etat text;
begin
  if v_f is null then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;

  select c.id, c.nom, o.nom as operation, nullif(btrim(o.adresse), '') as adresse, c.statut,
         c.intervention_debut, c.intervention_fin, c.montant_sous_traite_ht, c.archive_le,
         c.consignes_sous_traitant
    into v_c
  from public.chantiers c
  join public.operations o on o.id = c.operation_id
  where c.id = p_chantier_id
    and c.sous_traitant_id = v_f
    and c.mode_execution = 'sous_traite';
  if not found then
    return null;                                               -- pas le sien : il n'existe pas pour lui
  end if;

  select count(*) into v_nb_phasages from public.phasages p where p.chantier_id = v_c.id;
  if v_nb_phasages = 0 then
    v_etat := 'aucun_ouvrage';
    v_ouvrages := '[]'::jsonb;
  elsif v_nb_phasages > 1 then
    v_etat := 'a_verifier_par_profero';                        -- deux phasages : on ne choisit pas à sa place
    v_ouvrages := null;
  else
    v_etat := 'ok';
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', o.e ->> 'id',
        'libelle', o.e ->> 'libelle',
        'quantite', case when jsonb_typeof(o.e -> 'quantite') = 'number' then o.e -> 'quantite' else null end,
        'unite', o.e ->> 'unite',
        'avancement', public._st_avancement_affiche(o.e),
        'avancement_connu', public._st_avancement_affiche(o.e) is not null)
      order by o.n), '[]'::jsonb)
      into v_ouvrages
    from public.phasages p,
         jsonb_array_elements(case when jsonb_typeof(p.ouvrages) = 'array' then p.ouvrages else '[]'::jsonb end)
           with ordinality as o(e, n)
    where p.chantier_id = v_c.id
      and jsonb_typeof(o.e) = 'object';
  end if;

  return jsonb_build_object(
    'id', v_c.id,
    'nom', v_c.nom,
    'operation', v_c.operation,
    'adresse', v_c.adresse,
    'statut', v_c.statut,
    'intervention_debut', v_c.intervention_debut,
    'intervention_fin', v_c.intervention_fin,
    'montant_contrat_ht', v_c.montant_sous_traite_ht,
    'archive', v_c.archive_le is not null,
    'consignes', nullif(btrim(v_c.consignes_sous_traitant), ''),
    'ouvrages_etat', v_etat,
    'ouvrages', v_ouvrages,
    'plans', coalesce((
      select jsonb_agg(jsonb_build_object('id', pl.id, 'nom', pl.name, 'maj', pl.updated_at)
                       order by pl.updated_at desc nulls last, pl.id)
      from public.plans pl where pl.chantier_id = v_c.id), '[]'::jsonb));
end;
$$;

revoke all on function public.sous_traitant_chantier(text) from public, anon;
grant execute on function public.sous_traitant_chantier(text) to authenticated;
