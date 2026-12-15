// ─────────────────────────────────────────────────────────────────────────────
// passerellesTransmission — règles du projet « Passerelles Invest ↔
// Rénovation », lot 2 : transmission d'un bien Invest à la Rénovation.
// (docs/project/PASSERELLES-INVEST-RENOVATION-COMPTE-RENDU.md)
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// lignes, la date et l'auteur arrivent en paramètre. Façade front :
// passerellesTransmission.js.
//
// Rien n'est recopié :
//   - bien transmissible / abandonné : src/Invest/statutBien.mjs (ré-exporté
//     par actionBien.mjs) ;
//   - « offre en cours » = « retenu » : statutBien() de offre2Vue.mjs ;
//   - budget travaux (prix_travaux, repli visite_data.finance.budget_travaux_ttc) :
//     resumeBien() de offre2Vue.mjs ;
//   - chargé d'affaires effectif : statutsChantier.mjs ;
//   - destinataire des notifications : passerellesNotificationsV1.mjs.
//
// Contenu :
//   1. acquereursDuBien()       : choix de l'acquéreur (étape 1), pré-sélection ;
//   2. classerOperations()      : opérations proposées pour « rattacher » (étape 3) ;
//   3. operationACreer(), champsLienInvest() : ce qui est écrit ;
//   4. recapTransmission()      : récapitulatif + contrôle avant validation ;
//   5. bandeauBudget()          : budget figé vs budget Invest actuel (Q2) ;
//   6. bandeauAbandon(), planAbandons() : bien abandonné après transmission (Q3) ;
//   7. blocProvenance()         : contenu du bloc « Provenance Invest » ;
//   8. messages d'erreur lisibles (deuxième transmission, migration absente).
// ─────────────────────────────────────────────────────────────────────────────
import { statutBien, resumeBien } from "../Invest/dossiers/offre2Vue.mjs";
import { bienTransmissible, abandonBien } from "../Invest/actionBien.mjs";
import { avisDuBien } from "../Invest/statutBien.mjs";
import { normaliserNom } from "../Invest/crm/rapprochement.mjs";
import { chargeAffairesEffectif } from "../Renovation/statutsChantier.mjs";

const txt = (v) => (v == null ? "" : String(v).trim());
const memeId = (a, b) => txt(a) !== "" && txt(a) === txt(b);
const jourFr = (iso) => { const j = txt(iso).slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(j) ? j.split("-").reverse().join("/") : ""; };
const FORMAT_EUR = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
export const euros = (n) => `${FORMAT_EUR.format(Math.round(n))} €`;

export { bienTransmissible, abandonBien };

/** Libellé court d'un bien : « adresse, ville ». */
export function libelleBien(bien) {
  return [txt(bien?.adresse), txt(bien?.ville)].filter(Boolean).join(", ") || "bien sans adresse";
}
export const nomClientInvest = (c) => [txt(c?.prenom), txt(c?.nom)].filter(Boolean).join(" ") || "client sans nom";

// ─── 1. Acquéreur ────────────────────────────────────────────────────────────
/**
 * Acquéreurs proposés : les clients des propositions de CE bien (une ligne
 * par client). « offre en cours » et « retenu » (vue Mission) sont la même
 * chose (statutBien → « retenu »). Pré-sélection SEULEMENT s'il y a un seul
 * client retenu ; sinon le choix est obligatoire, jamais deviné.
 * @param {Array<{ client_id, statut, client?: { id, nom, prenom } }>} propositions
 * → { choix: [{ clientId, nom, statut, retenu }], preselection, raison }
 */
export function acquereursDuBien(propositions = []) {
  const parClient = new Map();
  for (const p of Array.isArray(propositions) ? propositions : []) {
    const id = txt(p?.client_id || p?.client?.id);
    if (!id) continue;
    const retenu = statutBien(p.statut) === "retenu";
    const avant = parClient.get(id);
    if (!avant || (retenu && !avant.retenu)) {
      parClient.set(id, { clientId: id, nom: nomClientInvest(p.client), statut: txt(p.statut) || "statut non renseigné", retenu });
    }
  }
  const choix = [...parClient.values()].sort((a, b) => Number(b.retenu) - Number(a.retenu) || a.nom.localeCompare(b.nom, "fr"));
  const retenus = choix.filter((c) => c.retenu);
  if (!choix.length) return { choix, preselection: null, raison: "Aucune proposition sur ce bien : proposer d'abord le bien à son acquéreur (fiche du bien, « Proposer à un client »)." };
  if (retenus.length === 1) return { choix, preselection: retenus[0].clientId, raison: `Pré-sélectionné : seule proposition « offre en cours » (${retenus[0].nom}).` };
  if (retenus.length > 1) return { choix, preselection: null, raison: `${retenus.length} propositions « offre en cours » : choisir l'acquéreur.` };
  return { choix, preselection: null, raison: "Aucune proposition « offre en cours » : choisir l'acquéreur." };
}

