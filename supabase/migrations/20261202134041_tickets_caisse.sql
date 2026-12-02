-- ============================================================================
-- Banque connectée et toutes les factures — tâche 7 : tickets de caisse.
--
-- CE QUE CE FICHIER CRÉE (rien d'autre)
--   - commandes.montant_ttc et commandes.montant_tva : totaux TTC et TVA lus
--     sur un ticket de CHANTIER (vides si illisibles, jamais 0). Le TTC est le
--     montant payé, celui que la banque montrera (liaison mouvement ↔ ticket,
--     tâche 8). Le coût chantier ne les lit pas : il vient toujours des lignes
--     HT (commande_lignes), inchangées ;
--   - une contrainte : dans `factures`, un document de type « ticket » est
--     toujours de nature « frais_generaux » (un ticket de chantier va dans
--     `commandes`, comme dans « Saisie commande »). Il ne peut donc jamais
--     entrer dans le rapprochement BL, l'encours fournisseurs ni un coût
--     chantier (filtres et déclencheurs de la tâche 6).
--
-- CE QU'IL NE MODIFIE PAS
--   Aucune donnée existante (colonnes sans défaut : vides pour les achats déjà
--   saisis ; les 16 factures existantes sont de type « facture »). Aucune
--   table, aucune policy, aucun droit, aucune fonction, aucun SECURITY
--   DEFINER : les colonnes héritent des policies existantes de `commandes`.
--
-- Retour arrière : sql/202612_tickets_caisse_rollback.sql
-- Vérification  : node scripts/verif-tickets-caisse.mjs (sur GitHub)
-- ============================================================================

alter table public.commandes
  add column montant_ttc numeric,
  add column montant_tva numeric;

comment on column public.commandes.montant_ttc is
  'Total TTC imprimé sur le document (ticket de caisse : montant payé). Vide si illisible, jamais 0. Hors coût chantier (le coût vient des lignes HT).';
comment on column public.commandes.montant_tva is
  'Total TVA imprimé sur le document. Vide si illisible, jamais 0.';

alter table public.factures
  add constraint factures_ticket_frais_generaux_check
  check (type_document <> 'ticket' or nature = 'frais_generaux');
