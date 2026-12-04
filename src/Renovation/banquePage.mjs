// src/Renovation/banquePage.mjs — règles PURES de la page « Banque »
// (projet « Banque connectée et toutes les factures », tâche 4).
//
// Aucun accès Supabase, aucune horloge, aucun effet de bord : la page fournit
// les comptes, les mouvements et l'heure ; ce module tranche (état de synchro
// d'un compte, filtres, totaux, état du justificatif) et met en forme.
// Façade navigateur : banquePage.js. Vérifié par scripts/verif-banque-page.mjs.
//
// Invariant « une impossibilité doit rester visible » :
//   - un compte en erreur, jamais synchronisé, ou dont la dernière
//     synchronisation réussie a plus d'une heure s'affiche « synchronisation
//     interrompue depuis le … » (ou « jamais synchronisé ») avec la raison,
//     jamais comme « à jour » ni comme « aucun mouvement » ;
//   - une sélection vide sur une période que la synchro n'a pas couverte
//     porte un avertissement (mouvements pas encore importés).

import { masquerIban } from "../../supabase/functions/qonto-connexion/qontoConnexion.mjs";

export { masquerIban };

/** Au-delà, une synchronisation réussie n'est plus « à jour » (passage toutes les 15 min). */
export const SEUIL_SYNCHRO_MINUTES = 60;
/** Nombre de mouvements affichés d'un coup (bouton « Afficher les suivants »). */
export const TAILLE_PAGE = 100;

export const ETATS_SYNCHRO = Object.freeze({
  A_JOUR: "a_jour",
  INTERROMPUE: "interrompue",
  JAMAIS: "jamais",
});

export const ETATS_JUSTIFICATIF = Object.freeze({
  A_JUSTIFIER: "a_justifier",
  DANS_QONTO: "dans_qonto",
  SANS_OBJET: "sans_objet",
});

export const MENTION_LIAISON = "« Lier » sur un débit : choisir la ou les factures et tickets payés. Les propositions automatiques ne lient rien sans votre clic.";

const MINUTE_MS = 60_000;
const FORMAT_DATE_HEURE = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
});
const FORMAT_JOUR_ISO = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });

const temps = (v) => {
  if (v == null || v === "") return NaN;
  return Date.parse(String(v));
};

/** « 02/12/2026 11:45 » (heure de Paris), ou « date inconnue ». */
export function dateHeureLisible(iso) {
  const t = temps(iso);
  return Number.isFinite(t) ? FORMAT_DATE_HEURE.format(new Date(t)).replace(" ", " à ") : "date inconnue";
}

/** Jour (AAAA-MM-JJ, heure de Paris) d'un instant ISO, ou null. */
export function jourParis(iso) {
  const t = temps(iso);
  return Number.isFinite(t) ? FORMAT_JOUR_ISO.format(new Date(t)) : null;
}

/** Libellé de la banque d'un compte. Le seul compte externe relié à Qonto est celui du Crédit Agricole. */
export function libelleBanque(banque) {
  if (banque === "qonto") return "Qonto";
  if (banque === "externe") return "Crédit Agricole (via Qonto)";
  return "Banque non identifiée";
}

/** « il y a 5 min », « il y a 2 h 10 », « il y a 3 j ». */
export function texteDepuis(minutes) {
  const m = Math.max(0, Math.floor(Number(minutes) || 0));
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  if (m < 24 * 60) {
    const h = Math.floor(m / 60), r = m % 60;
    return `il y a ${h} h${r ? ` ${String(r).padStart(2, "0")}` : ""}`;
  }
  return `il y a ${Math.floor(m / (24 * 60))} j`;
}

/**
 * État de synchronisation d'un compte à l'instant `maintenantIso`.
 * @returns {{ etat, texte, raison, depuis }}
 *   etat   : a_jour | interrompue | jamais
 *   texte  : phrase affichée
 *   raison : explication (null si à jour)
 *   depuis : date ISO de la dernière synchro réussie (ou null)
 */