// ─── 2. Opérations proposées pour « rattacher » ─────────────────────────────
/** Code postal (5 chiffres) et ville d'une adresse libre d'opération (« 15 rue … 49310, Montilliers »). */
export function lireVilleCodePostal(adresse) {
  const s = txt(adresse);
  const cp = (s.match(/\b(\d{5})\b/) || [])[1] || "";
  let ville = "";
  if (s.includes(",")) ville = s.slice(s.lastIndexOf(",") + 1);
  else if (cp) ville = s.slice(s.indexOf(cp) + 5);
  ville = ville.replace(/\b\d{5}\b/g, "").trim();
  return { cp, ville };
}

/** Distance d'édition (Levenshtein), bornée aux petits textes. */
function distance(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m || !n) return Math.max(m, n);
  let prec = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cour = [i];
    for (let j = 1; j <= n; j++) cour[j] = Math.min(prec[j] + 1, cour[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prec = cour;
  }
  return prec[n];
}
const sansDoubles = (s) => s.replace(/(.)\1+/g, "$1");
const compact = (s) => (normaliserNom(s) || "").replace(/\b(sur|sous|les|le|la|de|du|des|en|lès|st|saint)\b/g, " ").replace(/\s+/g, "");

/**
 * Deux noms de ville désignent-ils (probablement) la même ville ? Casse,
 * accents, tirets et lettres doublées ignorés ; une faute de frappe tolérée
 * (cas réel : « Montiliers » côté bien, « Montilliers » côté opération).
 * → "meme" | "proche" | null
 */
export function comparerVilles(a, b) {
  const x = normaliserNom(a), y = normaliserNom(b);
  if (!x || !y) return null;
  if (x === y) return "meme";
  const cx = compact(a), cy = compact(b);
  if (cx && cx === cy) return "meme";
  if (sansDoubles(cx) === sansDoubles(cy)) return "proche";
  const seuil = Math.min(cx.length, cy.length) >= 8 ? 2 : 1;
  return distance(cx, cy) <= seuil ? "proche" : null;
}

/**
 * Opérations proposées pour rattacher le bien. En tête : même code postal,
 * même ville ou ville d'orthographe proche ; puis les autres par nom. Le
 * choix reste MANUEL : rien n'est rattaché d'office. Une opération déjà liée
 * à un AUTRE bien est listée mais non proposable. Opérations archivées écartées.
 * @param {{ bien, operations: Array, liens: Array<{ id, invest_bien_id }> }} p
 * → [{ operation, proposable, raison, indice, rang }]
 */
export function classerOperations({ bien, operations = [], liens = [] } = {}) {
  const lienParOp = new Map((Array.isArray(liens) ? liens : []).filter((l) => l?.invest_bien_id).map((l) => [txt(l.id), txt(l.invest_bien_id)]));
  const cpBien = txt(bien?.code_postal);
  const villeBien = txt(bien?.ville);
  const sortie = [];
  for (const op of Array.isArray(operations) ? operations : []) {
    if (!op?.id || op.archive_le) continue;
    const { cp, ville } = lireVilleCodePostal(op.adresse);
    const indices = [];
    let rang = 3;
    if (cpBien && cp && cp === cpBien) { indices.push("même code postal"); rang = 1; }
    const v = comparerVilles(villeBien, ville || op.nom);
    if (v === "meme") { indices.push("même ville"); rang = Math.min(rang, 1); }
    else if (v === "proche") { indices.push("ville d'orthographe proche"); rang = Math.min(rang, 2); }
    const lie = lienParOp.get(txt(op.id));
    const autreBien = lie && !memeId(lie, bien?.id);
    sortie.push({
      operation: op,
      proposable: !autreBien,
      raison: autreBien ? "déjà liée à un autre bien Invest" : "",
      indice: indices.join(", "),
      rang: autreBien ? 4 : rang,
    });
  }
  return sortie.sort((a, b) => a.rang - b.rang || txt(a.operation.nom).localeCompare(txt(b.operation.nom), "fr"));
}

