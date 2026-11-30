// Factures INVENTÉES — données fictives (n° de facture, de BL, de commande,
// montants, adresses et noms imaginaires). Aucun texte de vraie facture.
//
// Chaque fonction renvoie les pages d'une facture sous la forme que pdf.js
// donne dans le navigateur : [[{ str, x, y, w, h }]] (y croît vers le haut).
// La mise en page, les libellés et la façon dont les totaux se recoupent
// reprennent le format de chaque fournisseur (fiches « comment lire » du
// cahier, §3), pour que les lecteurs soient testés dans les mêmes conditions.

const H = 7;
// Une ligne : [x, texte, largeur?] → éléments pdf.js à la hauteur y.
function L(y, cellules) {
  return cellules.map(([x, str, w]) => ({ str, x, y, w: w ?? str.length * 4.4, h: H }));
}
const page = (...lignes) => lignes.flat();

// ─── REXEL ─────────────────────────────────────────────────────────────────

function enteteRexel(numero, date, n, total) {
  return [
    L(808, [[251, "FACTURE"], [331, `N° ${numero}`]]),
    L(790, [[251, `Le ${date}`], [331, `Page : 00${n} / 00${total}`]]),
    L(765, [[251, "N° Client :"], [331, "1000001"]]),
    L(750, [[251, "N° T.V.A :"], [331, "FR52921024584"]]),
    L(728, [[298, "Attention cette facture est en envoi dématérialisé fiscalement"]]),
  ];
}
const piedRexel = () => [
  L(40, [[150, "REXEL France SAS - 1 rue Imaginaire - 75000 PARIS"]]),
  L(30, [[150, "Code NAF 4669A - Numéro de TVA intra-communautaire : FR26309304616"]]),
];
// Ligne d'article : n° de ligne, référence, prix, remise, prix net, qté, U, total, code TVA.
const articleRexel = (y, ligne, ref, total) => [
  L(y, [[53, ligne], [75, ref], [297, "10,00000"], [357, "20,00"], [412, "8,00000"], [467, "1"], [486, "U"], [515, total], [556, "2"]]),
  L(y - 8, [[77, `ARTICLE FICTIF ${ref}`]]),
];
// Tableau du pied : en-têtes (2 rangées) puis une rangée par code TVA.
function totauxRexel(y, { hors, deee, total, pfa, net, tva, ttc }) {
  return [
    L(y, [[53, "Code", 15], [77, "Total H.T. hors", 43], [134, "Total H.T.", 28], [184, "Total H.T.", 28], [230, "P.F.A", 16],
      [290, "NET H.T.", 26], [332, "Taux de T.V.A.", 42], [396, "Total", 15], [445, "Total NET H.T.", 55], [527, `${net} €`, 37]]),
    L(y - 6, [[53, "T.V.A", 16], [87, "D.E.E.E", 22], [137, "D.E.E.E", 22], [344, "(en %)", 18], [395, "T.V.A.", 17]]),
    L(y - 20, [[59, "2", 4], [93, hors, 27], [153, deee, 17], [193, total, 27], [237, pfa, 13], [298, net, 27], [358, "20,00", 17],
      [398, tva, 27], [464, "Total T.V.A.", 39], [527, `${tva} €`, 37]]),
    L(y - 47, [[48, "Merci d'adresser votre réglement et le coupon détachable à l'adresse ci-dessous"], [527, `${ttc} €`, 37]]),
    L(y - 55, [[465, "NET T.T.C.", 36]]),
  ];
}