export function etatSynchroCompte(compte, maintenantIso, seuilMinutes = SEUIL_SYNCHRO_MINUTES) {
  const derniere = compte?.derniere_synchro_le || null;
  const tDerniere = temps(derniere);
  const tMaintenant = temps(maintenantIso);
  const erreur = String(compte?.derniere_synchro_erreur || "").trim() || null;

  if (!Number.isFinite(tDerniere)) {
    return {
      etat: ETATS_SYNCHRO.JAMAIS,
      texte: "Jamais synchronisé",
      raison: erreur || "Aucune synchronisation complète de ce compte n'a encore réussi.",
      depuis: null,
    };
  }
  const minutes = Number.isFinite(tMaintenant) ? (tMaintenant - tDerniere) / MINUTE_MS : Infinity;
  if (erreur || minutes > seuilMinutes) {
    return {
      etat: ETATS_SYNCHRO.INTERROMPUE,
      texte: `Synchronisation interrompue depuis le ${dateHeureLisible(derniere)}`,
      raison: erreur || (Number.isFinite(minutes)
        ? `Aucune synchronisation réussie depuis plus d'${seuilMinutes === 60 ? "une heure" : `${seuilMinutes} minutes`} (dernière ${texteDepuis(minutes)}).`
        : "Heure actuelle inconnue : fraîcheur impossible à vérifier."),
      depuis: derniere,
    };
  }
  return { etat: ETATS_SYNCHRO.A_JOUR, texte: `À jour (${texteDepuis(minutes)})`, raison: null, depuis: derniere };
}

/** En-tête d'un compte prêt à afficher. */
export function enteteCompte(compte, maintenantIso) {
  return {
    id: compte.id,
    nom: compte.nom || "Compte sans nom",
    banque: libelleBanque(compte.banque),
    iban: masquerIban(compte.iban) || "IBAN non fourni",
    solde: typeof compte.solde === "number" ? compte.solde : (compte.solde != null && Number.isFinite(Number(compte.solde)) ? Number(compte.solde) : null),
    soldeLe: compte.solde_le || null,
    cloture: estCompteCloture(compte),
    synchro: etatSynchroCompte(compte, maintenantIso),
  };
}

/**
 * Trésorerie totale des comptes AFFICHÉS (en-têtes d'enteteCompte, comptes
 * clôturés déjà retirés) — hero de la page Banque (refonte du 04/12/2026).
 * Somme des soldes connus, en centimes, et date du solde le plus ancien.
 * Invariant « une impossibilité doit rester visible » : le total n'est
 * « complet » que si chaque compte a un solde, une date de solde et une
 * synchronisation à jour ; sinon `alertes` dit pourquoi. Aucun solde connu →
 * totalCts null (jamais 0 €).
 * @returns {{ totalCts: number|null, nbComptes, nbSoldesConnus, soldeLe: string|null,
 *   soldesInconnus: string[], synchroInterrompue: string[], datesInconnues: string[],
 *   complet: boolean, alertes: string[] }}
 */
export function tresorerieTotale(entetes) {
  const liste = Array.isArray(entetes) ? entetes : [];
  let totalCts = 0, nbSoldesConnus = 0, soldeLe = null, tPlusAncien = Infinity;
  const soldesInconnus = [], synchroInterrompue = [], datesInconnues = [];
  for (const c of liste) {
    const nom = c?.nom || "Compte sans nom";
    if (c?.synchro?.etat !== ETATS_SYNCHRO.A_JOUR) synchroInterrompue.push(nom);
    const solde = typeof c?.solde === "number" && Number.isFinite(c.solde) ? c.solde : null;
    if (solde == null) { soldesInconnus.push(nom); continue; }
    totalCts += Math.round(solde * 100);
    nbSoldesConnus++;
    const t = temps(c.soldeLe);
    if (!Number.isFinite(t)) datesInconnues.push(nom);
    else if (t < tPlusAncien) { tPlusAncien = t; soldeLe = c.soldeLe; }
  }
  const alertes = [];
  if (liste.length === 0) alertes.push("Aucun compte lisible : trésorerie inconnue.");
  else if (nbSoldesConnus === 0) alertes.push("Aucun solde fourni par la banque : trésorerie inconnue.");
  else if (soldesInconnus.length) alertes.push(`Total incomplet : solde inconnu pour ${soldesInconnus.join(", ")}.`);
  if (synchroInterrompue.length) {
    alertes.push(`Synchronisation interrompue pour ${synchroInterrompue.join(", ")} : solde peut-être dépassé.`);
  }
  if (datesInconnues.length) alertes.push(`Date du solde inconnue pour ${datesInconnues.join(", ")}.`);
  return {
    totalCts: nbSoldesConnus ? totalCts : null,
    nbComptes: liste.length,
    nbSoldesConnus,
    soldeLe,
    soldesInconnus, synchroInterrompue, datesInconnues,
    complet: alertes.length === 0,
    alertes,
  };
}

/**
 * État de synchronisation de l'ensemble des comptes affichés (hero).
 * Un seul compte non à jour suffit pour « interrompue » ; à jour = depuis la
 * plus ancienne des dernières synchronisations.
 * @returns {{ etat, texte }}
 */
