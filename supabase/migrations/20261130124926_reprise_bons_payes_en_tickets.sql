-- Reprise « bons de commande payés devenus tickets » (projet « Rapprochement
-- factures fournisseurs », réponse 8 de François du 30/11/2026 : « oui les
-- garder comme tickets pour garder le cout »).
--
-- Constat sur la base le 30/11/2026, après les reprises des tâches 7 et 10 :
-- 9 bons de commande (8 fournisseurs, Amazon deux fois) sont cochés « payé »
-- à la saisie et n'ont aucun autre document : pas de facture liée, pas de
-- remplacement, aucun BL / ticket qui les livre, aucun doublon trouvé
-- (même fournisseur, même montant HT ou TTC, même n°, mêmes articles).
-- Ce sont les seules traces d'achats réels : 5 176,84 € HT de lignes.
--   fenetre24 4177963, LE JOLY FA00000402, Gefradis C258281,
--   CHAUSSON MATERIAUX 46584548, LOXAM RENTAL 338107047,
--   Avosdim 648954FR20260909, Amazon 403-4862979-1019512 et
--   403-8878817-6915545, SIDER 006421023.
-- La tâche 9 retirera les bons de commande du coût chantier : pour que ces
-- achats y restent, ils deviennent des tickets.
--
-- Ce que fait la reprise : doc_type 'bon_commande' → 'ticket', et une note
-- datée ajoutée sur chaque document. Rien d'autre (montants, lignes,
-- chantiers, statut, n° inchangés). Effet sur les coûts chantier : nul
-- aujourd'hui (les lignes ne changent pas).
-- Écarts en-tête / lignes laissés tels quels (signalés, non corrigés) :
-- fenetre24 4177963 (2 173,58 € en-tête, 2 613,85 € de lignes) et Gefradis
-- C258281 (454,36 € en-tête, 391,86 € de lignes).
--
-- Garde-fous :
--  - sauvegarde datée AVANT toute écriture (une ligne JSON par document), avec
--    les policies profero_collaborateurs_seulement et sauvegarde_lecture_bureau ;
--  - un document n'est sauvegardé, puis écrit, que s'il est encore exactement
--    dans l'état constaté le 30/11 (type, n°, montant, « payé », sans facture,
--    sans remplacement, rien ne le livre ni ne le remplace, nombre et somme des
--    lignes) ;
--  - 9 documents sauvegardés ET écrits, sinon tout est annulé (raise exception).
-- Retour arrière : remettre doc_type et notes depuis la colonne « avant ».

create table public.sauvegarde_20261130_bons_payes_tickets (
  table_source text not null, id_source uuid not null, avant jsonb not null,
  sauvegarde_le timestamptz not null default now()
);
alter table public.sauvegarde_20261130_bons_payes_tickets enable row level security;
create policy profero_collaborateurs_seulement on public.sauvegarde_20261130_bons_payes_tickets
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
create policy sauvegarde_lecture_bureau on public.sauvegarde_20261130_bons_payes_tickets
  for select to authenticated using ((select not public.est_ouvrier()));

-- Documents à retyper, état constaté le 30/11.
create temporary table _bons_payes (
  id uuid primary key, doc_numero text not null, montant_ht numeric not null,
  nb_lignes int not null, somme_lignes numeric not null
) on commit drop;
insert into _bons_payes values
  ('51c1c54c-1af7-4e40-bc7e-f1c95d7b8260', '4177963',             2173.58, 3, 2613.85), -- fenetre24
  ('8ba117e6-392a-4c23-b487-4af0c069b252', 'FA00000402',          1013.90, 4, 1013.90), -- LE JOLY
  ('2a69e2e3-9b56-4c0d-afd9-64ad74318dc2', 'C258281',              454.36, 1,  391.86), -- Gefradis
  ('efd80001-27ca-4204-a4e4-2d7a90f8cea5', '46584548',             374.92, 2,  374.92), -- CHAUSSON MATERIAUX
  ('d894e847-2891-47a3-8111-55ce41410b69', '338107047',            325.49, 5,  325.49), -- LOXAM RENTAL
  ('722a78d9-51cc-4051-aff6-50084595f253', '648954FR20260909',     281.51, 2,  281.51), -- Avosdim
  ('4f116d4e-8e1e-41a7-bb45-221e8e55ed3d', '403-4862979-1019512',   63.32, 1,   63.32), -- Amazon
  ('9c75c64d-8621-4a86-abca-0feb24f6a19d', '403-8878817-6915545',   49.99, 1,   49.99), -- Amazon
  ('855883b8-963f-449b-99fc-cc0c734b36ae', '006421023',             62.00, 4,   62.00); -- SIDER

-- Sauvegarde (seulement ce qui est encore dans l'état constaté).
insert into public.sauvegarde_20261130_bons_payes_tickets (table_source, id_source, avant)
select 'commandes', c.id, to_jsonb(c) from public.commandes c join _bons_payes t on t.id = c.id
 where c.doc_type = 'bon_commande' and c.doc_numero = t.doc_numero and c.montant_ht = t.montant_ht
   and c.statut_facturation = 'facture' and c.facture_id is null
   and c.remplace_par_id is null and c.livre_bon_commande_id is null
   and not exists (select 1 from public.commandes x where x.remplace_par_id = c.id or x.livre_bon_commande_id = c.id)
   and (select count(*) from public.commande_lignes l where l.commande_id = c.id) = t.nb_lignes
   and (select sum(l.prix_total) from public.commande_lignes l where l.commande_id = c.id) = t.somme_lignes;

do $$
declare n int;
begin
  select count(*) into n from public.sauvegarde_20261130_bons_payes_tickets;
  if n <> 9 then raise exception 'Reprise interrompue : % document(s) sauvegardé(s) au lieu des 9 attendus (document modifié depuis le 30/11 ?)', n; end if;

  update public.commandes c
     set doc_type = 'ticket',
         notes = concat_ws(E'\n', nullif(c.notes, ''),
           '30/11/2026 : bon de commande payé, sans BL, ticket ni facture : enregistré comme ticket '
           || 'pour rester dans le coût chantier (décision de François du 30/11/2026). Montants et lignes inchangés.')
    from public.sauvegarde_20261130_bons_payes_tickets s
   where s.table_source = 'commandes' and s.id_source = c.id and c.doc_type = 'bon_commande';
  get diagnostics n = row_count;
  if n <> 9 then raise exception 'Reprise interrompue : % document(s) retypé(s) au lieu de 9', n; end if;
end $$;