// Facture mensuelle : 5 BL sur 2 pages (un BL à cheval), « CL- » et agence
// 4903, « Chantier n° », un montant à séparateur de milliers, P.F.A. 9,90.
// Σ BL = 120,40 + 75,10 + 1 234,50 + 18,09 + 9,99 = 1 458,08 ; + P.F.A. = 1 467,98.
export function rexelMensuelle() {
  return [
    page(
      ...enteteRexel("910000001", "31/10/2026", 1, 2),
      L(700, [[53, "Échéance : 30/11/2026 Réglement : Lettre de change directe"]]),
      L(680, [[53, "N° Réference Prix unitaire Remise Prix Net Qté Unité Prix total Code"]]),
      L(660, [[53, "Votre commande : ALPHA"]]),
      L(652, [[53, "Notre Réf: 4900000600001 du 02/10/2026"]]),
      L(644, [[53, "Notre BL n° 000500101 expédié le 02/10/2026"]]),
      ...articleRexel(634, "0010", "REFA001", "100,40"),
      ...articleRexel(616, "0020", "REFA002", "20,00"),
      L(600, [[53, "Sous total HT BL 000500101"], [515, "120,40"]]),
      L(590, [[53, "Notre Réf: 4900000600002 du 06/10/2026"]]),
      L(582, [[53, "Notre BL n° 000500102 expédié le 06/10/2026"]]),
      ...articleRexel(572, "0010", "REFA003", "75,10"),
      L(556, [[53, "Sous total HT BL 000500102"], [515, "75,10"]]),
      L(548, [[53, "Sous total commande ALPHA"], [515, "195,50"]]),
      L(536, [[53, "Votre commande : BRAVO"]]),
      L(528, [[53, "Notre Réf: 4900000600003 du 20/10/2026"]]),
      L(520, [[53, "Chantier n° TLV"]]),
      L(512, [[53, "Notre BL n° CL-4900-700000001-01 expédié le 23/10/2026"]]),
      ...articleRexel(502, "0010", "REFB001", "1 000,00"),
      ...piedRexel(),
    ),
    page(
      ...enteteRexel("910000001", "31/10/2026", 2, 2),
      ...articleRexel(680, "0020", "REFB002", "234,50"),
      L(664, [[53, "Sous total HT BL CL-4900-700000001-01"], [515, "1 234,50"]]),
      L(656, [[53, "Sous total commande BRAVO Chantier n° TLV"], [515, "1 234,50"]]),
      L(644, [[53, "Votre commande : CHARLIE"]]),
      L(636, [[53, "Notre Réf: 4903000700001 du 16/10/2026"]]),
      L(628, [[53, "Notre BL n° CL-4903-700000002-01 expédié le 16/10/2026"]]),
      ...articleRexel(618, "0010", "REFC001", "7,19"),
      L(602, [[77, "PORT/BON DE LIV."], [515, "10,90"]]),
      L(594, [[53, "Sous total HT BL CL-4903-700000002-01"], [515, "18,09"]]),
      L(586, [[53, "Notre Réf: 4903000700002 du 17/10/2026"]]),
      L(578, [[53, "Notre BL n° 000150001 expédié le 17/10/2026"]]),
      ...articleRexel(568, "0010", "REFC002", "9,99"),
      L(552, [[53, "Sous total HT BL 000150001"], [515, "9,99"]]),
      L(544, [[53, "Sous total commande CHARLIE"], [515, "28,08"]]),
      ...totauxRexel(225, { hors: "1 450,00", deee: "8,08", total: "1 458,08", pfa: "9,90", net: "1 467,98", tva: "293,60", ttc: "1 761,58" }),
      ...piedRexel(),
    ),
  ];
}

// Facture comptant à l'unité : 1 BL, pas d'échéance, pas de P.F.A.
export function rexelComptant() {
  return [page(
    ...enteteRexel("490000001", "17/11/2026", 1, 1),
    L(680, [[53, "N° Réference Prix unitaire Remise Prix Net Qté Unité Prix total Code"]]),
    L(672, [[53, "Paiement au comptant. Tient lieu de bon de livraison et emporte remise de la marchandise mentionnée."]]),
    L(660, [[53, "Votre commande : DELTA"]]),
    L(652, [[53, "Notre Réf: 4900000600009 du 17/11/2026"]]),
    L(644, [[53, "Notre BL n° 000500200 expédié le 17/11/2026"]]),
    ...articleRexel(634, "0010", "REFD001", "250,00"),
    L(618, [[53, "Sous total HT BL 000500200"], [515, "250,00"]]),
    L(610, [[53, "Sous total commande DELTA"], [515, "250,00"]]),
    ...totauxRexel(225, { hors: "250,00", deee: "0,00", total: "250,00", pfa: "0,00", net: "250,00", tva: "50,00", ttc: "300,00" }),
    ...piedRexel(),
  )];
}