export function synchroGlobale(entetes, maintenantIso) {
  const liste = Array.isArray(entetes) ? entetes : [];
  if (!liste.length) return { etat: ETATS_SYNCHRO.JAMAIS, texte: "Aucun compte lisible" };
  const enRetard = liste.filter((c) => c?.synchro?.etat !== ETATS_SYNCHRO.A_JOUR);
  if (enRetard.length) {
    return {
      etat: ETATS_SYNCHRO.INTERROMPUE,
      texte: enRetard.length === liste.length
        ? "Synchronisation interrompue"
        : `Synchronisation interrompue (${enRetard.length} compte${enRetard.length > 1 ? "s" : ""} sur ${liste.length})`,
    };
  }
  const tMaintenant = temps(maintenantIso);
  const tPlusAncienne = Math.min(...liste.map((c) => temps(c.synchro.depuis)));
  if (!Number.isFinite(tMaintenant) || !Number.isFinite(tPlusAncienne)) {
    return { etat: ETATS_SYNCHRO.INTERROMPUE, texte: "Fraîcheur impossible à vérifier" };
  }
  return { etat: ETATS_SYNCHRO.A_JOUR, texte: `À jour ${texteDepuis((tMaintenant - tPlusAncienne) / MINUTE_MS)}` };
}

/** Montant signé lisible : « − 1 234,56 € » / « 1 234,56 € ». */
export function eurosSigne(cts) {
  const n = Number(cts) || 0;
  return `${n < 0 ? "− " : ""}${euros(Math.abs(n))}`;
}

/** Compte clôturé : statut Qonto « closed » ou compte marqué inactif. */
export const estCompteCloture = (compte) => compte?.actif === false || compte?.statut_qonto === "closed";

/**
 * Comptes clôturés masqués de la page Banque (demande de François du
 * 02/12/2026) : ni carte, ni choix dans le filtre « compte », ni mouvements
 * dans la liste, les indicateurs et les totaux. AFFICHAGE SEULEMENT : rien
 * n'est supprimé, et le classement des mouvements (virements internes vers
 * ces comptes reconnus par leur IBAN) doit continuer de recevoir TOUS les
 * comptes et TOUS les mouvements. `masques` sert à la ligne « n comptes
 * clôturés masqués » (jamais une disparition silencieuse).
 * @returns {{ comptes: object[], mouvements: object[], masques: Array<{ id, nom, nbMouvements }> }}
 */
export function comptesEtMouvementsAffiches(comptes, mouvements) {
  const liste = Array.isArray(comptes) ? comptes : [];
  const clotures = new Set(liste.filter(estCompteCloture).map((c) => c.id));
  const mvts = Array.isArray(mouvements) ? mouvements : [];
  const nbParCompte = new Map();
  for (const m of mvts) if (clotures.has(m.compte_id)) nbParCompte.set(m.compte_id, (nbParCompte.get(m.compte_id) || 0) + 1);
  return {
    comptes: liste.filter((c) => !clotures.has(c.id)),
    mouvements: mvts.filter((m) => !clotures.has(m.compte_id)),
    masques: liste.filter((c) => clotures.has(c.id)).map((c) => ({ id: c.id, nom: c.nom || "Compte sans nom", nbMouvements: nbParCompte.get(c.id) || 0 })),
  };
}

// ── Mouvements ──────────────────────────────────────────────────────────────

/** Date retenue pour un mouvement : passage en banque, sinon émission. */
export function dateMouvement(m) {
  return m?.settled_at || m?.emitted_at || null;
}

