-- Reprise de la tâche 7 (projet « Rapprochement factures fournisseurs ») :
-- documents d'achat mal saisis (n° de commande Rexel saisi comme n° de BL,
-- double saisie Würth).
--
-- NE PAS APPLIQUER sans l'accord de François (reprise de données = arrêt
-- obligatoire, CLAUDE.md). Ce fichier n'est pas dans supabase/migrations/.
-- Après accord : l'appliquer tel quel comme migration
-- (nom : AAAAMMJJhhmmss_reprise_tache7_documents_mal_saisis).
-- Préparé et simulé (transaction annulée) le 30/11/2026.
--
-- Ce que fait la reprise :
--  A. REXEL 4900-000917429 (TOURBOUTON 101, 33,66 €, facture 960676175) :
--     c'est le n° de la commande Rexel, pas celui du BL. Le BL est 383912
--     (« Notre BL n° 000383912 », même bloc de la facture, même montant).
--     → n° de BL « 383912 / 4900 » (forme des BL Rexel en base),
--       n° de commande fournisseur « 4900-000917429 »,
--       n° normalisé « 383912 » (calcul de normaliserNumero, tâche 5).
--  B. REXEL 4900-000915728 (bon de commande CHALONNE, 478,45 €) : déjà marqué
--     remplacé le 28/11 par le BL 383448, sans lignes. Rangé comme un accusé
--     de réception (tâche 6) : n° → n° de commande fournisseur, n° de BL vide
--     (« en attente »). Aucun effet sur les coûts ni le rapprochement.
--  C. WÜRTH ticket 4336038499 (163,26 €, 19/10, en attente de facture) :
--     même achat que le BL 8171878885 (165,08 € = mêmes 5 articles, mêmes
--     quantités et prix + 1,82 € d'éco-participation), déjà relié à la facture
--     4336038499. Le ticket est neutralisé comme le bon 4900-000915728 le
--     28/11 : remplacé par le BL (remplace_par_id), lignes retirées (sinon
--     163,26 € comptés deux fois dans les coûts chantier).
--  D. WÜRTH BL 8171878885 : ses lignes reprennent la répartition par chantier
--     faite à la main sur le ticket (photo du 21/10) au lieu de « tout sur
--     MONTILLERS APPT 3 (STUDIO) » (chantier proposé lors de la saisie depuis
--     la facture le 28/11). Les 2 lignes d'éco-participation restent sur le
--     studio. Si François préfère garder tout sur le studio : retirer le bloc
--     D (sauvegarde ET mise à jour) et ramener les comptes attendus de 12 à 8,
--     puis refaire la simulation.
--
-- Garde-fous :
--  - sauvegarde datée AVANT toute écriture (une ligne JSON par enregistrement
--    touché), avec les policies profero_collaborateurs_seulement et
--    sauvegarde_lecture_bureau, comme les sauvegardes précédentes ;
--  - chaque enregistrement n'est sauvegardé, puis écrit, que s'il est encore
--    exactement dans l'état constaté le 30/11 (n°, type, montant, statut,
--    facture, lignes : chantier, lot, référence, quantité, prix) ;
--  - nombre de lignes sauvegardées ET écrites contrôlé à chaque étape, sinon
--    tout est annulé (raise exception).
-- Retour arrière : remettre les valeurs de la colonne « avant » de la
-- sauvegarde (et réinsérer les 5 lignes du ticket depuis leur JSON).

create table public.sauvegarde_20261130_tache7_documents (
  table_source text not null, id_source uuid not null, avant jsonb not null,
  sauvegarde_le timestamptz not null default now()
);
alter table public.sauvegarde_20261130_tache7_documents enable row level security;
create policy profero_collaborateurs_seulement on public.sauvegarde_20261130_tache7_documents
  as restrictive for all to authenticated
  using ((select public.est_collaborateur_actif())) with check ((select public.est_collaborateur_actif()));
create policy sauvegarde_lecture_bureau on public.sauvegarde_20261130_tache7_documents
  for select to authenticated using ((select not public.est_ouvrier()));