// ─── 3. Ce qui est écrit ─────────────────────────────────────────────────────
/** Budget travaux Invest ACTUEL du bien (même règle que la vue Mission). null = non renseigné. */
export function budgetInvest(bien) {
  return resumeBien(bien || {}).travaux;
}
export const libelleBudget = (n) => (n == null ? "budget non renseigné" : euros(n));

/** Opération à créer (Q7 : SEULE, sans chantier ; sans chargé d'affaires). `id` fourni par l'appelant. */
export function operationACreer({ bien, clientRenovationId, id }) {
  const ville = txt(bien?.ville);
  const rue = txt(bien?.adresse);
  const cp = txt(bien?.code_postal);
  return {
    id: txt(id),
    nom: ville || rue || "Opération transmise par Invest",
    adresse: [[rue, cp].filter(Boolean).join(" "), ville].filter(Boolean).join(", "),
    couleur: "#888888",
    client_id: txt(clientRenovationId) || null,
    charge_affaires_id: null,
    charge_affaires_nom: null,
  };
}

/** Colonnes invest_* posées sur l'opération (créée ou existante). `le` : date ISO fournie par l'appelant. */
export function champsLienInvest({ bienId, acquereurId, auteur, le, budget }) {
  return {
    invest_bien_id: txt(bienId) || null,
    invest_client_id: txt(acquereurId) || null,
    invest_transmis_le: txt(le) || null,
    invest_transmis_par: txt(auteur) || null,
    invest_budget_transmis: budget == null ? null : Number(budget),
  };
}
export const COLONNES_LIEN_INVEST = Object.freeze(["invest_bien_id", "invest_client_id", "invest_transmis_le", "invest_transmis_par", "invest_budget_transmis"]);

// ─── 4. Récapitulatif et contrôle ────────────────────────────────────────────
export const MODES_OPERATION = Object.freeze([
  Object.freeze({ id: "creer", label: "Créer une nouvelle opération" }),
  Object.freeze({ id: "rattacher", label: "Rattacher à une opération existante" }),
]);

/**
 * Récapitulatif avant validation + contrôle : bien transmissible, pas déjà
 * transmis, acquéreur choisi, client Rénovation choisi, opération choisie et
 * libre (pas liée à un autre bien).
 * @param {{ bien, lienExistant, acquereur, clientRenovation, libelleClientRenovation?, mode, operation, liens }} p
 * → { ok, erreurs: [texte], lignes: [[libellé, valeur]], budget }
 */
export function recapTransmission({ bien, lienExistant = null, acquereur = null, clientRenovation = null, libelleClientRenovation = "", mode = null, operation = null, liens = [] } = {}) {
  const erreurs = [];
  if (!bien?.id) erreurs.push("Bien inconnu.");
  else if (!bienTransmissible(bien)) erreurs.push("Offre non acceptée : seul un bien dont l'offre est acceptée (carte « Offre d'achat ») se transmet.");
  if (lienExistant) erreurs.push("Ce bien a déjà été transmis à la Rénovation : une deuxième transmission est impossible.");
  if (!acquereur?.clientId && !acquereur?.id) erreurs.push("Choisir l'acquéreur (étape 1).");
  if (!clientRenovation?.id) erreurs.push("Choisir ou créer le client Rénovation (étape 2).");
  if (mode !== "creer" && mode !== "rattacher") erreurs.push("Choisir : créer une nouvelle opération ou rattacher à une opération existante (étape 3).");
  if (mode === "rattacher") {
    if (!operation?.id) erreurs.push("Choisir l'opération à laquelle rattacher le bien (étape 3).");
    else {
      const lie = (Array.isArray(liens) ? liens : []).find((l) => memeId(l?.id, operation.id) && l.invest_bien_id);
      if (lie && !memeId(lie.invest_bien_id, bien?.id)) erreurs.push(`L'opération « ${txt(operation.nom)} » est déjà liée à un autre bien Invest.`);
      if (operation.archive_le) erreurs.push(`L'opération « ${txt(operation.nom)} » est archivée.`);
    }
  }
  const budget = budgetInvest(bien);
  const opLibelle = mode === "creer"
    ? `nouvelle opération « ${operationACreer({ bien, clientRenovationId: clientRenovation?.id, id: "" }).nom} » (sans chantier, chargé d'affaires à désigner)`
    : mode === "rattacher" && operation ? `opération existante « ${txt(operation.nom)} » (client, chargé d'affaires et chantiers inchangés)` : "à choisir";
  const lignes = [
    ["Bien", bien ? `${libelleBien(bien)} — ${avisDuBien(bien.statut)}` : "—"],
    ["Acquéreur", acquereur ? (acquereur.nom || nomClientInvest(acquereur)) : "à choisir"],
    ["Client Rénovation", clientRenovation ? (txt(libelleClientRenovation) || "client choisi") : "à choisir"],
    ["Opération", opLibelle],
    ["Budget transmis", libelleBudget(budget)],
  ];
  return { ok: erreurs.length === 0, erreurs, lignes, budget };
}

