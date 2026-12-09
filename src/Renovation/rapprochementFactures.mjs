// Moteur déterministe de rapprochement : aucune dépendance à la base ou à l'horloge.
// Montants comparés en centimes pour éviter les erreurs de virgule flottante.
export const centimes = value => value == null || value === "" ? null : Math.round(Number(value) * 100);

export function normaliserNumero(value, regles = {}) {
  let numero = String(value ?? "").trim().toUpperCase();
  if (!numero) return "";
  numero = numero.replace(/\s+/g, "");
  for (const prefixe of regles.prefixes || []) {
    if (numero.startsWith(prefixe.toUpperCase())) numero = numero.slice(prefixe.length);
  }
  if (regles.retirerAgence) {
    // Rexel : la facture écrit « CL-<agence>-619330811-02 », la base « 619330811-02 / 4900 ».
    numero = numero.replace(/^CL-\d{4}-(?=\d)/, "");
    if (/^\d[\d-]*\/\d{4}$/.test(numero)) numero = numero.split("/")[0];
  }
  if (regles.retirerClient && /^\d+\s*\/\s*\d{6}$/.test(numero)) numero = numero.split("/")[0];
  if (regles.retirerZeros !== false) numero = numero.replace(/^0+(?=\d)/, "");
  return numero.replace(/\s*([/-])\s*/g, "$1");
}

// ── N° normalisé enregistré (commandes.numero_normalise) ───────────────────
// Écrit à l'enregistrement d'un document d'achat (BL, ticket, bon…) avec les
// règles du fournisseur (regles_numero), par CETTE fonction et elle seule : la
// saisie et le rapprochement partagent donc exactement le même calcul.
// Pas de n° → null (jamais une chaîne vide : « inconnu » reste visible).
// Toute modification future de regles_numero d'un fournisseur (migration) doit
// être suivie du recalcul de ses documents (script de reprise de la tâche 5,
// docs/projets/rapprochement-factures-reprises/).
export function numeroNormalise(docNumero, regles = {}) {
  return normaliserNumero(docNumero, regles || {}) || null;
}

// Clé « n° de BL » d'un document au rapprochement : la valeur enregistrée si
// elle est présente, sinon le calcul à la volée (même fonction, même résultat).
export function cleNumeroDocument(doc, regles = {}) {
  return doc?.numero_normalise || normaliserNumero(doc?.doc_numero, regles || {});
}

// ── N° de commande fournisseur ─────────────────────────────────────────────
// Rexel imprime sur chaque bloc BL « Notre Réf: 4900000917429 du 22/09/2026 » :
// agence (4 chiffres) + n° de commande (9 chiffres). La même commande s'écrit
// « 4900-000917429 » sur l'extranet et l'accusé de réception, et « 000917429 /
// 4900 » ou « 917429/4900 » dans l'appli. « Votre commande : FOURMOND » est la
// référence du client (souvent un nom de chantier), jamais un n° de commande.
const nettoyerCommande = value => String(value ?? "").trim()
  .replace(/^notre\s*r[ée]f(?:[ée]rence)?\.?\s*:?\s*/i, "")
  .replace(/\s+du\s+\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\s*$/i, "")
  .trim();

// Un n° de commande contient des chiffres et pas de mot : « FOURMOND »,
// « TOUR BOUTON », « MONTILLERS T3 » sont des références client.
export function estNumeroCommande(value) {
  const v = nettoyerCommande(value);
  return /\d/.test(v) && !/\p{L}{3,}/u.test(v);
}

// « 4900000917429 », « 4900-000917429 », « 000917429 / 4900 », « 917429/4900 »
// → « 4900-917429 » (agence-n°, zéros de tête ignorés). Autre forme → null.
export function normaliserCommandeRexel(value) {
  const v = nettoyerCommande(value).replace(/\s+/g, "");
  const sansZeros = n => n.replace(/^0+(?=\d)/, "");
  let m = v.match(/^(\d{4})-?(\d{9})$/);
  if (m) return `${m[1]}-${sansZeros(m[2])}`;
  m = v.match(/^(\d{1,9})\/(\d{4})$/);
  if (m) return `${m[2]}-${sansZeros(m[1])}`;
  return null;
}

