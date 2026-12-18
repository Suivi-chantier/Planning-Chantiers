// ─────────────────────────────────────────────────────────────────────────────
// src/Energie/coffreEntreprise.mjs — règles du coffre administratif du pôle
// Énergie (projet Pôle Énergie, tâche 3.3 ; docs/projets/pole-energie.md,
// étape 3 ; plan de lancement de François, étape 1 « Coffre administratif du
// pôle » et étape 4 « Échéancier de l'attestation »).
//
// Module pur : aucun import, aucun accès Supabase, aucune horloge, aucun effet
// de bord. Les dates arrivent en paramètre (« AAAA-MM-JJ ») ; la date du jour
// est fournie par l'appelant. Façade front : coffreEntreprise.js.
//
// Règles du plan :
//   - alerte 60 jours avant l'échéance (assurances, Kbis, qualifications…) ;
//   - attestation de capacité : fin de validité au plus tard le 12 mars 2029,
//     alerte 6 mois avant, mise en service bloquée si elle est expirée.
//
// Invariant « une impossibilité doit rester visible » : une date de fin de
// validité absente donne « date d'échéance non renseignée », JAMAIS « valide » ;
// une date du jour absente donne « état non calculable ».
// ─────────────────────────────────────────────────────────────────────────────

/** Fin de validité maximale des attestations de capacité (plan, « Dates réglementaires »). */
export const DATE_LIMITE_ATTESTATION_CAPACITE = "2029-03-12";

export const TYPE_ATTESTATION_CAPACITE = "attestation_capacite";

export const TYPES_DOCUMENT = Object.freeze([
  Object.freeze({ id: "attestation_capacite", label: "Attestation de capacité (fluides frigorigènes)", alerte: Object.freeze({ mois: 6 }) }),
  Object.freeze({ id: "assurance_decennale", label: "Attestation d'assurance décennale", alerte: Object.freeze({ jours: 60 }) }),
  Object.freeze({ id: "rc_pro", label: "Attestation d'assurance RC pro", alerte: Object.freeze({ jours: 60 }) }),
  Object.freeze({ id: "kbis", label: "Kbis", alerte: Object.freeze({ jours: 60 }) }),
  Object.freeze({ id: "qualification", label: "Qualification (RGE…)", alerte: Object.freeze({ jours: 60 }) }),
  Object.freeze({ id: "certificat_etalonnage", label: "Certificat d'étalonnage", alerte: Object.freeze({ jours: 60 }) }),
  Object.freeze({ id: "autre", label: "Autre document", alerte: Object.freeze({ jours: 60 }) }),
]);

/** Catégories proposées pour l'attestation de capacité (nouvelles catégories au 1er janvier 2027, puis anciennes). */
export const CATEGORIES_CAPACITE = Object.freeze(["A1 (FF + HC)", "A2", "B", "C", "D", "E", "V", "I", "II", "III", "IV"]);

export const ETATS = Object.freeze({
  valide: "valide",
  echeance_proche: "echeance_proche",
  expire: "expire",
  date_inconnue: "date_inconnue",
  pas_encore: "pas_encore",
  remplace: "remplace",
  non_calculable: "non_calculable",
});

export const DATE_NON_RENSEIGNEE = "date d'échéance non renseignée";
export const AUCUNE_ATTESTATION = "aucune attestation de capacité valide";
export const NON_RENSEIGNE = "non renseigné";

const texte = (v) => (v === null || v === undefined ? "" : String(v).trim());