-- Lignes du BL Würth à réaffecter (bloc D) : ligne, état constaté, état voulu.
create temporary table _t7_bl_wurth (
  id uuid primary key, reference text not null, prix_total numeric not null,
  chantier_avant text not null, lot_avant text not null,
  chantier_apres text not null, lot_apres text not null
) on commit drop;
insert into _t7_bl_wurth values
  ('b5428fb4-c63a-4ed4-abf9-87326a84e478', '08921755',   5.41, 'montillers-appt-3-(studio)-1788962129986', 'electricite',  'montillers-appt-2-(t2)-1788962101691', 'plomberie'),
  ('40247c3e-d664-4790-a095-522d1b342551', '0648070007', 57.29, 'montillers-appt-3-(studio)-1788962129986', 'electricite',  'montillers-appt-4-(t3)-1788962161432', 'electricite'),
  ('aa19d9fa-4347-4443-b7f1-acb42c241458', '089441 030', 39.05, 'montillers-appt-3-(studio)-1788962129986', 'murs_cloison', 'fourmond-001-1781901082734',           'murs_cloison'),
  ('3a5a0f44-0d83-409c-88b9-5ed887e9ad3e', '0992500030', 56.10, 'montillers-appt-3-(studio)-1788962129986', 'murs_cloison', 'fourmond-101-1781901093984',           'murs_cloison');

-- Lignes du ticket Würth à retirer (bloc C), état constaté.
create temporary table _t7_ticket_lignes (
  id uuid primary key, reference text not null, quantite numeric not null, prix_total numeric not null,
  chantier_id text not null, lot_id text not null
) on commit drop;
insert into _t7_ticket_lignes values
  ('34007dcc-0f1a-49b8-b322-98bb2c15bc60', '08921755',    1,  5.41, 'montillers-appt-2-(t2)-1788962101691',     'plomberie'),
  ('971017f0-804a-4621-b5ab-34e91ff87f9e', '08921754',    1,  5.41, 'montillers-appt-3-(studio)-1788962129986', 'plomberie'),
  ('29c33bca-636b-4a42-86d3-bee4ec5710ca', '0648070007',  1, 57.29, 'montillers-appt-4-(t3)-1788962161432',     'electricite'),
  ('2a322c96-510d-44b6-8cd8-2655f210deb8', '089441 030',  5, 39.05, 'fourmond-001-1781901082734',               'murs_cloison'),
  ('1cd6b26a-cf99-4b2e-8149-2a437b28e318', '0992500030', 10, 56.10, 'fourmond-101-1781901093984',               'murs_cloison');

