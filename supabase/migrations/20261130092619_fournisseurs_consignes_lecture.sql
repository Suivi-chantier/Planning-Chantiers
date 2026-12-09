-- Rapprochement factures (tâche 12, cahier §4 P2) : consignes de lecture par
-- fournisseur, ajoutées à la consigne de l'IA (Edge Function analyse-facture)
-- quand le fournisseur est déjà connu au moment de la lecture.
--
-- 1. Colonne NEUVE fournisseurs.consignes_lecture (texte, 4000 caractères au
--    plus : c'est la limite appliquée aussi par analyse-facture/consignes.mjs).
--    La table porte déjà la policy profero_collaborateurs_seulement.
-- 2. Remplissage pour les 4 fournisseurs de la fiche §3 (REXEL, Partedis,
--    WURTH, ZOLPAN), repérés par id ET nom. Colonne neuve : rien n'est écrasé
--    (garde-fou « consignes_lecture is null »). Exactement 4 lignes attendues,
--    sinon la migration s'arrête et rien n'est appliqué.
--
-- NB : la colonne consignes_ia (migration 20261015, jamais utilisée, vide sur
-- les 27 fournisseurs au 30/11/2026) n'est pas touchée.

alter table public.fournisseurs
  add column consignes_lecture text
  constraint fournisseurs_consignes_lecture_longueur check (char_length(consignes_lecture) <= 4000);

comment on column public.fournisseurs.consignes_lecture is
  'Consignes de lecture des factures de ce fournisseur, ajoutées à la consigne de l''IA (analyse-facture) quand le fournisseur est connu avant la lecture. 4000 caractères au plus.';

do $$
declare n int; total int := 0;
begin
  -- REXEL
  update public.fournisseurs set consignes_lecture = $c$Facture REXEL : récapitulative mensuelle (plusieurs BL), ou facture comptant à l'unité (série 4900681xx, « Paiement au comptant. Tient lieu de bon de livraison », un seul BL, même lecture).
- Chaque BL est un bloc. « Votre commande … » → reference_client (tout le texte, « Chantier n° … » compris, ex. « FOURMOND Chantier n° TLV »). « Notre Réf: 4900000917429 du 22/09/2026 » → commande_numero = "4900000917429" (sans la date). « Notre BL n° 000384456 expédié le 02/10/2026 » → bl_numero = "000384456", date_livraison = date d'expédition. « Agence : … » est ignorée.
- Deux formes de n° de BL, recopiées telles qu'imprimées : 9 chiffres (000384456, 000147645) ou « CL-4900-619454142-01 » (commande web ; -01, -02… = livraisons partielles d'une même commande, ce sont des BL distincts).
- Plusieurs BL peuvent porter la même « Notre Réf » (commande livrée en plusieurs fois) : garder chaque BL séparé.
- montant_ht du BL = « Sous Total HT BL n° … » imprimé, jamais recalculé. Le « PORT/BON DE LIV. » et les lignes DEEE (sans n° de ligne) sont déjà dans ce sous-total : ne jamais les mettre en frais.
- Pied de la dernière page : base, DEEE, total HT, frais hors BL (ex. « P.F.A. » 9,90 → frais), TVA, TTC. Contrôle : somme des sous-totaux BL + frais = total HT.
- tva_fournisseur attendu : FR26309304616 (recopier celui imprimé ; s'il diffère, le signaler dans incertitudes).
- « ACCUSE DE RECEPTION N° … » n'est pas une facture : son n° est un n° de commande ; le signaler dans incertitudes.$c$
   where id = '5803ab46-0400-443b-8ec9-40840c6efa82' and nom = 'REXEL' and consignes_lecture is null;
  get diagnostics n = row_count; total := total + n;

  -- Partedis
  update public.fournisseurs set consignes_lecture = $c$Facture PARTEDIS : une facture = une livraison (un seul BL en général).
- En-tête « Facture 9302110 / 571678 du 31.10.2026 » : numero = "9302110". 571678 est notre n° client : jamais un n° de facture ni de BL.
- Ligne « Cde No 18046692 Livraison No 12196097 du 16.10.26 V/ref client : KATELINE » : bl_numero = numero_livraison = "12196097" ; commande_numero = "18046692" ; date_livraison = 16/10/2026 ; reference_client = « KATELINE ».
- Les lignes « éco-contribution PMCB » restent dans le BL.
- Pied : SOUS-TOTAL articles, puis les cases Part. frais port / Frais facturation / Energ. / Eco Taxe, puis TOTAL HORS TAXE. Le BL Partedis est valorisé port, énergie et éco-taxe compris : avec un seul BL, montant_ht du BL = TOTAL HORS TAXE − Frais facturation, et seuls les « Frais facturation » vont dans frais (libellé « Frais facturation »). Avec plusieurs BL : chaque case non nulle du pied va dans frais, avec son libellé imprimé.
- tva_fournisseur attendu : FR57467200515 (recopier celui imprimé ; s'il diffère, le signaler dans incertitudes).$c$
   where id = 'ea6f55a3-d762-49ed-b439-80fd386c1797' and nom = 'Partedis' and consignes_lecture is null;
  get diagnostics n = row_count; total := total + n;

  -- WURTH
  update public.fournisseurs set consignes_lecture = $c$Facture WÜRTH : achat au comptoir Proxi Shop, une facture par passage, un seul BL.
- « N° de facture 4336131218 » → numero. Le ticket de caisse du comptoir porte ce même numéro.
- « N° client 1071124672 » : notre n° client, ignoré.
- « Commande 2283584033 » → commande_numero. « Votre n° de cde STOCK » → reference_client, jamais commande_numero.
- « Livraison/Date 8173115263/ 29.10.2026 » → numero_livraison = bl_numero = "8173115263", date_livraison = 29/10/2026.
- « Montant net 61,08 » = montant HT de la facture et du BL.
- tva_fournisseur attendu : FR57668502966 (recopier celui imprimé ; s'il diffère, le signaler dans incertitudes).$c$
   where id = 'd5376b4f-778e-49c5-bdcf-2ed4637d4998' and nom = 'WURTH' and consignes_lecture is null;
  get diagnostics n = row_count; total := total + n;

  -- ZOLPAN (imprimé CROMOLOGY DISTRIBUTION)
  update public.fournisseurs set consignes_lecture = $c$Facture CROMOLOGY DISTRIBUTION (CENTRE OUEST) : c'est notre fournisseur ZOLPAN (aussi TOLLENS). fournisseur = nom imprimé.
- Ligne machine en tête du document, ex. « #Facture#28746368#31-10-2026#17037178#00100-RCO#30-11-2026#1#200.29#40.06#240.35#EUR# » : n° de facture, date, code client, …, échéance, …, HT, TVA, TTC, devise. Si elle est lisible, elle fait foi pour numero, date_facture, date_echeance, montant_ht, montant_tva, montant_ttc.
- Ligne « N° BL : 15805160 - Expédié le 19/10/2026 (ZANS - ANGERS) - N° Cde : 19879680 du 19/10/2026 » : bl_numero = "15805160", date_livraison = 19/10/2026, commande_numero = "19879680". La ligne suivante « Réf. de cde client : MONTILLERS » → reference_client.
- Pas de sous-total par BL : montant_ht du BL = somme des montants des lignes articles de ce BL.
- « FFVDF FRAIS DE FACTURATION AFFAIRE VDF » est un frais (→ frais, libellé imprimé), jamais une ligne du BL.
- tva_fournisseur attendu : FR28306289307 (recopier celui imprimé ; s'il diffère, le signaler dans incertitudes).$c$
   where id = 'a204ae78-317d-4647-88e4-6794bc7f4189' and nom = 'ZOLPAN' and consignes_lecture is null;
  get diagnostics n = row_count; total := total + n;

  if total <> 4 then
    raise exception 'Consignes de lecture : % fournisseur(s) mis à jour au lieu de 4', total;
  end if;
end $$;