// Clé de comparaison d'un n° de commande. La lecture agence + n° ne s'applique
// qu'aux fournisseurs à agence (règle retirerAgence : Rexel). "" = pas un n°.
export function cleCommande(value, regles = {}) {
  if (!estNumeroCommande(value)) return "";
  if (regles.retirerAgence) {
    const rexel = normaliserCommandeRexel(value);
    if (rexel) return `agence:${rexel}`;
  }
  return normaliserNumero(nettoyerCommande(value), regles);
}

// ── Documents d'engagement ─────────────────────────────────────────────────
// Un bon de commande / accusé de réception est un engagement, pas un coût
// (décision du 28/11/2026) : il est consommé par ses BL (tâche 8) et n'est
// jamais proposé comme achat d'un BL de facture, ni par n° de commande, ni par
// n° de facture, ni par montant, ni en regroupement. Seule exception : un
// document qui porte EXACTEMENT le n° du BL (BL saisi avec le mauvais type).
export const TYPES_ENGAGEMENT = Object.freeze(["bon_commande", "accuse_reception"]);
export const estEngagement = doc => TYPES_ENGAGEMENT.includes(doc?.doc_type);
const achatReel = doc => !estEngagement(doc);

const jours = (a, b) => {
  if (!a || !b) return Infinity;
  const x = Date.parse(a + "T00:00:00Z"), y = Date.parse(b + "T00:00:00Z");
  return Number.isFinite(x) && Number.isFinite(y) ? Math.abs(x - y) / 86400000 : Infinity;
};
const montant = row => centimes(row.montant_ht);
const memeMontant = (a, b, tolerance) => a != null && b != null && Math.abs(a - b) <= tolerance;