// ─── PARTEDIS ──────────────────────────────────────────────────────────────

function pagePartedis({ numero, n, nb, corps, cases, total, tva, ttc }) {
  const valeurs = [];
  if (cases.port) valeurs.push([40, cases.port, 19]);
  if (cases.facturation) valeurs.push([115, cases.facturation, 19]);
  if (cases.energie) valeurs.push([175, cases.energie, 19]);
  if (cases.eco) valeurs.push([250, cases.eco, 19]);
  if (cases.escompte) valeurs.push([330, cases.escompte, 19]);
  return page(
    L(800, [[30, "ANGERS"]]),
    L(790, [[30, "CHAUFFAGE SANITAIRE"]]),
    L(760, [[300, `Facture ${numero} 500000/ du 31.10.2026`]]),
    L(750, [[300, "No TVA client : FR52921024584"]]),
    L(730, [[300, `Page ${n}/${nb}`]]),
    L(582, [[30, "CODE", 26], [180, "DESIGNATION", 63], [387, "QUANTITE", 46], [530, "MONTANT", 45]]),
    ...corps,
    L(136, [[17, "Part. frais port", 57], [90, "Frais facturation", 65], [170, "Energ.", 27], [224, "Eco Taxe - Mobilier", 77], [320, "Escompte", 40]]),
    L(129, [[385, "TOTAL HORS TAXE", 94], [544, total, 31]]),
    valeurs.length ? L(124, valeurs) : [],
    L(110, [[385, "T.V.A % 20.00"], [544, tva, 31]]),
    L(84, [[385, "TOTAL T.T.C EUR"], [544, ttc, 31]]),
    L(70, [[17, "Réglement : LCRA 30 jours fin de mois au 30/11/26"]]),
    L(30, [[17, "PARTEDIS Chauffage Sanitaire - SAS fictive - N.TVA : FR57467200515"]]),
  );
}
const lignePartedis = (y, code, montant) => L(y, [[25, `${code}ARTICLE FICTIF ${code}`], [387, "10.00p."], [444, "1.00"], [501, "1.00p."], [535, montant]]);

// 1 BL + frais de facturation : 40.00 + 4.20 + 0.50 = 44.70 (éco-taxe .12 pour information).
export function partedisAvecFraisFacturation() {
  return [pagePartedis({
    numero: "9400001", n: 1, nb: 1, total: "44.70", tva: "8.94", ttc: "53.64",
    cases: { facturation: "4.20", energie: "0.50", eco: ".12" },
    corps: [
      L(560, [[25, "Cde No 18900001 Livraison No 12900001 du 01.10.26 V/ref client : Echo/RDC"]]),
      lignePartedis(548, "11111", "30.00"),
      lignePartedis(536, "22222", "10.00"),
      L(500, [[25, "SOUS-TOTAL ----------- 40.00"]]),
    ],
  })];
}

// 1 BL avec port : 100.00 + 10.00 + 1.30 = 111.30.
export function partedisAvecPort() {
  return [pagePartedis({
    numero: "9400002", n: 1, nb: 1, total: "111.30", tva: "22.26", ttc: "133.56",
    cases: { port: "10.00", energie: "1.30" },
    corps: [
      L(560, [[25, "Cde No 18900002 Livraison No 12900002 du 20.10.26 V/ref client : Foxtrot"]]),
      lignePartedis(548, "33333", "100.00"),
      L(500, [[25, "SOUS-TOTAL ----------- 100.00"]]),
    ],
  })];
}