-- Sauvegarde (seulement ce qui est encore dans l'état constaté).
insert into public.sauvegarde_20261130_tache7_documents (table_source, id_source, avant)
-- A. Rexel 4900-000917429
select 'commandes', c.id, to_jsonb(c) from public.commandes c
 where c.id = 'b0e909b9-59bc-4280-a3af-0ecc2778ecf5'
   and c.doc_type = 'bl' and c.doc_numero = '4900-000917429' and c.numero_commande_fournisseur is null
   and (c.numero_normalise is null or c.numero_normalise = '4900-000917429')
   and c.montant_ht = 33.66 and c.facture_id = '3dd64fd9-c47f-498b-a307-6da1805410b0'
union all
-- B. Rexel 4900-000915728
select 'commandes', c.id, to_jsonb(c) from public.commandes c
 where c.id = '5715fbaf-a2af-44cf-900e-5b7c391cc872'
   and c.doc_type = 'bon_commande' and c.doc_numero = '4900-000915728' and c.numero_commande_fournisseur is null
   and (c.numero_normalise is null or c.numero_normalise = '4900-000915728')
   and c.remplace_par_id = 'c95632c9-d3a4-4e35-8e04-5dec94b81273'
   and not exists (select 1 from public.commande_lignes l where l.commande_id = c.id)
union all
-- C. Ticket Würth 4336038499 (en-tête)
select 'commandes', c.id, to_jsonb(c) from public.commandes c
 where c.id = 'b24e296f-76f7-4b8b-9e3b-63839b84d654'
   and c.doc_type = 'ticket' and c.doc_numero = '4336038499' and c.montant_ht = 163.26
   and c.statut_facturation = 'en_attente_facture' and c.facture_id is null and c.remplace_par_id is null
   and (select count(*) from public.commande_lignes l where l.commande_id = c.id) = 5
union all
-- C. Ticket Würth 4336038499 (5 lignes)
select 'commande_lignes', l.id, to_jsonb(l) from public.commande_lignes l join _t7_ticket_lignes t on t.id = l.id
 where l.commande_id = 'b24e296f-76f7-4b8b-9e3b-63839b84d654'
   and l.reference = t.reference and l.quantite = t.quantite and l.prix_total = t.prix_total
   and l.chantier_id = t.chantier_id and l.lot_id = t.lot_id
union all
-- D. BL Würth 8171878885 (4 lignes réaffectées)
select 'commande_lignes', l.id, to_jsonb(l) from public.commande_lignes l join _t7_bl_wurth t on t.id = l.id
 where l.commande_id = '4b0ef6e3-f2b8-4be2-ae65-d60e876cf1d8'
   and l.reference = t.reference and l.prix_total = t.prix_total
   and l.chantier_id = t.chantier_avant and l.lot_id = t.lot_avant
   and exists (select 1 from public.commandes c where c.id = l.commande_id
                and c.doc_numero = '8171878885' and c.montant_ht = 165.08
                and c.facture_id = '55c4adb5-8569-4c47-8e71-222d4b03ef99');

do $$
declare n int;
begin
  select count(*) into n from public.sauvegarde_20261130_tache7_documents;
  if n <> 12 then raise exception 'Reprise interrompue : % enregistrement(s) sauvegardé(s) au lieu des 12 attendus (document modifié depuis le 30/11 ?)', n; end if;

  -- A. Rexel 4900-000917429 → BL 383912, commande 4900-000917429.
  update public.commandes c
     set doc_numero = '383912 / 4900', numero_commande_fournisseur = '4900-000917429', numero_normalise = '383912'
    from public.sauvegarde_20261130_tache7_documents s
   where s.table_source = 'commandes' and s.id_source = c.id
     and c.id = 'b0e909b9-59bc-4280-a3af-0ecc2778ecf5' and c.doc_numero = '4900-000917429';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Reprise interrompue (A) : % ligne(s) au lieu de 1', n; end if;

  -- B. Rexel 4900-000915728 : n° de commande à sa place, n° de BL en attente.
  update public.commandes c
     set doc_numero = null, numero_commande_fournisseur = '4900-000915728', numero_en_attente = true, numero_normalise = null
    from public.sauvegarde_20261130_tache7_documents s
   where s.table_source = 'commandes' and s.id_source = c.id
     and c.id = '5715fbaf-a2af-44cf-900e-5b7c391cc872' and c.doc_numero = '4900-000915728';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Reprise interrompue (B) : % ligne(s) au lieu de 1', n; end if;

  -- C. Ticket Würth : lignes retirées, ticket remplacé par le BL facturé.
  delete from public.commande_lignes l
   using public.sauvegarde_20261130_tache7_documents s
   where s.table_source = 'commande_lignes' and s.id_source = l.id
     and l.commande_id = 'b24e296f-76f7-4b8b-9e3b-63839b84d654';
  get diagnostics n = row_count;
  if n <> 5 then raise exception 'Reprise interrompue (C, lignes) : % ligne(s) au lieu de 5', n; end if;

  update public.commandes c
     set remplace_par_id = '4b0ef6e3-f2b8-4be2-ae65-d60e876cf1d8',
         notes = concat_ws(E'\n', nullif(c.notes, ''),
           '30/11/2026 : doublon du BL 8171878885 (facture Würth 4336038499, 165,08 € = ces 163,26 € + 1,82 € d''éco-participation). '
           || 'Lignes retirées pour éviter le double comptage. Affectation d''origine, reportée sur le BL : '
           || 'traceur jaune MONTILLERS APPT 2 (T2), traceur orange MONTILLERS APPT 3 (STUDIO), coffret forets MONTILLERS APPT 4, '
           || 'bande armée FOURMOND 001, bande à joint FOURMOND 101.')
    from public.sauvegarde_20261130_tache7_documents s
   where s.table_source = 'commandes' and s.id_source = c.id
     and c.id = 'b24e296f-76f7-4b8b-9e3b-63839b84d654' and c.remplace_par_id is null;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Reprise interrompue (C, ticket) : % ligne(s) au lieu de 1', n; end if;

  -- D. BL Würth : répartition du ticket.
  update public.commande_lignes l
     set chantier_id = t.chantier_apres, lot_id = t.lot_apres
    from _t7_bl_wurth t, public.sauvegarde_20261130_tache7_documents s
   where t.id = l.id and s.table_source = 'commande_lignes' and s.id_source = l.id
     and l.chantier_id = t.chantier_avant and l.lot_id = t.lot_avant;
  get diagnostics n = row_count;
  if n <> 4 then raise exception 'Reprise interrompue (D) : % ligne(s) au lieu de 4', n; end if;
end $$;
