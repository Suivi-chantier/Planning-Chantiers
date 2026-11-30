-- Reprise de la tâche 10 (projet « Rapprochement factures fournisseurs ») :
-- bons de commande encore ouverts ou en doublon (cahier §6 cas 5, point 5).
--
-- NE PAS APPLIQUER sans l'accord de François (reprise de données = arrêt
-- obligatoire, CLAUDE.md). Ce fichier n'est pas dans supabase/migrations/.
-- Après accord : l'appliquer tel quel comme migration
-- (nom : AAAAMMJJhhmmss_reprise_tache10_bons_de_commande).
-- Préparé et simulé (transaction annulée) le 30/11/2026.
--
-- Constat sur la base le 30/11/2026 (lecture seule) : 15 bons de commande,
-- aucun accusé de réception. 5 « en attente de facture » : Partedis 17832006,
-- ZOLPAN 19510596 / 19622740 / 19666302, REXEL 4900-000915728 (déjà remplacé
-- le 28/11, sans lignes). 10 marqués « payé / facturé » à la saisie, sans
-- facture liée ; parmi eux, un seul a un document réel en double : Leroy
-- Merlin 476145.
--
-- Ce que fait la reprise :
--  A. PARTEDIS bon 17832006 (24/08, 332,32 €, 6 lignes, 327,44 € sur
--     TOM & CAMILLE R+2) = BL 12038265 (25/08, 332,32 €, mêmes 6 articles,
--     mêmes quantités et prix, en attente de facture). Le bon est neutralisé
--     comme REXEL 4900-000915728 le 28/11 : remplacé par le BL
--     (remplace_par_id), lignes retirées ; le BL est noté comme livrant le bon
--     (livre_bon_commande_id, tâche 8). Le BL garde sa propre répartition
--     (189,33 € TOM & CAMILLE R+2, 138,11 € TOM & CAMILLE RDC).
--     Coût : TOM & CAMILLE R+2 −327,44 € (double comptage retiré).
--  B. LEROY MERLIN bon 476145 (saisi le 11/09, 1 872,90 €, 3 lignes, marqué
--     « payé / facturé » sans facture liée) = ticket 1105426002907 (15/09,
--     1 560,75 €, mêmes 3 articles, mêmes quantités, mêmes chantiers, marqué
--     « payé / facturé » sans facture liée). Chaque prix du bon = prix du
--     ticket × 1,20 (202,50 = 168,75 × 1,2 ; 431,10 = 359,25 × 1,2 ;
--     413,10 = 344,25 × 1,2) : le bon a été saisi TTC, le ticket HT. Aucun
--     article en plus. Le vrai coût est le ticket (1 560,75 € HT). Le bon est
--     remplacé par le ticket, lignes retirées ; le ticket est noté comme
--     livrant le bon.
--     Coût : FOURMOND 001 −1 670,40 €, FOURMOND 102 −202,50 €.
--  Hors reprise : ZOLPAN 19510596 (2 187,90 €, DÉPOT), 19622740 (52,47 €) et
--     19666302 (75,08 €) (FOURMOND 001 / 101 / 102) : aucun BL, aucun ticket
--     des mêmes articles. Laissés ouverts. Les retirer du coût chantier relève
--     de la tâche 9 (calcul des coûts), pas d'une reprise.
--
-- Garde-fous :
--  - sauvegarde datée AVANT toute écriture (une ligne JSON par enregistrement
--    touché), avec les policies profero_collaborateurs_seulement et
--    sauvegarde_lecture_bureau, comme les sauvegardes précédentes ;
--  - chaque enregistrement n'est sauvegardé, puis écrit, que s'il est encore
--    exactement dans l'état constaté le 30/11 (type, n°, montant, statut,
--    facture, remplacement, lignes : référence, quantité, prix, chantier) ;
--  - nombre d'enregistrements sauvegardés ET écrits contrôlé à chaque étape,
--    sinon tout est annulé (raise exception).
-- Effet de bord attendu : le déclencheur de complétude repasse les deux bons
-- (sans lignes) en « à compléter », comme REXEL 4900-000915728.
-- Retour arrière : remettre les valeurs de la colonne « avant » de la
-- sauvegarde (en-têtes) et réinsérer les 9 lignes depuis leur JSON.

create table public.sauvegarde_20261130_tache10_bons_commande (
  table_source text not null, id_source uuid not null, avant jsonb not null,
  sauvegarde_le timestamptz not null default now()
);
alter table public.sauvegarde_20261130_tache10_bons_commande enable row level security;
create policy profero_collaborateurs_seulement on public.sauvegarde_20261130_tache10_bons_commande
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
create policy sauvegarde_lecture_bureau on public.sauvegarde_20261130_tache10_bons_commande
  for select to authenticated using ((select not public.est_ouvrier()));