/** Montant en centimes (entier signé : débit négatif). */
export function montantCts(m) {
  const n = Number(m?.montant);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

const CATEGORIES = {
  other_expense: "Autre dépense",
  other_income: "Autre recette",
  other_service: "Autre service",
  hardware_and_equipment: "Matériel et équipement",
  fees: "Frais bancaires",
  transport: "Transport",
  treasury_and_interco: "Trésorerie et virements internes",
  marketing: "Marketing",
  food_and_grocery: "Alimentation",
  subscription: "Abonnement",
  gas_station: "Carburant",
  salary: "Salaires",
  online_service: "Service en ligne",
  voucher: "Bon d'achat",
  it_and_electronics: "Informatique et électronique",
  legal_and_accounting: "Juridique et comptabilité",
  tax: "Impôts et taxes",
  insurance: "Assurance",
  utility: "Énergie et services",
  restaurant_and_bar: "Restaurant",
  hotel_and_lodging: "Hôtel",
  manufacturing: "Fabrication",
  office_rental: "Loyer des bureaux",
  refund: "Remboursement",
  sales: "Ventes",
  logistics: "Logistique",
};

/** Catégorie Qonto en français ; inconnue → code tel quel ; absente → « non classé ». */
export function libelleCategorie(code) {
  const c = String(code || "").trim();
  if (!c) return "non classé";
  return CATEGORIES[c] || c.replace(/_/g, " ");
}

/**
 * État du justificatif pour la tâche 4 (les états « justifié » et « pas de
 * justificatif attendu » arriveront aux tâches 5 et 8).
 */
export function etatJustificatif(m) {
  if (Array.isArray(m?.attachment_ids) && m.attachment_ids.length > 0) {
    return { etat: ETATS_JUSTIFICATIF.DANS_QONTO, texte: "justificatif dans Qonto" };
  }
  if (m?.sens === "debit") return { etat: ETATS_JUSTIFICATIF.A_JUSTIFIER, texte: "à justifier" };
  return { etat: ETATS_JUSTIFICATIF.SANS_OBJET, texte: "—" };
}

/** Période par défaut : du 1er du mois en cours à aujourd'hui (AAAA-MM-JJ). */
export function periodeParDefaut(aujourdhui) {
  const j = String(aujourdhui || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(j)) return { du: "", au: "" };
  return { du: `${j.slice(0, 8)}01`, au: j };
}

const jourFR = (j) => `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}`;

/**
 * Libellé de la période filtrée (titre des chiffres clés du hero) :
 * « Mois en cours », « Toute la période », « Du … au … », « Depuis le … »,
 * « Jusqu'au … ». Les chiffres affichés suivent toujours les filtres.
 */
export function libellePeriode(du, au, aujourdhui) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(String(du || "")) ? du : "";
  const a = /^\d{4}-\d{2}-\d{2}$/.test(String(au || "")) ? au : "";
  const defaut = periodeParDefaut(aujourdhui);
  if (d && a && d === defaut.du && a === defaut.au) return "Mois en cours";
  if (!d && !a) return "Toute la période";
  if (d && a) return d === a ? `Le ${jourFR(d)}` : `Du ${jourFR(d)} au ${jourFR(a)}`;
  return d ? `Depuis le ${jourFR(d)}` : `Jusqu'au ${jourFR(a)}`;
}

const normaliser = (s) => String(s ?? "")
  .normalize("NFD").replace(/[̀-ͯ]/g, "")
  .toLowerCase().replace(/\s+/g, " ").trim();

/** Montant saisi (« 1 234,50 ») → nombre, ou null. */
export function lireMontantSaisi(v) {
  const s = String(v ?? "").replace(/\s| |€/g, "").replace(",", ".");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.abs(n) : null;
}

/**
 * Filtre les mouvements.
 * filtres : { du, au (AAAA-MM-JJ, inclus, heure de Paris), compteId ("all" ou id),
 *             etat ("all" ou état de classementMouvements.mjs — exige `classements`),
 *             sens ("all" | "debit" | "credit"), texte, montantMin, montantMax
 *             (valeur absolue en euros, saisie libre) }
 * Résultat trié du plus récent au plus ancien.
 */
export function filtrerMouvements(mouvements, filtres = {}, classements = null) {
  const etat = filtres.etat && filtres.etat !== "all" ? filtres.etat : null;
  const du = filtres.du || null, au = filtres.au || null;
  const compteId = filtres.compteId && filtres.compteId !== "all" ? filtres.compteId : null;
  const sens = filtres.sens === "debit" || filtres.sens === "credit" ? filtres.sens : null;
  const mots = normaliser(filtres.texte).split(" ").filter(Boolean);
  const min = lireMontantSaisi(filtres.montantMin);
  const max = lireMontantSaisi(filtres.montantMax);
  const minCts = min == null ? null : Math.round(min * 100);
  const maxCts = max == null ? null : Math.round(max * 100);

  const garde = (Array.isArray(mouvements) ? mouvements : []).filter((m) => {
    if (compteId && m.compte_id !== compteId) return false;
    if (sens && m.sens !== sens) return false;
    if (etat && classements?.get?.(m.id)?.etat !== etat) return false;
    if (du || au) {
      const j = jourParis(dateMouvement(m));
      if (!j) return false;
      if (du && j < du) return false;
      if (au && j > au) return false;
    }
    const abs = Math.abs(montantCts(m));
    if (minCts != null && abs < minCts) return false;
    if (maxCts != null && abs > maxCts) return false;
    if (mots.length) {
      const botte = normaliser([m.contrepartie, m.libelle, m.reference, m.categorie_qonto, libelleCategorie(m.categorie_qonto)].join(" "));
      if (!mots.every((w) => botte.includes(w))) return false;
    }
    return true;
  });
  return garde.sort((a, b) => {
    const d = (temps(dateMouvement(b)) || 0) - (temps(dateMouvement(a)) || 0);
    return d !== 0 ? d : String(a.id).localeCompare(String(b.id));
  });
}

