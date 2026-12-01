// src/Invest/opportunites/compatibilite.mjs — « Investisseurs compatibles » d'une
// opportunité (tâche 16). Module pur : aucune base, aucune horloge, aucun effet
// de bord. Les données (prospects, clients, intérêts existants, bien, version
// courante) arrivent en paramètre.
//
// Règle d'or : JAMAIS de score sur une donnée absente. Un critère dont la donnée
// manque côté personne est « non renseigné », un critère dont la donnée manque
// côté opportunité (investissement « à confirmer », bien sans ville) est « non
// évaluable » : ni l'un ni l'autre ne compte dans le score, ni en bien ni en mal.
// Le score ne porte que sur les critères réellement comparés, et dit combien.
//
// Rien de l'adresse du bien n'entre ici : seulement la ville, le code postal et
// le type de bien.
import { chiffresOpportunite } from "./listeOpportunites.mjs";
import { normaliserEmail } from "../crm/rapprochement.mjs";

/** Statuts de l'opportunité à partir desquels on peut la proposer à un investisseur. */
export const STATUTS_PROPOSABLES = Object.freeze(["validee", "en_commercialisation"]);
export const peutProposer = (opportunite) => STATUTS_PROPOSABLES.includes(opportunite?.statut);

/** Fourchette « fort » du budget autour de l'investissement global : ±15 %. */
export const FOURCHETTE_BUDGET = 0.15;

/** Poids de chaque critère dans le score (somme des seuls critères comparés). */
export const POIDS = Object.freeze({ budget: 40, zone: 25, strategie: 15, type_bien: 10, financement: 10 });
export const LIBELLES_CRITERES = Object.freeze({ budget: "Budget", zone: "Zone de recherche", strategie: "Stratégie", type_bien: "Type de bien", financement: "Apport et capacité d'emprunt" });
export const ETATS = Object.freeze(["fort", "moyen", "faible", "non_renseigne", "non_evaluable"]);
const FACTEUR = Object.freeze({ fort: 1, moyen: 0.5, faible: 0 });

const nf0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const eur = (v) => `${nf0.format(v).replace(/[  ]/g, " ")} €`;
const plein = (s) => typeof s === "string" && s.trim() !== "";