-- Lignes des bons à retirer, état constaté le 30/11.
create temporary table _t10_lignes_bons (
  id uuid primary key, commande_id uuid not null, reference text not null,
  quantite numeric not null, prix_total numeric not null, chantier_id text not null
) on commit drop;
insert into _t10_lignes_bons values
  -- A. Partedis 17832006 (6 lignes, 327,44 €, TOM & CAMILLE R+2)
  ('46ba4f93-e8a4-4809-acd0-e9b578bd0b6f', '188d8bb1-b392-4c6b-bbff-eee4de13dfc4', '1523704',  1, 108.56, 'tom-&-camille-r+2-1776722703814'),
  ('7ca89b71-01f8-48d0-94de-69fceff53711', '188d8bb1-b392-4c6b-bbff-eee4de13dfc4', '1646167',  1,  76.29, 'tom-&-camille-r+2-1776722703814'),
  ('3a90b8ed-6060-4bbf-a251-439a31681e6b', '188d8bb1-b392-4c6b-bbff-eee4de13dfc4', '1655092',  1,  16.52, 'tom-&-camille-r+2-1776722703814'),
  ('4fb4f157-cc32-4521-8b6d-b7d2983cda48', '188d8bb1-b392-4c6b-bbff-eee4de13dfc4', '228077',   1,   4.48, 'tom-&-camille-r+2-1776722703814'),
  ('9e4e42cf-3d13-4f73-b787-dc0076151a94', '188d8bb1-b392-4c6b-bbff-eee4de13dfc4', '398463',   1,  19.77, 'tom-&-camille-r+2-1776722703814'),
  ('c7966e01-9ac2-4b09-b3ae-63711363a694', '188d8bb1-b392-4c6b-bbff-eee4de13dfc4', '635762',   1, 101.82, 'tom-&-camille-r+2-1776722703814'),
  -- B. Leroy Merlin 476145 (3 lignes, 1 872,90 € TTC saisis comme HT)
  ('a6701b26-88ec-4ee2-99df-4ec944f76dce', '72c8ce86-c8d1-469e-9d68-12c9e0a91897', '73662820', 1,  202.50, 'fourmond-102-1781901104796'),
  ('35b727cb-71b9-488e-9982-2df8e245c0a0', '72c8ce86-c8d1-469e-9d68-12c9e0a91897', '73668490', 1,  431.10, 'fourmond-001-1781901082734'),
  ('d7caa42f-e72c-4ec4-8fc2-94b80a778db0', '72c8ce86-c8d1-469e-9d68-12c9e0a91897', '96357323', 3, 1239.30, 'fourmond-001-1781901082734');