// Ne jamais lier automatiquement deux documents à la même livraison.
// Les appariements par montant et combinaison sont des propositions uniquement.
export function rapprocherFacture({ livraisons = [], documents = [], fournisseurId, regles = {}, toleranceHt = 0.05, dateFacture, periodeDebut, periodeFin }) {
  const tolerance = centimes(toleranceHt);
  const eligible = documents.filter(d => d.fournisseur_id === fournisseurId &&
    d.statut_facturation === "en_attente_facture" &&
    !d.remplace_par_id && (!dateFacture || !d.date_doc ||
      (Date.parse(dateFacture) - Date.parse(d.date_doc)) / 86400000 <= 60 &&
      Date.parse(d.date_doc) <= Date.parse(dateFacture)));
  const utilises = new Set();
  const resultat = [];
  // Trois clés par livraison, comparées à doc_numero et au n° de commande
  // fournisseur des achats saisis :
  //   « numero »         : n° de BL, ou n° de livraison (Würth « Livraison/Date
  //                        8173115263/ … », Partedis « Livraison No ») ;
  //   « commande »       : n° de commande fournisseur (Rexel « Notre Réf »,
  //                        Würth « Commande 2283584033 ») ;
  //   « numero_facture » : n° de la facture (Würth : le ticket comptoir porte
  //                        le même n° que la facture).
  // Ordre : n° de BL d'abord (Rexel, Partedis, Zolpan). Règle fournisseur
  // regles.numero_facture_d_abord (Würth) : n° de facture d'abord.
  // Seul le n° de BL exact lie sans regarder le montant ; par n° de commande ou
  // de facture, il faut le même montant (± tolérance), sinon c'est une
  // proposition à confirmer.
  const ordre = regles.numero_facture_d_abord ? ["numero_facture", "numero", "commande"] : ["numero", "commande", "numero_facture"];
  for (const livraison of livraisons) {
    const nBls = [...new Set([livraison.bl_numero, livraison.numero_livraison]
      .map(v => normaliserNumero(v, regles)).filter(Boolean))];
    const nCommande = cleCommande(livraison.commande_numero, regles);
    const nFacture = normaliserNumero(livraison.facture_numero, regles);
    const candidats = eligible.filter(d => !utilises.has(d.id));
    // N° du document : commandes.numero_normalise s'il est enregistré, sinon
    // calculé à la volée (cleNumeroDocument) ; n° de commande : à la volée.
    const numero = (d, n) => !!n && (cleNumeroDocument(d, regles) === n || normaliserNumero(d.commande_numero, regles) === n);
    // N° de commande : comparé au n° de commande fournisseur du document ET à
    // son doc_numero (commande saisie avec son n° de commande Rexel).
    const memeCommande = d => [d.numero_commande_fournisseur, d.commande_numero, d.doc_numero]
      .some(v => cleCommande(v, regles) === nCommande);
    const parCle = {
      numero: () => nBls.length ? candidats.filter(d => nBls.some(n => numero(d, n))) : [],
      commande: () => nCommande ? candidats.filter(d => achatReel(d) && memeCommande(d)) : [],
      numero_facture: () => nFacture ? candidats.filter(d => achatReel(d) && numero(d, nFacture)) : [],
    };
    let trouve = null, mode = null;
    const proposes = [];
    for (const cle of ordre) {
      const choix = parCle[cle]().filter(d => !proposes.some(p => p.document === d));
      if (!choix.length) continue;
      const unique = choix.length === 1 ? choix[0] : null;
      // Une référence de commande ou de facture peut couvrir un autre achat :
      // jamais d'attribution automatique si le montant ne correspond pas.
      if (unique && (cle === "numero" || memeMontant(montant(livraison), montant(unique), tolerance))) {
        trouve = unique; mode = cle; break;
      }
      const modeChoix = cle === "numero" ? "numero_ambigu" : cle;
      proposes.push(...choix.map(d => ({ document: d, mode: modeChoix })));
      // N° de BL d'abord : on s'arrête à la première clé qui trouve quelque
      // chose (comportement Rexel inchangé). N° de facture d'abord : s'il ne
      // suffit pas, le n° de BL et le n° de commande sont encore essayés.
      if (!(regles.numero_facture_d_abord && cle === "numero_facture")) break;
    }
    if (trouve) {
      utilises.add(trouve.id);
      const ecart = montant(livraison) == null || montant(trouve) == null ? null : montant(livraison) - montant(trouve);
      resultat.push({ livraison, document: trouve, mode, confirmationRequise: false, ecartCentimes: ecart, conforme: ecart != null && Math.abs(ecart) <= tolerance });
      continue;
    }
    const propositions = [...proposes,
      ...candidats.filter(d => achatReel(d) && !proposes.some(p => p.document === d) && jours(livraison.date_livraison, d.date_doc) <= 3 &&
        memeMontant(montant(livraison), montant(d), tolerance)).map(d => ({ document: d, mode: "montant" }))];
    resultat.push({ livraison, document: null, mode: null, confirmationRequise: propositions.length > 0, propositions, conforme: false });
  }
  // Commande saisie sous son n° de commande et livrée en plusieurs BL (cahier
  // §6 cas 1.2) : les BL de la facture qui portent ce n° de commande et dont la
  // somme égale le montant saisi sont proposés ENSEMBLE, au lieu d'un « BL
  // manquant » sur chacun. Proposition seulement : l'utilisateur confirme.
  const regroupesParCommande = proposerRegroupementsCommande({ resultat, documents: eligible.filter(d => !utilises.has(d.id)), regles, tolerance });
  // Détecter un achat saisi en une fois couvrant 2 ou 3 livraisons (somme des
  // montants). Un regroupement reste une suggestion, jamais lié automatiquement.
  // Jamais un bon de commande / accusé de réception (engagement, pas un coût).
  const nonLies = resultat.filter(r => !r.document);
  for (const doc of eligible.filter(d => achatReel(d) && !utilises.has(d.id) && !regroupesParCommande.has(d.id))) {
    const cible = montant(doc);
    if (cible == null) continue;
    const poss = nonLies.filter(r => montant(r.livraison) != null).slice(0, 25);
    for (let i = 0; i < poss.length; i++) {
      for (let j = i + 1; j < poss.length; j++) {
        const paire = [poss[i], poss[j]];
        const sommes = [[...paire]];
        for (let k = j + 1; k < poss.length; k++) sommes.push([...paire, poss[k]]);
        for (const groupe of sommes) {
          if (Math.abs(groupe.reduce((n, r) => n + montant(r.livraison), 0) - cible) > tolerance) continue;
          for (const r of groupe) {
            r.propositions.push({ document: doc, mode: "regroupement", bls: groupe.map(x => x.livraison.bl_numero) });
            r.confirmationRequise = true;
          }
        }
      }
    }
  }
  const inverses = eligible.filter(d => !utilises.has(d.id) &&
    (!periodeDebut || d.date_doc >= periodeDebut) && (!periodeFin || d.date_doc <= periodeFin));
  return { rapprochements: resultat, absentsFacture: inverses };
}