// 2 pages, pied répété sur chaque page : 200.00 + 2.60 = 202.60.
export function partedisDeuxPages({ escompte = "" } = {}) {
  const commun = { numero: "9400003", nb: 2, total: "202.60", tva: "40.52", ttc: "243.12", cases: { energie: "2.60", eco: "1.50", escompte } };
  return [
    pagePartedis({ ...commun, n: 1, corps: [
      L(560, [[25, "Cde No 18900003 Livraison No 12900003 du 28.10.26 V/ref client : GOLF"]]),
      lignePartedis(548, "44444", "150.00"),
    ] }),
    pagePartedis({ ...commun, n: 2, corps: [
      lignePartedis(560, "55555", "50.00"),
      L(500, [[25, "SOUS-TOTAL ----------- 200.00"]]),
    ] }),
  ];
}

// ─── WÜRTH ─────────────────────────────────────────────────────────────────

function enteteWurth(numero, date, n, nb) {
  return [
    L(800, [[300, "FACTURE"]]),
    L(790, [[300, `N° de facture ${numero}`]]),
    L(780, [[300, "N° client 1000000002"]]),
    L(770, [[300, `Date de la facture ${date}`]]),
    L(760, [[300, "TVA intracommunautaire : FR52921024584"]]),
    L(750, [[300, `Page ${n} / ${nb}`]]),
  ];
}
const piedWurth = () => [L(30, [[40, "Würth France SAS fictive - N° TVA FR 57 668 502 966"]])];
const totauxWurth = (y, { net, eco, base, tva, ttc, ttcMemeLigne }) => [
  L(y, [[40, "TVA Mont. de base Taux TVA Montant TVA Montant net"], [520, net]]),
  L(y - 10, [[40, eco ? "Code EUR EUR ECO-Contribution (REP-PMCB) HT" : "Code EUR EUR"], ...(eco ? [[520, eco]] : [])]),
  L(y - 20, [[40, "TVA"], [520, tva]]),
  L(y - 30, [[40, `A8 ${base} 20,00 % ${tva}`]]),
  ttcMemeLigne
    ? L(y - 40, [[40, "N° de TVA client: FR52921024584 Montant TTC en EUR"], [520, ttc]])
    : [L(y - 40, [[40, "N° de TVA client: FR52921024584 Montant TTC en EUR"]]), L(y - 50, [[520, ttc]])],
  L(y - 70, [[40, "Mode de paiement: Traite directe"]]),
  L(y - 80, [[40, `Sans déduction jusqu'au 28.11.2026`]]),
].flat();
const livraisonWurth = (y, n, date) => [
  L(y, [[40, "Livraison/Date Point d'expédition Adresse de livraison"]]),
  L(y - 10, [[40, `${n}/ ${date} Entrepôt central MAGASIN FICTIF`]]),
];
const articleWurth = (y, pos, montant) => L(y, [[40, `${pos} 0600000000 961 1 1 ${montant} 1`], [520, montant]]);

// Simple, « Votre n° de cde STOCK » : 50,00 HT.
export function wurthSimple() {
  return [page(
    ...enteteWurth("4400000001", "29.10.2026", 1, 1),
    L(700, [[40, "Votre n° de cde STOCK Commande 2290000001"]]),
    L(690, [[40, "Date de commande 28.10.2026 Date de commande 28.10.2026"]]),
    ...livraisonWurth(650, "8100000001", "29.10.2026"),
    articleWurth(620, "1", "50,00"),
    ...totauxWurth(300, { net: "50,00", base: "50,00", tva: "10,00", ttc: "60,00" }),
    ...piedWurth(),
  )];
}

// Éco-contribution hors « Montant net », sans référence client, TTC sur la
// même ligne : 120,00 + 1,50 = 121,50.
export function wurthEcoContribution() {
  return [page(
    ...enteteWurth("4400000002", "28.10.2026", 1, 1),
    L(700, [[40, "Date de commande 28.10.2026 Commande 2290000002"]]),
    ...livraisonWurth(650, "8100000002", "28.10.2026"),
    articleWurth(620, "1", "70,00"),
    articleWurth(600, "2", "50,00"),
    ...totauxWurth(300, { net: "120,00", eco: "1,50", base: "121,50", tva: "24,30", ttc: "145,80", ttcMemeLigne: true }),
    ...piedWurth(),
  )];
}