/** Nombre strictement positif, ou null (absent, vide, 0, négatif, illisible). */
function montant(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Texte comparable : minuscules, sans accents, ponctuation en espaces, « st » → « saint ». */
export function normaliserTexte(v) {
  if (v === null || v === undefined) return "";
  return String(v).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim()
    .replace(/\bst\b/g, "saint").replace(/\bste\b/g, "sainte");
}

// ─── Adaptateurs : une personne = la même forme, prospect ou client ──────────
/** Statuts d'un prospect qui sortent de la recherche (comme l'écran Prospection). */
export const STATUTS_PROSPECT_EXCLUS = Object.freeze(["perdu", "converti", "signe"]);
/** Statuts d'un client qui sortent de la recherche. */
export const STATUTS_CLIENT_EXCLUS = Object.freeze(["inactif", "termine"]);

/** Prospect → personne ; null si exclu (supprimé, perdu, converti, signé, déjà client). */
export function personneDepuisProspect(p) {
  if (!p?.id || p.is_deleted === true) return null;
  if (STATUTS_PROSPECT_EXCLUS.includes(normaliserTexte(p.statut))) return null;
  if (p.converted_client_id) return null;
  return {
    type: "prospect", id: p.id, nom: p.nom || "", prenom: p.prenom || "", email: p.email || "", telephone: p.telephone || "",
    budget: montant(p.budget_global), apport: montant(p.apport), capacite: montant(p.capacite_emprunt),
    zone: p.zone_recherche || "", strategie: p.strategie || "", type_bien: p.type_bien || "",
  };
}

/**
 * Client → personne ; null si inactif ou terminé. Budget : le budget maximum de
 * la stratégie du client, sinon son budget (0 = non renseigné). La capacité
 * d'emprunt et le type de bien n'existent pas sur la fiche client : non renseignés.
 */
export function personneDepuisClient(c) {
  if (!c?.id) return null;
  if (STATUTS_CLIENT_EXCLUS.includes(normaliserTexte(c.statut))) return null;
  const s = c.strategie_data && typeof c.strategie_data === "object" ? c.strategie_data : {};
  return {
    type: "client", id: c.id, nom: c.nom || "", prenom: c.prenom || "", email: c.email || "", telephone: c.telephone || "",
    budget: montant(s.budget_max) ?? montant(c.budget), apport: montant(s.apport), capacite: null,
    zone: typeof s.zones === "string" ? s.zones : "", strategie: typeof s.strategie === "string" ? s.strategie : "", type_bien: "",
  };
}

// ─── Critères ───────────────────────────────────────────────────────────────
const manque = (cle, texte) => ({ cle, etat: "non_renseigne", texte });
const inevaluable = (cle, texte) => ({ cle, etat: "non_evaluable", texte });
const note = (cle, etat, texte) => ({ cle, etat, texte });

/**
 * Budget de la personne contre l'investissement global de la version courante.
 *  - dans la fourchette ±15 % : fort ;
 *  - au-dessus (de plus de 15 %) : moyen (elle peut financer, le bien reste
 *    plausible) ;
 *  - entre 15 % et 30 % en dessous : moyen ; plus bas : faible.
 */
export function critereBudget(personne, investissement) {
  const budget = montant(personne.budget);
  investissement = montant(investissement);
  if (!budget) return manque("budget", "Budget non renseigné.");
  if (!investissement) return inevaluable("budget", "Investissement global à confirmer sur l'opportunité : budget non comparé.");
  const ecart = budget / investissement - 1;
  const pct = Math.round(Math.abs(ecart) * 100);
  const compare = `budget ${eur(budget)} pour un investissement de ${eur(investissement)}`;
  if (Math.abs(ecart) <= FOURCHETTE_BUDGET + 1e-9) return note("budget", "fort", `Budget dans la fourchette ±15 % (${compare}).`);
  if (ecart > 0) return note("budget", "moyen", `Budget supérieur de ${pct} % (${compare}).`);
  if (ecart >= -(FOURCHETTE_BUDGET + 0.15) - 1e-9) return note("budget", "moyen", `Budget inférieur de ${pct} % (${compare}).`);
  return note("budget", "faible", `Budget inférieur de ${pct} % (${compare}).`);
}

/**
 * Apport + capacité d'emprunt contre l'investissement global. Comparé
 * seulement si LES DEUX sont renseignés : l'un sans l'autre ne dit rien du
 * financement possible.
 */
export function critereFinancement(personne, investissement) {
  personne = { ...personne, apport: montant(personne.apport), capacite: montant(personne.capacite) };
  investissement = montant(investissement);
  if (!personne.apport && !personne.capacite) return manque("financement", "Apport et capacité d'emprunt non renseignés.");
  if (!personne.apport || !personne.capacite) {
    const dit = personne.apport ? `apport ${eur(personne.apport)}` : `capacité d'emprunt ${eur(personne.capacite)}`;
    return manque("financement", `Seul ${dit} est renseigné (${personne.apport ? "capacité d'emprunt" : "apport"} non renseigné) : financement non comparé.`);
  }
  if (!investissement) return inevaluable("financement", "Investissement global à confirmer sur l'opportunité : financement non comparé.");
  const total = personne.apport + personne.capacite;
  const compare = `apport ${eur(personne.apport)} + capacité d'emprunt ${eur(personne.capacite)} = ${eur(total)} pour ${eur(investissement)}`;
  if (total >= investissement) return note("financement", "fort", `Financement couvert (${compare}).`);
  if (total >= investissement * (1 - FOURCHETTE_BUDGET)) return note("financement", "moyen", `Financement presque couvert (${compare}).`);
  return note("financement", "faible", `Financement insuffisant (${compare}).`);
}

/** Département d'un code postal français (« 69003 » → « 69 », « 97400 » → « 974 », Corse → 2a / 2b). */
export function departementDeCodePostal(cp) {
  const c = String(cp ?? "").replace(/\s/g, "");
  if (!/^\d{5}$/.test(c)) return null;
  if (c.startsWith("97") || c.startsWith("98")) return c.slice(0, 3);
  if (c.startsWith("20")) return Number(c) < 20200 ? "2a" : "2b";
  return c.slice(0, 2);
}

const ZONES_LARGES = ["france", "toute la france", "france entiere", "partout", "national", "toute la france metropolitaine"];
const decoupe = (texte) => String(texte || "").split(/[,;/\n|]+|\s+et\s+/i).map((x) => x.trim()).filter(Boolean);
const contientMots = (grand, petit) => ` ${grand} `.includes(` ${petit} `);

/**
 * Zone de recherche (texte libre : villes, codes postaux, départements en
 * numéro) contre la ville et le code postal du bien. Niveaux : ville ou code
 * postal identique = fort ; même département = moyen ; zone « France entière » =
 * moyen ; rien en commun = faible. Les noms de département et de région ne sont
 * pas reconnus : une zone qui n'en cite pas d'autre est dite sans correspondance.
 */
export function critereZone(personne, bien) {
  if (!plein(personne.zone)) return manque("zone", "Zone de recherche non renseignée.");
  const ville = normaliserTexte(bien?.ville);
  const cp = String(bien?.code_postal ?? "").replace(/\s/g, "");
  const cpValide = /^\d{5}$/.test(cp) ? cp : "";
  if (!ville && !cpValide) return inevaluable("zone", "Ville et code postal du bien non renseignés : zone non comparée.");
  const dept = departementDeCodePostal(cpValide);
  let meilleur = null; // { rang: 3 ville/cp, 2 département, 1 zone large }
  for (const item of decoupe(personne.zone)) {
    const n = normaliserTexte(item);
    if (!n) continue;
    const mots = n.split(" ");
    if (ZONES_LARGES.includes(n)) { meilleur = meilleur || { rang: 1, item }; continue; }
    const cps = mots.filter((m) => /^\d{5}$/.test(m));
    if (cpValide && cps.includes(cpValide)) { meilleur = { rang: 3, item, par: "code postal" }; break; }
    if (ville && n.length >= 3 && (contientMots(n, ville) || contientMots(ville, n))) { meilleur = { rang: 3, item, par: "ville" }; break; }
    const depts = [...mots.filter((m) => /^(\d{2,3}|2a|2b)$/.test(m)), ...cps.map(departementDeCodePostal)].filter(Boolean);
    if (dept && depts.includes(dept) && (!meilleur || meilleur.rang < 2)) meilleur = { rang: 2, item, par: "département" };
  }
  const cible = [bien?.ville, cpValide].filter(Boolean).join(" ");
  if (!meilleur) return note("zone", "faible", `Zone recherchée « ${personne.zone.trim()} » : aucune correspondance avec ${cible} (les noms de département ou de région ne sont pas reconnus).`);
  if (meilleur.rang === 3) return note("zone", "fort", `Zone recherchée « ${meilleur.item} » : même ${meilleur.par} que le bien (${cible}).`);
  if (meilleur.rang === 2) return note("zone", "moyen", `Zone recherchée « ${meilleur.item} » : même département que le bien (${cible}).`);
  return note("zone", "moyen", `Zone recherchée « ${meilleur.item} » : pas de limite géographique précise.`);
}

const MOTS_STRATEGIE = [
  ["achat_revente", /revente|marchand|plus value/],
  ["division", /division|diviser|decoupe/],
  ["locatif", /locati|location|louer|loyer|lmnp|rendement/],
  ["patrimonial", /patrimon/],
];
const LIBELLES_STRATEGIES = Object.freeze({ locatif: "locatif", achat_revente: "achat-revente", division: "division", patrimonial: "patrimonial" });

/** Stratégies reconnues dans un texte libre (« locatif et achat-revente » → deux). */
export function strategiesReconnues(texte) {
  const n = normaliserTexte(texte);
  return MOTS_STRATEGIE.filter(([, re]) => re.test(n)).map(([cle]) => cle);
}

/** Stratégie de la personne contre celle de l'opportunité. Texte non reconnu : non comparé. */
export function critereStrategie(personne, strategieOpp) {
  if (!plein(personne.strategie)) return manque("strategie", "Stratégie non renseignée.");
  if (!LIBELLES_STRATEGIES[strategieOpp]) return inevaluable("strategie", "Stratégie de l'opportunité non renseignée : stratégie non comparée.");
  const reconnues = strategiesReconnues(personne.strategie);
  if (!reconnues.length) return manque("strategie", `Stratégie « ${personne.strategie.trim()} » non reconnue : non comparée.`);
  return reconnues.includes(strategieOpp)
    ? note("strategie", "fort", `Stratégie « ${personne.strategie.trim()} » : correspond (${LIBELLES_STRATEGIES[strategieOpp]}).`)
    : note("strategie", "faible", `Stratégie « ${personne.strategie.trim()} » : ne correspond pas (${LIBELLES_STRATEGIES[strategieOpp]}).`);
}

/** Type de bien de la personne contre celui du bien (« Appartement », « Immeuble de rapport »…). */
export function critereTypeBien(personne, typeBien) {
  if (!plein(personne.type_bien)) return manque("type_bien", "Type de bien non renseigné.");
  const bien = normaliserTexte(typeBien);
  if (!bien) return inevaluable("type_bien", "Type du bien non renseigné : type non comparé.");
  const ok = decoupe(personne.type_bien).map(normaliserTexte).filter((x) => x.length >= 3).some((x) => contientMots(bien, x) || contientMots(x, bien));
  return ok
    ? note("type_bien", "fort", `Type recherché « ${personne.type_bien.trim()} » : correspond (${typeBien.trim()}).`)
    : note("type_bien", "faible", `Type recherché « ${personne.type_bien.trim()} » : ne correspond pas (${typeBien.trim()}).`);
}

// ─── Score ──────────────────────────────────────────────────────────────────
/**
 * Score 0-100 sur les SEULS critères comparés (poids de POIDS). Aucun critère
 * comparé : score null (jamais 0). `niveau` : fort ≥ 75, moyen ≥ 50, faible
 * sinon ; « indicatif » quand un seul critère a pu être comparé.
 */
export function calculerScore(criteres) {
  const compares = criteres.filter((c) => FACTEUR[c.etat] !== undefined);
  if (!compares.length) return { score: null, niveau: null, compares: 0, total: criteres.length };
  const poids = compares.reduce((s, c) => s + POIDS[c.cle], 0);
  const points = compares.reduce((s, c) => s + POIDS[c.cle] * FACTEUR[c.etat], 0);
  const score = Math.round((100 * points) / poids);
  const niveau = compares.length < 2 ? "indicatif" : score >= 75 ? "fort" : score >= 50 ? "moyen" : "faible";
  return { score, niveau, compares: compares.length, total: criteres.length };
}

/**
 * Cible de la recherche, à partir de l'opportunité, de sa version courante et du
 * bien. L'investissement vient de `chiffresOpportunite` (même chiffre que la
 * liste et le détail) : null tant que la version n'est pas validée.
 */
export function cibleOpportunite({ opportunite, version, bien }) {
  const t = bien?.visite_data?.general?.type_bien;
  return {
    strategie: opportunite?.strategie || null,
    investissement: montant(chiffresOpportunite(opportunite, version).investissement),
    ville: bien?.ville || null,
    code_postal: bien?.code_postal || null,
    type_bien: typeof t === "string" ? t : null,
  };
}

/** Évalue une personne contre la cible : critères, score, niveau. */
export function evaluerPersonne(personne, cible) {
  const criteres = [
    critereBudget(personne, cible.investissement),
    critereFinancement(personne, cible.investissement),
    critereZone(personne, { ville: cible.ville, code_postal: cible.code_postal }),
    critereStrategie(personne, cible.strategie),
    critereTypeBien(personne, cible.type_bien),
  ];
  return { personne, criteres, ...calculerScore(criteres) };
}

/**
 * Investisseurs compatibles : prospects (non supprimés, ni perdus, ni
 * convertis) et clients actifs, hors personnes déjà intéressées par cette
 * opportunité. `interets` = lignes d'intérêts de l'opportunité. Tri : score
 * décroissant, puis nombre de critères comparés, puis nom ; sans score en fin
 * de liste. Renvoie aussi les effectifs, pour que l'écran dise ce qui a été
 * écarté.
 */
export function investisseursCompatibles({ cible, prospects = [], clients = [], interets = [] }) {
  const deja = { prospect: new Set(), client: new Set() };
  for (const i of interets || []) { if (i.prospect_id) deja.prospect.add(i.prospect_id); if (i.client_id) deja.client.add(i.client_id); }
  const lus = { prospects: (prospects || []).length, clients: (clients || []).length };
  const candidats = [
    ...(prospects || []).map(personneDepuisProspect),
    ...(clients || []).map(personneDepuisClient),
  ].filter(Boolean);
  const dejaInteresses = candidats.filter((p) => deja[p.type].has(p.id)).length;
  const resultats = candidats.filter((p) => !deja[p.type].has(p.id)).map((p) => evaluerPersonne(p, cible));
  resultats.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.compares - a.compares
    || `${a.personne.nom} ${a.personne.prenom}`.localeCompare(`${b.personne.nom} ${b.personne.prenom}`, "fr"));
  return { resultats, lus, ecartes: lus.prospects + lus.clients - candidats.length, dejaInteresses };
}

export const nomAffiche = (p) => [p.prenom, p.nom].filter(plein).join(" ") || "Sans nom";
export { normaliserEmail };