// ── Regroupement via n° de commande (cahier §6 cas 1.2) ────────────────────
// Un bon de commande / accusé de réception n'est jamais la cible (voir
// estEngagement). Seul un achat réel (BL, ticket) saisi sous le n° de commande l'est.
const MAX_BL_REGROUPEMENT = 12;

// Sous-ensemble (2 BL ou plus) dont la somme égale la cible : tous les BL de la
// commande d'abord ; sinon un sous-ensemble UNIQUE. Plusieurs sous-ensembles
// possibles = ambigu → aucun regroupement proposé.
function sousEnsembleUnique(lignes, cible, tolerance) {
  const somme = g => g.reduce((n, r) => n + montant(r.livraison), 0);
  if (Math.abs(somme(lignes) - cible) <= tolerance) return lignes;
  if (lignes.length > MAX_BL_REGROUPEMENT) return null;
  let trouve = null;
  for (let masque = 1; masque < (1 << lignes.length) - 1; masque++) {
    const groupe = lignes.filter((_, i) => masque & (1 << i));
    if (groupe.length < 2 || Math.abs(somme(groupe) - cible) > tolerance) continue;
    if (trouve) return null;
    trouve = groupe;
  }
  return trouve;
}

// Ajoute à chaque BL concerné une proposition « regroupement_commande » (en
// tête de liste, à la place de la proposition simple du même document).
// Renvoie les id des documents proposés en regroupement.
function proposerRegroupementsCommande({ resultat, documents, regles, tolerance }) {
  const proposes = new Set();
  const candidats = resultat.filter(r => !r.document && montant(r.livraison) != null &&
    cleCommande(r.livraison.commande_numero, regles));
  if (candidats.length < 2) return proposes;
  for (const doc of documents) {
    if (estEngagement(doc)) continue;
    const cible = montant(doc);
    if (cible == null) continue;
    const cles = new Set([doc.numero_commande_fournisseur, doc.commande_numero, doc.doc_numero]
      .map(v => cleCommande(v, regles)).filter(Boolean));
    if (!cles.size) continue;
    const memeCommande = candidats.filter(r => cles.has(cleCommande(r.livraison.commande_numero, regles)));
    if (memeCommande.length < 2) continue;
    const groupe = sousEnsembleUnique(memeCommande, cible, tolerance);
    if (!groupe) continue;
    proposes.add(doc.id);
    const proposition = {
      document: doc, mode: "regroupement_commande",
      bls: groupe.map(r => r.livraison.bl_numero),
      indices: groupe.map(r => resultat.indexOf(r)),
      sommeCentimes: groupe.reduce((n, r) => n + montant(r.livraison), 0),
      montantCentimes: cible,
    };
    for (const r of groupe) {
      r.propositions = [proposition, ...(r.propositions || []).filter(p => p.document !== doc)];
      r.confirmationRequise = true;
    }
  }
  return proposes;
}

// Proposition de regroupement via n° de commande d'un BL (ou null).
export const regroupementCommandePropose = bl =>
  (bl?.propositions || []).find(p => p.mode === "regroupement_commande") || null;