// Totaux en page 2, n° de facture répété : 33,00 HT, référence ALPHA.
export function wurthDeuxPages() {
  return [
    page(
      ...enteteWurth("4400000003", "22.10.2026", 1, 2),
      L(700, [[40, "Votre n° de cde ALPHA Commande 2290000003"]]),
      ...livraisonWurth(650, "8100000003", "22.10.2026"),
      articleWurth(620, "1", "18,00"),
      ...piedWurth(),
    ),
    page(
      L(790, [[300, "N° de facture 4400000003"]]),
      L(780, [[300, "Page 2 / 2"]]),
      articleWurth(700, "2", "15,00"),
      ...totauxWurth(400, { net: "33,00", base: "33,00", tva: "6,60", ttc: "39,60" }),
      ...piedWurth(),
    ),
  ];
}

// ─── CROMOLOGY (ZOLPAN) ────────────────────────────────────────────────────

const articleCromology = (y, code, montant) =>
  L(y, [[28, code, 29], [70, `ARTICLE FICTIF ${code}`], [248, "1.000", 18], [281, "UN", 10], [365, "1.000", 18], [394, "UN", 10], [455, "10.00", 18], [496, "1,0000", 21], [556, montant, 18]]);

// 2 BL sans sous-total (somme des lignes), F.F. 1.34 au pied :
// BL 1 = 22.50 + 20.00 + 70.00 = 112.50 ; BL 2 = 40.00 + 15.25 = 55.25 ;
// pied HT 167.75 + F.F. 1.34 = 169.09 (ligne machine).
export function cromologyDeuxBl() {
  return [page(
    L(820, [[10, "#Facture#29000001#31-10-2026#17000001#00100-RCO#30-11-2026#1#169.09#33.82#202.91#EUR#FRxxxxxxxxxxx##CLIENT FICTIF#1 RUE IMAGINAIRE|49000 VILLE#"]]),
    L(800, [[300, "Facture N°29000001 du 31/10/2026"]]),
    L(780, [[30, "CROMOLOGY DISTRIBUTION CENTRE OUEST"]]),
    L(770, [[30, "SIREN RCS fictif - N° Intracom : FR28306289307"]]),
    L(700, [[30, "30/11/2026 Traite directe en banque"]]),
    L(680, [[30, "Code Désignation Qtés Unité Condi. Qtés Unité Prix Rem. Prix Unit. Montant"]]),
    L(450, [[28, "N° BL : 15900001 - Expédié le 26/10/2026 (MAGASIN - VILLE) - N° Cde : 19900001 du 26/10/2026"]]),
    L(442, [[28, "Réf. de cde client : HOTEL"]]),
    articleCromology(432, "AB0001", "22.50"),
    L(424, [[70, "REF-FOURNISSEUR-1"]]),
    articleCromology(414, "AB0002", "20.00"),
    articleCromology(400, "AB0003", "70.00"),
    L(380, [[28, "N° BL : 15900002 - Expédié le 27/10/2026 (MAGASIN - VILLE) - N° Cde : 19900002 du 27/10/2026"]]),
    L(372, [[28, "Réf. de cde client :"]]),
    articleCromology(362, "AB0004", "40.00"),
    articleCromology(348, "AB0005", "15.25"),
    L(140, [[29, "Nos coordonnées bancaires"]]),
    L(133, [[204, "F.F. (", 20], [226, "€)", 8], [303, "Taux TVA", 37], [362, "Montant HT(€)", 55], [430, "Montant TVA(€)", 55], [500, "Montant TTC(€)", 55]]),
    L(114, [[29, "IBAN : FR00 FICTIF", 60], [218, "1.34", 18], [324, "20.0%", 26], [394, "167.75", 28], [460, "33.82", 22], [530, "202.91", 28]]),
  )];
}

// ─── Outils de test ────────────────────────────────────────────────────────

// Remplace le texte d'un élément (pour fausser une valeur à dessein).
export function remplacer(pages, avant, apres) {
  return pages.map(p => p.map(it => it.str === avant ? { ...it, str: apres } : it));
}