// ─── Dates (calendrier grégorien, sans horloge) ─────────────────────────────
/** Vrai si « AAAA-MM-JJ » désigne un jour existant. */
export function estDateIso(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texte(v));
  if (!m) return false;
  const [a, mo, j] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return mo >= 1 && mo <= 12 && j >= 1 && j <= joursDansMois(a, mo);
}
function bissextile(a) { return (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0; }
function joursDansMois(a, m) { return [31, bissextile(a) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]; }
const deux = (n) => String(n).padStart(2, "0");

/** Numéro du jour (jours depuis le 1970-01-01), ou null. */
export function numeroJour(iso) {
  if (!estDateIso(iso)) return null;
  let [a, m, j] = texte(iso).split("-").map(Number);
  a -= m <= 2 ? 1 : 0;
  const ere = Math.floor(a / 400);
  const ae = a - ere * 400;
  const jda = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + j - 1;
  const jde = ae * 365 + Math.floor(ae / 4) - Math.floor(ae / 100) + jda;
  return ere * 146097 + jde - 719468;
}

/** Écart en jours (b − a), ou null si une date est illisible. */
export function ecartJours(a, b) {
  const x = numeroJour(a); const y = numeroJour(b);
  return x === null || y === null ? null : y - x;
}

/** Date + n mois (n peut être négatif), jour ramené au dernier jour du mois si besoin. */
export function ajouterMois(iso, n) {
  if (!estDateIso(iso)) return null;
  const [a, m, j] = texte(iso).split("-").map(Number);
  const total = a * 12 + (m - 1) + n;
  const na = Math.floor(total / 12); const nm = total - na * 12 + 1;
  return `${na}-${deux(nm)}-${deux(Math.min(j, joursDansMois(na, nm)))}`;
}

/** « AAAA-MM-JJ » → « JJ/MM/AAAA » (ou "" si illisible). */
export function dateFr(iso) {
  if (!estDateIso(iso)) return "";
  const [a, m, j] = texte(iso).split("-");
  return `${j}/${m}/${a}`;
}

const pluriel = (n, mot) => `${n} ${mot}${Math.abs(n) > 1 ? "s" : ""}`;

// ─── Types ──────────────────────────────────────────────────────────────────
export function typeDocument(id) {
  return TYPES_DOCUMENT.find((t) => t.id === id) || null;
}
export function libelleType(id) {
  return typeDocument(id)?.label || "Type inconnu";
}
/** Libellé affiché d'un document : type, puis précision éventuelle. */
export function libelleDocument(doc) {
  const t = libelleType(doc?.type_document);
  const l = texte(doc?.libelle);
  return l ? `${t} — ${l}` : t;
}
export function libelleAlerte(id) {
  const a = typeDocument(id)?.alerte;
  if (!a) return "";
  return a.mois ? `alerte ${a.mois} mois avant l'échéance` : `alerte ${a.jours} jours avant l'échéance`;
}

/**
 * Fin de validité retenue : la date saisie ; pour une attestation de capacité,
 * plafonnée au 12/03/2029. → { date, plafonnee } (date null si non renseignée).
 */
export function finValiditeEffective(doc) {
  const saisie = texte(doc?.date_fin_validite);
  if (!estDateIso(saisie)) return { date: null, plafonnee: false };
  if (doc?.type_document === TYPE_ATTESTATION_CAPACITE && saisie > DATE_LIMITE_ATTESTATION_CAPACITE) {
    return { date: DATE_LIMITE_ATTESTATION_CAPACITE, plafonnee: true };
  }
  return { date: saisie, plafonnee: false };
}

/** Date à partir de laquelle l'échéance est « proche » (début de la fenêtre d'alerte). */
export function debutAlerte(doc, fin) {
  const a = typeDocument(doc?.type_document)?.alerte || { jours: 60 };
  if (!estDateIso(fin)) return null;
  if (a.mois) return ajouterMois(fin, -a.mois);
  const n = numeroJour(fin) - a.jours;
  // retour en date ISO depuis un numéro de jour
  return dateDepuisNumero(n);
}

function dateDepuisNumero(n) {
  const z = n + 719468;
  const ere = Math.floor(z / 146097);
  const jde = z - ere * 146097;
  const ae = Math.floor((jde - Math.floor(jde / 1460) + Math.floor(jde / 36524) - Math.floor(jde / 146096)) / 365);
  const jda = jde - (365 * ae + Math.floor(ae / 4) - Math.floor(ae / 100));
  const mp = Math.floor((5 * jda + 2) / 153);
  const j = jda - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  const a = ae + ere * 400 + (m <= 2 ? 1 : 0);
  return `${a}-${deux(m)}-${deux(j)}`;
}

/**
 * État d'un document à la date donnée.
 * → { etat, fin, plafonnee, debutAlerte, joursRestants, texte, enVigueur }
 *   - remplace       : remplacé par un document plus récent (historique) ;
 *   - non_calculable : date du jour absente ou illisible ;
 *   - date_inconnue  : fin de validité non renseignée → jamais « valide » ;
 *   - pas_encore     : délivré après la date donnée ;
 *   - expire         : date donnée postérieure à la fin de validité ;
 *   - echeance_proche: dans la fenêtre d'alerte (60 jours, 6 mois pour l'attestation de capacité) ;
 *   - valide.
 * La fin de validité est le dernier jour valable (inclus).
 */
export function etatDocument(doc, aujourdhui) {
  const { date: fin, plafonnee } = finValiditeEffective(doc);
  const base = { fin, plafonnee, debutAlerte: fin ? debutAlerte(doc, fin) : null, joursRestants: null, enVigueur: false };
  const suffixe = plafonnee ? ` (plafonnée au ${dateFr(DATE_LIMITE_ATTESTATION_CAPACITE)})` : "";
  if (texte(doc?.remplace_par)) {
    return { ...base, etat: ETATS.remplace, texte: `Remplacé${estDateIso(doc?.remplace_le) ? ` le ${dateFr(doc.remplace_le)}` : ""} (historique)` };
  }
  if (!estDateIso(aujourdhui)) return { ...base, etat: ETATS.non_calculable, texte: "état non calculable (date du jour inconnue)" };
  if (!fin) return { ...base, etat: ETATS.date_inconnue, texte: DATE_NON_RENSEIGNEE };
  const restants = ecartJours(aujourdhui, fin);
  const delivrance = texte(doc?.date_delivrance);
  if (estDateIso(delivrance) && delivrance > aujourdhui) {
    return { ...base, joursRestants: restants, etat: ETATS.pas_encore, texte: `Pas encore en vigueur (délivré le ${dateFr(delivrance)})` };
  }
  if (restants < 0) return { ...base, joursRestants: restants, etat: ETATS.expire, texte: `Expiré depuis le ${dateFr(fin)}${suffixe}` };
  if (aujourdhui >= base.debutAlerte) {
    const quand = restants === 0 ? "aujourd'hui (dernier jour)" : `dans ${pluriel(restants, "jour")}`;
    return { ...base, joursRestants: restants, enVigueur: true, etat: ETATS.echeance_proche, texte: `Échéance proche : expire le ${dateFr(fin)}, ${quand}${suffixe}` };
  }
  return { ...base, joursRestants: restants, enVigueur: true, etat: ETATS.valide, texte: `Valide jusqu'au ${dateFr(fin)}${suffixe}` };
}

/** Documents en cours (non remplacés). */
export function documentsCourants(documents) {
  return (Array.isArray(documents) ? documents : []).filter((d) => d && !texte(d.remplace_par));
}

// ─── Attestation de capacité ────────────────────────────────────────────────
/**
 * Attestation de capacité en vigueur à la date donnée.
 * → { valide: true, numero, categorie, organisme, fin, etat, document, texte }
 *   ou { valide: false, numero: "", categorie: "", raison, texte: AUCUNE_ATTESTATION + raison, aucuneDansLeCoffre }
 * Parmi les attestations non remplacées, en vigueur (valides ou à échéance
 * proche) et numérotées, celle dont la fin de validité est la plus lointaine.
 */
export function attestationCapaciteEnVigueur(documents, aujourdhui) {
  const toutes = (Array.isArray(documents) ? documents : []).filter((d) => d?.type_document === TYPE_ATTESTATION_CAPACITE);
  const courantes = documentsCourants(toutes);
  const refus = (raison) => ({
    valide: false, numero: "", categorie: "", organisme: "", fin: null, etat: null, document: null,
    raison, texte: `${AUCUNE_ATTESTATION} : ${raison}`, aucuneDansLeCoffre: toutes.length === 0,
  });
  if (!estDateIso(aujourdhui)) return refus("date du jour inconnue, validité non vérifiable");
  if (toutes.length === 0) return refus("aucune attestation de capacité enregistrée dans le coffre");
  if (courantes.length === 0) return refus("toutes les attestations enregistrées sont marquées remplacées");
  const evaluees = courantes.map((d) => ({ d, e: etatDocument(d, aujourdhui) }));
  const candidates = evaluees.filter(({ d, e }) => e.enVigueur && texte(d.numero))
    .sort((x, y) => (x.e.fin < y.e.fin ? 1 : x.e.fin > y.e.fin ? -1 : 0));
  if (candidates.length) {
    const { d, e } = candidates[0];
    return {
      valide: true, numero: texte(d.numero), categorie: texte(d.categorie), organisme: texte(d.organisme),
      fin: e.fin, etat: e.etat, document: d, raison: "",
      texte: `Attestation de capacité n° ${texte(d.numero)}${texte(d.categorie) ? `, catégorie ${texte(d.categorie)}` : ""} — ${e.texte}`,
      aucuneDansLeCoffre: false,
    };
  }
  // Raison la plus parlante, dans l'ordre : sans numéro, date non renseignée, pas encore en vigueur, expirée.
  const sansNumero = evaluees.find(({ d, e }) => e.enVigueur && !texte(d.numero));
  if (sansNumero) return refus(`l'attestation en vigueur n'a pas de numéro renseigné`);
  const sansDate = evaluees.find(({ e }) => e.etat === ETATS.date_inconnue);
  if (sansDate) return refus(`${DATE_NON_RENSEIGNEE}${texte(sansDate.d.numero) ? ` (attestation n° ${texte(sansDate.d.numero)})` : ""}`);
  const future = evaluees.find(({ e }) => e.etat === ETATS.pas_encore);
  if (future) return refus(`l'attestation n° ${texte(future.d.numero) || NON_RENSEIGNE} n'est pas encore en vigueur (délivrée le ${dateFr(future.d.date_delivrance)})`);
  const expiree = evaluees.filter(({ e }) => e.etat === ETATS.expire).sort((x, y) => (x.e.fin < y.e.fin ? 1 : -1))[0];
  if (expiree) return refus(`l'attestation n° ${texte(expiree.d.numero) || NON_RENSEIGNE} a expiré le ${dateFr(expiree.e.fin)}`);
  return refus("état non calculable");
}

/**
 * La mise en service est-elle permise, sur le SEUL critère de l'attestation de
 * capacité de l'entreprise ? → { autorise, raison, attestation }
 */
export function peutMettreEnService(documents, aujourdhui) {
  const a = attestationCapaciteEnVigueur(documents, aujourdhui);
  return a.valide
    ? { autorise: true, raison: "", attestation: a }
    : { autorise: false, raison: `Mise en service bloquée : ${a.texte}`, attestation: a };
}

/**
 * Numéro d'attestation de capacité à reporter sur une fiche de mise en
 * service : celui du coffre (attestation en vigueur) ; repli sur la
 * configuration (planning_config.societe.attestation_capacite_fluides)
 * SEULEMENT si le coffre ne contient aucune attestation de capacité. Si le
 * coffre en contient mais qu'aucune n'est valide (expirée, date non
 * renseignée…), pas de repli : numéro vide et raison, pour que le blocage
 * reste visible.
 * → { numero, categorie, source: "coffre" | "configuration" | null, raison }
 */
export function numeroAttestationPourFiche(documents, aujourdhui, valeurConfiguration = "") {
  const a = attestationCapaciteEnVigueur(documents, aujourdhui);
  if (a.valide) return { numero: a.numero, categorie: a.categorie, source: "coffre", raison: "" };
  const conf = texte(valeurConfiguration);
  if (a.aucuneDansLeCoffre && conf) return { numero: conf, categorie: "", source: "configuration", raison: "aucune attestation dans le coffre : numéro repris de la configuration" };
  return { numero: "", categorie: "", source: null, raison: a.texte };
}

// ─── Synthèse et alertes ────────────────────────────────────────────────────
/**
 * Synthèse du coffre à une date : nombre de documents courants par état et
 * liste des alertes (expirés, échéances proches, dates non renseignées),
 * les plus urgentes d'abord. Les documents remplacés ne comptent pas.
 */
export function syntheseCoffre(documents, aujourdhui) {
  const compte = { valide: 0, echeance_proche: 0, expire: 0, date_inconnue: 0, pas_encore: 0, non_calculable: 0 };
  const alertes = [];
  const rang = { expire: 0, echeance_proche: 1, date_inconnue: 2 };
  for (const d of documentsCourants(documents)) {
    const e = etatDocument(d, aujourdhui);
    compte[e.etat] = (compte[e.etat] || 0) + 1;
    if (e.etat in rang) alertes.push({ document: d, etat: e.etat, fin: e.fin, texte: `${libelleDocument(d)} : ${e.texte}` });
  }
  alertes.sort((x, y) => rang[x.etat] - rang[y.etat] || String(x.fin || "").localeCompare(String(y.fin || "")));
  return { compte, alertes, attestation: attestationCapaciteEnVigueur(documents, aujourdhui) };
}

/** Liste triée : type (ordre de TYPES_DOCUMENT), puis fin de validité ; remplacés masqués sauf demande. */
export function filtrerDocuments(documents, { inclureRemplaces = false, type = "" } = {}) {
  const ordre = (id) => { const i = TYPES_DOCUMENT.findIndex((t) => t.id === id); return i < 0 ? 99 : i; };
  return (Array.isArray(documents) ? documents : [])
    .filter((d) => d && (inclureRemplaces || !texte(d.remplace_par)) && (!type || d.type_document === type))
    .slice()
    .sort((a, b) => ordre(a.type_document) - ordre(b.type_document)
      || (texte(a.remplace_par) ? 1 : 0) - (texte(b.remplace_par) ? 1 : 0)
      || String(b.date_fin_validite || "").localeCompare(String(a.date_fin_validite || "")));
}

// ─── Saisie ↔ ligne ─────────────────────────────────────────────────────────
const CHAMPS_TEXTE = ["libelle", "numero", "categorie", "organisme", "notes"];
const CHAMPS_DATE = ["date_delivrance", "date_fin_validite"];

export function documentVide(type = TYPE_ATTESTATION_CAPACITE) {
  return { type_document: typeDocument(type) ? type : TYPE_ATTESTATION_CAPACITE, libelle: "", numero: "", categorie: "", organisme: "", date_delivrance: "", date_fin_validite: "", notes: "" };
}

/** Ligne de la base → saisie du formulaire (chaînes). */
export function depuisLigne(l) {
  const s = documentVide(l?.type_document);
  for (const k of [...CHAMPS_TEXTE, ...CHAMPS_DATE]) s[k] = texte(l?.[k]);
  return s;
}

/** Saisie → colonnes écrites (vide = null, jamais une date inventée). Le fichier et le remplacement ne passent pas par là. */
export function versLigne(s) {
  const out = { type_document: typeDocument(s?.type_document) ? s.type_document : TYPE_ATTESTATION_CAPACITE };
  for (const k of CHAMPS_TEXTE) out[k] = texte(s?.[k]) || null;
  for (const k of CHAMPS_DATE) out[k] = estDateIso(s?.[k]) ? texte(s[k]) : null;
  return out;
}

/** Saisie préparée pour le renouvellement d'un document (même type, organisme, catégorie). */
export function saisieRenouvellement(ligne) {
  const s = depuisLigne(ligne);
  return { ...s, numero: "", date_delivrance: "", date_fin_validite: "", notes: "" };
}

/** Erreurs bloquantes de saisie (libellés lisibles). La date de fin vide n'est PAS une erreur : elle s'affiche « non renseignée ». */
export function erreursSaisie(s) {
  const e = [];
  if (!typeDocument(s?.type_document)) e.push("type de document");
  if (s?.type_document === "autre" && !texte(s?.libelle)) e.push("précision du document (type « Autre »)");
  for (const k of CHAMPS_DATE) if (texte(s?.[k]) && !estDateIso(s[k])) e.push(k === "date_delivrance" ? "date de délivrance illisible" : "date de fin de validité illisible");
  if (estDateIso(s?.date_delivrance) && estDateIso(s?.date_fin_validite) && s.date_fin_validite < s.date_delivrance) e.push("fin de validité antérieure à la délivrance");
  return e;
}

/** Avertissements non bloquants (affichés sous le formulaire). */
export function avertissementsSaisie(s) {
  const a = [];
  if (!estDateIso(s?.date_fin_validite)) a.push(`${DATE_NON_RENSEIGNEE} : le document ne sera jamais affiché « valide »`);
  if (s?.type_document === TYPE_ATTESTATION_CAPACITE) {
    if (!texte(s?.numero)) a.push("numéro non renseigné : l'attestation ne pourra pas être reportée sur les fiches de mise en service");
    if (estDateIso(s?.date_fin_validite) && s.date_fin_validite > DATE_LIMITE_ATTESTATION_CAPACITE) {
      a.push(`fin de validité au-delà du ${dateFr(DATE_LIMITE_ATTESTATION_CAPACITE)} : le coffre retient le ${dateFr(DATE_LIMITE_ATTESTATION_CAPACITE)}`);
    }
  }
  return a;
}

// ─── Fichier ────────────────────────────────────────────────────────────────
/** Nom de fichier sûr (sans accents, espaces ni caractères spéciaux). */
export function nomFichierSur(nom) {
  const s = texte(nom).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^[-.]+|[-.]+$/g, "");
  return s.slice(-100) || "document";
}

/** Chemin dans le bucket : « {document_id}/{identifiant}-{nom} » (identifiant fourni par l'appelant). */
export function cheminFichier(documentId, identifiant, nom) {
  const id = texte(documentId); const u = texte(identifiant);
  if (!id || !u) return null;
  return `${id}/${u}-${nomFichierSur(nom)}`;
}