// Écart HT à enregistrer sur chaque liaison (facture_bl.ecart_ht), en euros.
// Un BL seul : montant du BL − montant de l'achat. Plusieurs BL sur le même
// achat (regroupement) : l'écart du GROUPE (somme des BL − achat) est porté par
// le premier BL du groupe, 0 sur les autres — la somme des écarts reste égale
// à l'écart réel, jamais comptée une fois par BL. Montant inconnu → null.
export function ecartLiaisonBl(bl, tous = [bl]) {
  if (!bl?.commande_id) return null;
  const lies = tous.filter(x => x.commande_id === bl.commande_id);
  if (!lies.includes(bl)) lies.push(bl);
  const commande = centimes(bl.commandeMontant ?? bl.montant_commande_ht);
  const montants = lies.map(x => centimes(x.montant_ht));
  if (commande == null || montants.some(m => m == null)) return null;
  if (lies.length > 1 && lies[0] !== bl) return 0;
  return (montants.reduce((n, m) => n + m, 0) - commande) / 100;
}

// Statut d'une liaison BL ↔ document d'achat : il ne dépend QUE des montants.
// La façon dont la liaison a été trouvée (numéro, montant, proposition choisie…)
// reste dans mode_rapprochement pour la traçabilité, sans changer le statut.
// Plusieurs BL liés au même document (regroupement) sont comparés ensemble.
export function statutLiaisonBl(bl, tous = [bl], toleranceHt = 0.05) {
  if (!bl?.commande_id) return "manquant";
  const lies = tous.filter(x => x.commande_id === bl.commande_id);
  if (!lies.includes(bl)) lies.push(bl);
  const montants = lies.map(x => centimes(x.montant_ht));
  const commande = centimes(bl.commandeMontant ?? bl.montant_commande_ht);
  if (commande == null || montants.some(m => m == null)) return "ecart";
  const somme = montants.reduce((n, m) => n + m, 0);
  return Math.abs(somme - commande) <= centimes(toleranceHt) ? "rapproche" : "ecart";
}

export function verifierTotalFacture({ livraisons = [], frais = [], total_ht, toleranceHt = 0.05 }) {
  const somme = [...livraisons, ...frais].reduce((s, l) => s + (centimes(l.montant_ht) || 0), 0);
  const attendu = centimes(total_ht);
  return { sommeCentimes: somme, ecartCentimes: attendu == null ? null : attendu - somme,
    conforme: attendu != null && Math.abs(attendu - somme) <= centimes(toleranceHt) };
}

// Frais liés au compte ou à la facture (absents du bon de livraison).
export const estFraisFacturation = (libelle) => /frais\s*(de\s*)?factur/i.test(String(libelle ?? ""));

/**
 * Règle fournisseur « montant du BL » (fournisseurs.regles_numero.montant_bl) :
 *   "sous_total_bl" (défaut, ex. Rexel) : montant imprimé par BL, inchangé ;
 *   "total_ht_facture" (ex. Partedis) : le bon d'emporte est valorisé port,
 *     énergie et éco-taxe compris. Pour une facture à UN SEUL BL, montant du BL
 *     = TOTAL HT de la facture − « Frais facturation » ; seuls ces frais de
 *     facturation restent en frais de facture. Plusieurs BL : rien n'est
 *     réparti automatiquement (frais proposés, à confirmer).
 * @returns { bls, frais, applique: boolean }
 */
export function appliquerRegleMontantBl({ regles = {}, bls = [], frais = [], totalHt }) {
  const total = centimes(totalHt);
  if (regles.montant_bl !== "total_ht_facture" || bls.length !== 1 || total == null) {
    return { bls, frais, applique: false };
  }
  const fraisFacturation = frais.filter(f => estFraisFacturation(f?.libelle));
  const montantBl = total - fraisFacturation.reduce((n, f) => n + (centimes(f.montant_ht) || 0), 0);
  return {
    bls: [{ ...bls[0], montant_ht: montantBl / 100 }],
    frais: fraisFacturation,
    applique: true,
  };
}