-- Sauvegarde (seulement ce qui est encore dans l'état constaté).
insert into public.sauvegarde_20261130_tache10_bons_commande (table_source, id_source, avant)
-- A. Bon Partedis 17832006 (en-tête)
select 'commandes', c.id, to_jsonb(c) from public.commandes c
 where c.id = '188d8bb1-b392-4c6b-bbff-eee4de13dfc4'
   and c.doc_type = 'bon_commande' and c.doc_numero = '17832006' and c.montant_ht = 332.32
   and c.statut_facturation = 'en_attente_facture' and c.facture_id is null and c.remplace_par_id is null
   and (select count(*) from public.commande_lignes l where l.commande_id = c.id) = 6
union all
-- A. BL Partedis 12038265 (en-tête : livre_bon_commande_id)
select 'commandes', c.id, to_jsonb(c) from public.commandes c
 where c.id = '7f446311-a445-40c3-a53c-3cf69594f1c0'
   and c.doc_type = 'bl' and c.doc_numero = '12038265' and c.montant_ht = 332.32
   and c.remplace_par_id is null and c.livre_bon_commande_id is null
   and (select count(*) from public.commande_lignes l where l.commande_id = c.id) = 6
   and (select sum(l.prix_total) from public.commande_lignes l where l.commande_id = c.id) = 327.44
union all
-- B. Bon Leroy Merlin 476145 (en-tête)
select 'commandes', c.id, to_jsonb(c) from public.commandes c
 where c.id = '72c8ce86-c8d1-469e-9d68-12c9e0a91897'
   and c.doc_type = 'bon_commande' and c.doc_numero = '476145' and c.montant_ht = 1872.90
   and c.statut_facturation = 'facture' and c.facture_id is null and c.remplace_par_id is null
   and (select count(*) from public.commande_lignes l where l.commande_id = c.id) = 3
union all
-- B. Ticket Leroy Merlin 1105426002907 (en-tête : livre_bon_commande_id)
select 'commandes', c.id, to_jsonb(c) from public.commandes c
 where c.id = 'e198b536-fbd4-44ce-8c8b-71d17b353fa3'
   and c.doc_type = 'ticket' and c.doc_numero = '1105426002907' and c.montant_ht = 1560.75
   and c.remplace_par_id is null and c.livre_bon_commande_id is null
   and (select count(*) from public.commande_lignes l where l.commande_id = c.id) = 3
   and (select sum(l.prix_total) from public.commande_lignes l where l.commande_id = c.id) = 1560.75
union all
-- A + B. Lignes des deux bons (9)
select 'commande_lignes', l.id, to_jsonb(l) from public.commande_lignes l join _t10_lignes_bons t on t.id = l.id
 where l.commande_id = t.commande_id and l.reference = t.reference and l.quantite = t.quantite
   and l.prix_total = t.prix_total and l.chantier_id = t.chantier_id;

do $$
declare n int;
begin
  select count(*) into n from public.sauvegarde_20261130_tache10_bons_commande;
  if n <> 13 then raise exception 'Reprise interrompue : % enregistrement(s) sauvegardé(s) au lieu des 13 attendus (document modifié depuis le 30/11 ?)', n; end if;

  -- Lignes des deux bons retirées (le coût reste porté par le BL / le ticket).
  delete from public.commande_lignes l
   using public.sauvegarde_20261130_tache10_bons_commande s
   where s.table_source = 'commande_lignes' and s.id_source = l.id
     and l.commande_id in ('188d8bb1-b392-4c6b-bbff-eee4de13dfc4', '72c8ce86-c8d1-469e-9d68-12c9e0a91897');
  get diagnostics n = row_count;
  if n <> 9 then raise exception 'Reprise interrompue (lignes) : % ligne(s) au lieu de 9', n; end if;

  -- A. Bon Partedis 17832006 remplacé par le BL 12038265.
  update public.commandes c
     set remplace_par_id = '7f446311-a445-40c3-a53c-3cf69594f1c0',
         notes = concat_ws(E'\n', nullif(c.notes, ''),
           '30/11/2026 : doublon du BL 12038265 (25/08, 332,32 €, mêmes 6 articles). '
           || 'Lignes retirées pour éviter le double comptage. Affectation d''origine : 6 articles sur TOM & CAMILLE R+2 (327,44 €). '
           || 'Le BL garde sa répartition : colonne, pack WC, robinet sur TOM & CAMILLE R+2 ; pieds, bonde, receveur sur TOM & CAMILLE RDC.')
    from public.sauvegarde_20261130_tache10_bons_commande s
   where s.table_source = 'commandes' and s.id_source = c.id
     and c.id = '188d8bb1-b392-4c6b-bbff-eee4de13dfc4' and c.remplace_par_id is null;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Reprise interrompue (A, bon) : % ligne(s) au lieu de 1', n; end if;

  update public.commandes c
     set livre_bon_commande_id = '188d8bb1-b392-4c6b-bbff-eee4de13dfc4'
    from public.sauvegarde_20261130_tache10_bons_commande s
   where s.table_source = 'commandes' and s.id_source = c.id
     and c.id = '7f446311-a445-40c3-a53c-3cf69594f1c0' and c.livre_bon_commande_id is null;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Reprise interrompue (A, BL) : % ligne(s) au lieu de 1', n; end if;

  -- B. Bon Leroy Merlin 476145 remplacé par le ticket 1105426002907.
  update public.commandes c
     set remplace_par_id = 'e198b536-fbd4-44ce-8c8b-71d17b353fa3',
         notes = concat_ws(E'\n', nullif(c.notes, ''),
           '30/11/2026 : doublon du ticket 1105426002907 (15/09, 1 560,75 € HT, mêmes 3 articles). '
           || 'Le bon avait été saisi TTC (1 872,90 € = 1 560,75 € × 1,20). Lignes retirées pour éviter le double comptage. '
           || 'Affectation d''origine, identique sur le ticket : fenêtre 140 cm FOURMOND 102 ; porte-fenêtre et 3 fenêtres 120 cm FOURMOND 001.')
    from public.sauvegarde_20261130_tache10_bons_commande s
   where s.table_source = 'commandes' and s.id_source = c.id
     and c.id = '72c8ce86-c8d1-469e-9d68-12c9e0a91897' and c.remplace_par_id is null;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Reprise interrompue (B, bon) : % ligne(s) au lieu de 1', n; end if;

  update public.commandes c
     set livre_bon_commande_id = '72c8ce86-c8d1-469e-9d68-12c9e0a91897'
    from public.sauvegarde_20261130_tache10_bons_commande s
   where s.table_source = 'commandes' and s.id_source = c.id
     and c.id = 'e198b536-fbd4-44ce-8c8b-71d17b353fa3' and c.livre_bon_commande_id is null;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Reprise interrompue (B, ticket) : % ligne(s) au lieu de 1', n; end if;
end $$;