// ─── 5. Budget figé vs budget actuel (Q2) ───────────────────────────────────
/**
 * Bandeau « budget Invest modifié : X € → Y € » quand le budget Invest
 * actuel diffère du budget figé à la transmission. null = rien à signaler.
 * Une valeur absente s'écrit « budget non renseigné », jamais 0 €.
 */
export function bandeauBudget({ budgetTransmis = null, budgetActuel = null } = {}) {
  const a = budgetTransmis == null || budgetTransmis === "" ? null : Number(budgetTransmis);
  const b = budgetActuel == null || budgetActuel === "" ? null : Number(budgetActuel);
  if (a === null && b === null) return null;
  if (a !== null && b !== null && Math.abs(a - b) < 0.5) return null;
  return { texte: `budget Invest modifié : ${libelleBudget(a)} → ${libelleBudget(b)}` };
}

// ─── 6. Bien abandonné après transmission (Q3) ──────────────────────────────
/** Bandeau sur l'opération (calculé à la lecture, rien n'est écrit). null = bien pas abandonné. */
export function bandeauAbandon(bien) {
  if (!bien) return null;
  const a = abandonBien(bien);
  if (!a.abandonne) return null;
  return { motif: a.motif, libelle: a.libelle, texte: `Le bien a été abandonné côté Invest (${a.libelle}). Rien n'a été modifié côté Rénovation : « Marquer perdu » reste à votre décision.` };
}

/**
 * Plan de la tâche planifiée « abandons » : opérations transmises dont le
 * bien est abandonné et pas encore notifié ; états à oublier (bien de nouveau
 * actif : un nouvel abandon sera renotifié).
 * @param {{ operations: Array<{ id, nom, invest_bien_id, archive_le }>, biens: Array, etats: Array<{ cle_objet }>, cle: (opId, bienId) => string }} p
 * → { aNotifier: [{ operation, bien, abandon, cleEtat }], aOublier: [cle], biensIllisibles: [opId] }
 */
export function planAbandons({ operations = [], biens = [], etats = [], cle }) {
  const parBien = new Map((Array.isArray(biens) ? biens : []).map((b) => [txt(b?.id), b]));
  const deja = new Set((Array.isArray(etats) ? etats : []).map((e) => txt(e?.cle_objet)));
  const vues = new Set();
  const aNotifier = [];
  const biensIllisibles = [];
  for (const op of Array.isArray(operations) ? operations : []) {
    if (!op?.id || !op.invest_bien_id || op.archive_le) continue;
    const bien = parBien.get(txt(op.invest_bien_id));
    if (!bien) { biensIllisibles.push(txt(op.id)); continue; }
    const k = cle(op.id, op.invest_bien_id);
    const abandon = abandonBien(bien);
    if (!abandon.abandonne) continue;
    vues.add(k);
    if (!deja.has(k)) aNotifier.push({ operation: op, bien, abandon, cleEtat: k });
  }
  const opsSuivies = new Set((Array.isArray(operations) ? operations : []).filter((o) => o?.invest_bien_id).map((o) => cle(o.id, o.invest_bien_id)));
  const aOublier = [...deja].filter((k) => opsSuivies.has(k) && !vues.has(k));
  return { aNotifier, aOublier, biensIllisibles };
}

// ─── 7. Bloc « Provenance Invest » ───────────────────────────────────────────
export const DATES_ACQUISITION = Object.freeze([
  Object.freeze({ cle: "offre_acceptee_le", label: "Offre acceptée" }),
  Object.freeze({ cle: "compromis_signe_le", label: "Compromis" }),
  Object.freeze({ cle: "signature_prevue_le", label: "Acte prévu" }),
  Object.freeze({ cle: "cles_remises_le", label: "Remise des clés" }),
  Object.freeze({ cle: "mise_location_le", label: "Mise en location visée" }),
]);