/**
 * Totaux d'une sélection, en centimes (débits en valeur absolue).
 * Avec `classements` (Map id → classement de classementMouvements.mjs), le
 * nombre « à justifier » suit le classement de la tâche 5 et les débits sont
 * aussi comptés par état (nombre et montant) ; sans, il suit etatJustificatif.
 */
export function totauxSelection(mouvements, classements = null) {
  let debitsCts = 0, creditsCts = 0, nbDebits = 0, nbCredits = 0, nbAJustifier = 0;
  const parEtat = classements ? {} : null;
  for (const m of Array.isArray(mouvements) ? mouvements : []) {
    const c = montantCts(m);
    if (m.sens === "debit") { debitsCts += Math.abs(c); nbDebits++; } else { creditsCts += Math.abs(c); nbCredits++; }
    if (classements) {
      const e = classements.get?.(m.id)?.etat;
      if (m.sens === "debit" && e) {
        parEtat[e] = parEtat[e] || { nb: 0, cts: 0 };
        parEtat[e].nb++; parEtat[e].cts += Math.abs(c);
        if (e === "a_justifier") nbAJustifier++;
      }
    } else if (etatJustificatif(m).etat === ETATS_JUSTIFICATIF.A_JUSTIFIER) nbAJustifier++;
  }
  const t = { nb: nbDebits + nbCredits, nbDebits, nbCredits, debitsCts, creditsCts, soldeCts: creditsCts - debitsCts, nbAJustifier };
  if (parEtat) t.parEtat = parEtat;
  return t;
}

/**
 * Comptes concernés par la sélection dont la synchro ne couvre pas la fin de
 * la période : leurs mouvements récents peuvent manquer. Sert à avertir au
 * lieu de laisser croire qu'il n'y a pas eu de mouvement.
 * @returns [{ id, nom, texte, raison }]
 */
export function comptesNonCouverts(comptes, filtres, maintenantIso) {
  const compteId = filtres?.compteId && filtres.compteId !== "all" ? filtres.compteId : null;
  return (Array.isArray(comptes) ? comptes : [])
    .filter((c) => !compteId || c.id === compteId)
    .map((c) => ({ c, s: etatSynchroCompte(c, maintenantIso) }))
    .filter(({ c, s }) => {
      if (s.etat === ETATS_SYNCHRO.A_JOUR) return false;
      if (s.etat === ETATS_SYNCHRO.JAMAIS) return true;
      // Interrompue : la période se termine-t-elle après la dernière synchro réussie ?
      const finPeriode = filtres?.au || null;
      const jourSynchro = jourParis(s.depuis);
      return !finPeriode || !jourSynchro || finPeriode >= jourSynchro;
    })
    .map(({ c, s }) => ({ id: c.id, nom: c.nom || "Compte sans nom", texte: s.texte, raison: s.raison }));
}

/** Message affiché après « Synchroniser maintenant », d'après la réponse de qonto-synchro. */
export function messageSynchro(rep) {
  if (!rep || typeof rep !== "object") return { ok: false, texte: "Réponse illisible du serveur : rien n'est confirmé." };
  if (rep.deja_en_cours) return { ok: true, texte: "Un passage est déjà en cours : les mouvements seront à jour dans quelques instants." };
  const r = rep.resume;
  if (rep.ok && r) {
    const n = Number(r.mouvements_ecrits) || 0;
    return { ok: true, texte: `Synchronisation terminée : ${r.complets} compte${r.complets > 1 ? "s" : ""} lu${r.complets > 1 ? "s" : ""}, ${n} mouvement${n > 1 ? "s" : ""} enregistré${n > 1 ? "s" : ""} ou mis à jour.` };
  }
  if (r) {
    return { ok: false, texte: `Synchronisation incomplète : ${r.en_erreur} compte${r.en_erreur > 1 ? "s" : ""} non lu${r.en_erreur > 1 ? "s" : ""} sur ${r.comptes}. La raison est affichée sur chaque compte.` };
  }
  return { ok: false, texte: `Synchronisation impossible : ${rep.error || "raison inconnue"}.` };
}

/** Formate des centimes en « 1 234,56 € ». */
export function euros(cts) {
  const n = (Number(cts) || 0) / 100;
  return `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}
