-- Relances du cycle de vie — projet « relances-cycle-vie-responsables », tâche 2.
-- Trois nouveaux types de relance de la famille Facturation :
--   acompte_non_facture : devis signé, aucune facture d'acompte émise ;
--   solde_non_emis      : réception (PV) faite, facture de solde pas émise ;
--   solde_non_regle     : facture de solde émise, pas encore réglée.
-- La contrainte CHECK sur relances_cycle_vie.type n'acceptait que « devis » et
-- « acompte » : elle est ÉLARGIE (les deux valeurs existantes restent
-- acceptées, aucune ligne n'est touchée). Aucune table, aucune policy, aucun
-- droit modifié.
alter table public.relances_cycle_vie drop constraint if exists relances_cycle_vie_type_valide;
alter table public.relances_cycle_vie add constraint relances_cycle_vie_type_valide
  check (type = any (array['devis'::text, 'acompte'::text, 'acompte_non_facture'::text, 'solde_non_emis'::text, 'solde_non_regle'::text]));