/** « Transmis à la Rénovation le 09/12/2026 par … ». */
export function texteTransmis(lien) {
  const le = jourFr(lien?.invest_transmis_le);
  const par = txt(lien?.invest_transmis_par);
  return `Transmis à la Rénovation${le ? ` le ${le}` : " (date inconnue)"}${par ? ` par ${par}` : ""}`;
}

/** Badge « Transmis par Invest » : opération transmise ET aucun chargé d'affaires désigné. */
export function afficherBadgeTransmis(operation, lien) {
  if (!lien?.invest_bien_id) return false;
  return !chargeAffairesEffectif(null, operation).id;
}

/**
 * Contenu du bloc « Provenance Invest » de la fiche Opération (lecture seule).
 * `bien` null = illisible pour cet utilisateur (pas de page Invest) : bloc
 * dégradé, sans erreur. Une date inconnue s'écrit « non renseignée ».
 * @param {{ lien, bien, acquisition, acquereur, acquisitionLisible }} p
 */
export function blocProvenance({ lien, bien = null, acquisition = null, acquereur = null, acquisitionLisible = true } = {}) {
  const transmis = texteTransmis(lien);
  if (!bien) {
    return { lisible: false, transmis, texteDegrade: `Provenance Invest : ${transmis.replace(/^Transmis à la Rénovation/, "transmis")} ; détails réservés à l'équipe Invest.` };
  }
  const v = bien.visite_data || {};
  const g = v.general || {};
  const visite = [
    ["Surface", g.surface_totale ?? bien.surface, (x) => `${x} m²`],
    ["Type de bien", g.type_bien, (x) => x],
    ["Nombre de lots", g.nombre_lots ?? v.configuration?.nombre_lots, (x) => x],
    ["DPE", v.dpe?.classe ?? g.dpe, (x) => x],
  ].filter(([, x]) => x != null && txt(x) !== "").map(([l, x, f]) => [l, String(f(x))]);
  const dates = DATES_ACQUISITION.map((d) => ({
    label: d.label,
    valeur: !acquisitionLisible ? "non lisible" : (jourFr(acquisition?.[d.cle]) || "non renseignée"),
  }));
  const budgetActuel = budgetInvest(bien);
  return {
    lisible: true,
    transmis,
    bien: {
      libelle: [txt(bien.adresse), txt(bien.code_postal), txt(bien.ville)].filter(Boolean).join(" ") || "adresse non renseignée",
      statut: avisDuBien(bien.statut),
      photo: txt(v.photo_principale_url) || txt(bien.photo_url) || null,
      lienAnnonce: txt(bien.lien_annonce) || null,
      lienDrive: txt(bien.lien_drive) || null,
      visite,
    },
    budget: {
      transmis: libelleBudget(lien?.invest_budget_transmis == null ? null : Number(lien.invest_budget_transmis)),
      actuel: libelleBudget(budgetActuel),
      bandeau: bandeauBudget({ budgetTransmis: lien?.invest_budget_transmis, budgetActuel }),
    },
    abandon: bandeauAbandon(bien),
    dates,
    interlocuteurs: [
      ["Conseiller Invest", txt(bien.conseiller_profero) || txt(v.identification?.conseiller_profero) || "non renseigné"],
      ["Acquéreur", acquereur ? nomClientInvest(acquereur) : (lien?.invest_client_id ? "non lisible" : "non renseigné")],
    ],
  };
}

// ─── 8. Messages d'erreur lisibles ───────────────────────────────────────────
/** Le refus vient-il de l'index unique (bien déjà transmis) ? */
export function estRefusDeuxiemeTransmission(erreur) {
  const m = `${txt(erreur?.code)} ${txt(erreur?.message ?? erreur)}`;
  return /23505|operations_invest_bien_id_uniq|duplicate key/i.test(m);
}
/** Les colonnes invest_* sont-elles absentes (migration pas encore appliquée) ? */
export function estMigrationAbsente(erreur) {
  const m = `${txt(erreur?.code)} ${txt(erreur?.message ?? erreur)}`;
  return /42703|PGRST204|invest_(bien_id|client_id|transmis_le|transmis_par|budget_transmis)/i.test(m) && /column|colonne|schema cache|42703|PGRST204/i.test(m);
}
export const MESSAGE_MIGRATION_ABSENTE = "Transmission Invest indisponible : la mise à jour de la base (lot 2) n'est pas encore appliquée. Rien n'a été modifié.";
export const MESSAGE_DEUXIEME_TRANSMISSION = "Ce bien a déjà été transmis à la Rénovation (une seule opération par bien) : la deuxième transmission a été refusée.";
