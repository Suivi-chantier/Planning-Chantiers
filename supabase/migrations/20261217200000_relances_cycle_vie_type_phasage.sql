-- Relances du cycle de vie — projet « relances-cycle-vie-responsables », tâche 3.
-- Nouveau type de relance de la famille Phasage :
--   phasage : chantier planifié ou en cours dont l'étape « Phasage créé »
--             n'est pas validée (première relance le délai réglé avant la
--             date de début du chantier, puis chaque semaine).
-- La contrainte CHECK sur relances_cycle_vie.type est ÉLARGIE (les cinq
-- valeurs existantes restent acceptées, aucune ligne n'est touchée). Aucune
-- table, aucune policy, aucun droit modifié.
alter table public.relances_cycle_vie drop constraint if exists relances_cycle_vie_type_valide;
alter table public.relances_cycle_vie add constraint relances_cycle_vie_type_valide
  check (type = any (array['devis'::text, 'acompte'::text, 'acompte_non_facture'::text, 'solde_non_emis'::text, 'solde_non_regle'::text, 'phasage'::text]));
