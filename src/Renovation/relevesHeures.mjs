// ─────────────────────────────────────────────────────────────────────────────
// Relevés individuels des heures de travail (contrôle de l'Inspection du
// travail) — tâche 1 du projet docs/projets/releves-heures.md.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : relevesHeures.js. Les données arrivent en paramètre.
//
// 1. Calendrier des horaires collectifs successifs de l'entreprise (réponse de
//    François du 09/12/2026), avec l'alternance semaine de 5 jours / semaine de
//    4 jours. L'alternance n'est JAMAIS inventée : elle vient de la
//    configuration `alternance` (semaines confirmées), sinon d'un vendredi
//    réellement pointé dans la semaine ; à défaut la semaine est « alternance
//    non déterminée » et la durée de référence reste inconnue (pas de zéro).
// 2. Heures réellement effectuées d'un jour = somme des pointages du registre
//    `pointages` de l'ouvrier ce jour-là (sumHeures de chantierFinance.mjs) :
//    même chiffre que la page « Heures des salariés » (HeuresSalaries.jsx),
//    donc uniquement les comptes rendus VALIDÉS, trajets et heures indirectes
//    compris. Aucun recalcul parallèle.
// 3. Relevé mensuel : une ligne par jour travaillé, totaux par semaine ISO
//    (semaine complète ET part du mois), total du mois, drapeaux et alertes
//    légales (10 h par jour, 48 h par semaine).
// 4. Mise en page HTML à la charte Profero (même technique que securitePdf.mjs
//    et bilanPdfV3.mjs : HTML rendu ensuite en PDF par html2pdf dans l'appli).
//
// L'horaire affiché est l'HORAIRE DE RÉFÉRENCE (horaire collectif) : il n'est
// jamais présenté comme un horaire pointé (MENTION_HORAIRE_REFERENCE). Pas de
// zone de signature (décision de François du 09/12/2026).
// ─────────────────────────────────────────────────────────────────────────────
import { sumHeures } from "../chantierFinance.mjs";
import { fmtHeures } from "../rythmeSemaine.mjs";
import {
  OR, ENCRE, TEXTE_SECONDAIRE, BORDURE, FOND_DOUX, JAUNE_PALE, FOND_HERO, HALO_OR, HALO_BLEU, FILET_TITRE,
  POLICE_TEXTE, POLICE_TITRE, PIED_GAUCHE,
} from "./charteDocProfero.mjs";

/** Mention obligatoire : l'horaire affiché n'a pas été pointé individuellement. */
// Formulation exacte et neutre (décision de François du 09/12/2026 : tous les
// salariés suivent l'horaire collectif ; aucun horaire n'est pointé
// individuellement et rien ne doit le laisser croire).
export const MENTION_HORAIRE_REFERENCE =
  "Horaires de début et de fin, et pauses : horaire collectif applicable à l'ensemble des salariés de l'entreprise sur la période. Heures effectuées : relevé quotidien des heures de travail (comptes rendus journaliers validés, temps de trajet compris).";

/** Seuils légaux contrôlés (durées maximales). */
export const MAX_HEURES_JOUR = 10;
export const MAX_HEURES_SEMAINE = 48;

export const REGIMES = Object.freeze({ FIXE: "fixe", CINQ_JOURS: "5j", QUATRE_JOURS: "4j", INDETERMINE: "indetermine" });

/** Libellés des drapeaux d'une journée. */
export const DRAPEAUX = Object.freeze({
  cr_en_attente: "Compte rendu en attente de validation (heures non comptées tant qu'il n'est pas validé)",
  cr_sans_heures: "Compte rendu sans heures",
  heures_sans_cr: "Heures sans compte rendu",
  hors_horaire: "Jour travaillé hors horaire collectif",
  alternance_indeterminee: "Alternance 4 jours / 5 jours non déterminée pour cette semaine",
  plus_de_10h: `Plus de ${MAX_HEURES_JOUR} h dans la journée`,
});

/**
 * Identité de l'employeur imprimée sur les relevés — UN SEUL endroit.
 * Confirmée par François le 09/12/2026 : siège à Avrillé, SIRET
 * 921 024 584 00028. Numéro de rue non confirmé : volontairement absent.
 */
export const ENTREPRISE_RELEVES = Object.freeze({
  denomination: "PROFERO RENOVATION REHABILITATION",
  forme: "SAS",
  siege: "Rue Paul Langevin, 49240 Avrillé",
  siret: "921 024 584 00028",
  rcs: "RCS Angers",
});
/** « PROFERO RENOVATION REHABILITATION — SAS — Siège : … — SIRET … — RCS Angers ». */
export const ligneEntreprise = (ent = ENTREPRISE_RELEVES) =>
  [ent.denomination, ent.forme, ent.siege ? `Siège : ${ent.siege}` : "", ent.siret ? `SIRET ${ent.siret}` : "", ent.rcs].filter(Boolean).join(" — ");

// ─── Calendrier des horaires collectifs ─────────────────────────────────────
// Jours : 1 = lundi … 5 = vendredi. Chaque jour : [matin, après-midi], la
// pause est l'intervalle entre les deux.
const j = (m1, m2, a1, a2) => [[m1, m2], [a1, a2]];
const LUN_JEU = (jour) => ({ 1: jour, 2: jour, 3: jour, 4: jour });

/**
 * Horaires collectifs successifs (docs/projets/releves-heures.md). Dates de
 * bascule corrigées par François le 09/12/2026 (journal du fichier projet) :
 * l'alternance 43 h / 35 h a commencé le 05/10, pas le 21/09 ; du 31/08 au
 * 04/10 s'applique la première alternance.
 */
export const CALENDRIER_HORAIRES = Object.freeze([
  {
    du: null, au: "2026-08-30", regime: REGIMES.FIXE, libelle: "Semaine de 4 jours (jusqu'au 30/08/2026)",
    jours: { 1: j("07:30", "12:00", "12:30", "18:00"), 2: j("07:30", "12:00", "12:30", "18:00"), 3: j("07:30", "12:00", "12:30", "18:00"), 4: j("07:30", "12:00", "12:30", "17:00") },
  },
  {
    du: "2026-08-31", au: "2026-10-04", regime: "alterne", libelle: "Alternance 5 jours / 4 jours (31/08 – 04/10/2026)",
    cinqJours: { ...LUN_JEU(j("07:30", "12:00", "13:00", "16:30")), 5: j("07:30", "12:00", "13:00", "15:30") },
    quatreJours: { 1: j("07:30", "12:00", "12:30", "18:00"), 2: j("07:30", "12:00", "12:30", "18:00"), 3: j("07:30", "12:00", "12:30", "18:00"), 4: j("07:30", "12:00", "12:30", "17:00") },
  },
  {
    du: "2026-10-05", au: "2026-10-18", regime: "alterne", libelle: "Alternance 5 jours (43 h) / 4 jours (35 h) (05/10 – 18/10/2026)",
    cinqJours: { ...LUN_JEU(j("07:30", "12:00", "12:45", "17:00")), 5: j("07:30", "12:00", "12:45", "16:15") },
    quatreJours: LUN_JEU(j("07:30", "12:00", "12:45", "17:00")),
  },
  {
    du: "2026-10-19", au: null, regime: REGIMES.FIXE, libelle: "Semaine de 4 jours (depuis le 19/10/2026)",
    jours: LUN_JEU(j("07:30", "12:00", "12:45", "18:00")),
  },
]);

/**
 * Alternance confirmée, par lundi de semaine (réponse de François du
 * 09/12/2026, déduite des vendredis pointés) : passée en PARAMÈTRE, jamais
 * codée dans la logique. Semaines du 31/08, du 07/09 et du 14/09 non
 * confirmées : parité inconnue (« alternance non déterminée »).
 */
export const ALTERNANCE_CONFIRMEE = Object.freeze({
  "2026-09-21": REGIMES.QUATRE_JOURS,
  "2026-09-28": REGIMES.CINQ_JOURS,
  "2026-10-05": REGIMES.QUATRE_JOURS,
  "2026-10-12": REGIMES.CINQ_JOURS,
});

// ─── Dates (chaînes « AAAA-MM-JJ », calcul en UTC : aucune horloge) ─────────
const enDate = (iso) => new Date(`${iso}T00:00:00Z`);
const versIso = (d) => d.toISOString().slice(0, 10);
export const ajouterJours = (iso, n) => { const d = enDate(iso); d.setUTCDate(d.getUTCDate() + n); return versIso(d); };
/** 1 = lundi … 7 = dimanche. */
export const jourSemaine = (iso) => ((enDate(iso).getUTCDay() + 6) % 7) + 1;
export const lundiDe = (iso) => ajouterJours(iso, 1 - jourSemaine(iso));
const NOMS_JOURS = ["", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const NOMS_MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const nomJour = (iso) => NOMS_JOURS[jourSemaine(iso)];
export const dateFr = (iso) => { const [a, m, d] = String(iso).split("-"); return `${d}/${m}/${a}`; };
export const libelleMois = (mois) => { const [a, m] = mois.split("-"); return `${NOMS_MOIS[Number(m) - 1]} ${a}`; };

/** Numéro de semaine ISO-8601 d'une date « AAAA-MM-JJ » : { annee, semaine }. */
export function semaineIso(iso) {
  const jeudi = enDate(ajouterJours(iso, 4 - jourSemaine(iso)));
  const annee = jeudi.getUTCFullYear();
  const debut = Date.UTC(annee, 0, 1);
  return { annee, semaine: 1 + Math.floor((jeudi.getTime() - debut) / 86400000 / 7) };
}

/** Jours du mois « AAAA-MM ». */
export function joursDuMois(mois) {
  const [a, m] = mois.split("-").map(Number);
  const n = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${mois}-${String(i + 1).padStart(2, "0")}`);
}

/** Jours fériés légaux en France métropolitaine pour une année (Pâques calculée). */
export function joursFeriesFrance(annee) {
  const a = annee % 19, b = Math.floor(annee / 100), c = annee % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31), jour = ((h + l - 7 * m + 114) % 31) + 1;
  const paques = `${annee}-${String(mois).padStart(2, "0")}-${String(jour).padStart(2, "0")}`;
  const fixe = (md, nom) => [`${annee}-${md}`, nom];
  return Object.fromEntries([
    fixe("01-01", "Jour de l'an"), [ajouterJours(paques, 1), "Lundi de Pâques"], fixe("05-01", "Fête du travail"),
    fixe("05-08", "Victoire 1945"), [ajouterJours(paques, 39), "Ascension"], [ajouterJours(paques, 50), "Lundi de Pentecôte"],
    fixe("07-14", "Fête nationale"), fixe("08-15", "Assomption"), fixe("11-01", "Toussaint"), fixe("11-11", "Armistice 1918"),
    fixe("12-25", "Noël"),
  ]);
}

// ─── Durées ─────────────────────────────────────────────────────────────────
const enMinutes = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
const arrondi = (x) => Math.round((Number(x) || 0) * 100) / 100;
/** « 07:30 » → « 7h30 ». */
export const hFr = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`; };
/** Heures décimales lisibles : 8,75 → « 8h45 (8,75) ». */
export const heuresFr = (h) => `${fmtHeures(h)} (${arrondi(h).toFixed(2).replace(".", ",")})`;

function horaireDuJour(plages) {
  if (!plages) return null;
  const [[d1, f1], [d2, f2]] = plages;
  const duree = (enMinutes(f1) - enMinutes(d1) + enMinutes(f2) - enMinutes(d2)) / 60;
  return { debut: d1, fin: f2, pause: { debut: f1, fin: d2 }, plages, duree };
}

/** Période du calendrier qui contient une date (null si aucune). */
export function periodeDe(iso, calendrier = CALENDRIER_HORAIRES) {
  return calendrier.find((p) => (!p.du || iso >= p.du) && (!p.au || iso <= p.au)) || null;
}

/**
 * Régime d'une semaine (lundi « AAAA-MM-JJ ») dans une période alternée.
 * Ordre : alternance configurée > vendredi pointé dans la semaine > non déterminée.
 * @returns {{ regime, source }}
 */
export function regimeSemaine(lundi, { calendrier = CALENDRIER_HORAIRES, alternance = ALTERNANCE_CONFIRMEE, vendrediTravaille = false } = {}) {
  const p = periodeDe(lundi, calendrier) || periodeDe(ajouterJours(lundi, 4), calendrier);
  if (!p) return { regime: REGIMES.INDETERMINE, source: "hors calendrier" };
  if (p.regime !== "alterne") return { regime: REGIMES.FIXE, source: "horaire collectif" };
  if (alternance && alternance[lundi]) return { regime: alternance[lundi], source: "alternance confirmée" };
  if (vendrediTravaille) return { regime: REGIMES.CINQ_JOURS, source: "déduite du vendredi pointé" };
  return { regime: REGIMES.INDETERMINE, source: "alternance non déterminée" };
}

/**
 * Horaire de référence d'un jour.
 * @returns {{ periode, regime, source, jourTravaille: boolean|null, horaire: object|null }}
 *   jourTravaille null = inconnu (alternance non déterminée) ; horaire null = pas d'horaire.
 */
export function horaireReference(iso, options = {}) {
  const calendrier = options.calendrier || CALENDRIER_HORAIRES;
  const periode = periodeDe(iso, calendrier);
  const js = jourSemaine(iso);
  const { regime, source } = regimeSemaine(lundiDe(iso), { ...options, calendrier });
  if (!periode) return { periode: null, regime, source, jourTravaille: null, horaire: null };
  let jours;
  if (periode.regime !== "alterne") jours = periode.jours;
  else if (regime === REGIMES.CINQ_JOURS) jours = periode.cinqJours;
  else if (regime === REGIMES.QUATRE_JOURS) jours = periode.quatreJours;
  else {
    // Alternance inconnue : le samedi et le dimanche restent non travaillés,
    // tout le reste est inconnu (les deux régimes diffèrent du lundi au vendredi).
    return { periode, regime, source, jourTravaille: js >= 6 ? false : null, horaire: null };
  }
  const horaire = horaireDuJour(jours[js]);
  return { periode, regime, source, jourTravaille: !!horaire, horaire };
}

// ─── Données d'entrée ───────────────────────────────────────────────────────
const normNom = (s) => (s || "").toString().trim().toLowerCase();
const estTrajet = (p) => p.type_pointage === "indirect" && /^trajet/i.test(String(p.motif_indirect || ""));

/** « 25/11/2026 » ou « 2026-11-25 » → « 2026-11-25 » ; sinon "". */
export function dateRapportIso(v) {
  const t = String(v || "").trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
}

const estValide = (r) => r.statut === "valide" || r.statut === "cloture";

/**
 * Données d'une journée pour un ouvrier.
 * @param {string} iso
 * @param {Array} pointagesJour pointages du registre de l'ouvrier ce jour-là
 * @param {Array} rapportsJour  comptes rendus de l'ouvrier ce jour-là
 */
function journee(iso, pointagesJour, rapportsJour, ref, feries) {
  const heures = arrondi(sumHeures(pointagesJour));
  const trajet = arrondi(sumHeures(pointagesJour.filter(estTrajet)));
  const nbCr = rapportsJour.length;
  const enAttente = rapportsJour.filter((r) => !estValide(r)).length;
  const drapeaux = [];
  if (enAttente > 0) drapeaux.push("cr_en_attente");
  if (nbCr > 0 && heures === 0) drapeaux.push("cr_sans_heures");
  if (heures > 0 && nbCr === 0) drapeaux.push("heures_sans_cr");
  if (heures > 0 && ref.jourTravaille === false) drapeaux.push("hors_horaire");
  if (ref.regime === REGIMES.INDETERMINE && jourSemaine(iso) < 6) drapeaux.push("alternance_indeterminee");
  if (heures > MAX_HEURES_JOUR) drapeaux.push("plus_de_10h");
  const dureeRef = ref.horaire ? ref.horaire.duree : (ref.jourTravaille === false ? 0 : null);
  return {
    date: iso, jour: nomJour(iso), semaine: semaineIso(iso), lundi: lundiDe(iso),
    reference: ref.horaire, regime: ref.regime, sourceRegime: ref.source, jourTravailleReference: ref.jourTravaille,
    dureeReference: dureeRef,
    heures, trajet, nbPointages: pointagesJour.length, nbComptesRendus: nbCr, nbComptesRendusEnAttente: enAttente,
    ecart: dureeRef === null ? null : arrondi(heures - dureeRef),
    ferie: feries[iso] || null,
    drapeaux,
  };
}

/**
 * Relevé mensuel d'un ouvrier.
 * @param {object} p
 * @param {string} p.ouvrier     nom tel qu'écrit dans pointages.ouvrier / rapports.ouvrier
 * @param {string} [p.nomComplet] nom affiché (prénom NOM)
 * @param {string} p.mois        « AAAA-MM »
 * @param {Array}  p.pointages   lignes du registre `pointages` couvrant AU MOINS les semaines ISO
 *                               qui touchent le mois (pour les totaux de semaine complète)
 * @param {Array}  p.rapports    comptes rendus { ouvrier, date_rapport, statut } de la même plage
 * @param {object} [p.entreprise] ENTREPRISE_RELEVES par défaut
 * @param {Array}  [p.calendrier] CALENDRIER_HORAIRES par défaut
 * @param {object} [p.alternance] ALTERNANCE_CONFIRMEE par défaut
 * @param {object} [p.feries]    { "AAAA-MM-JJ": nom } — par défaut fériés légaux des années concernées
 */
export function construireReleve({
  ouvrier, nomComplet = null, mois, pointages = [], rapports = [], entreprise = ENTREPRISE_RELEVES,
  calendrier = CALENDRIER_HORAIRES, alternance = ALTERNANCE_CONFIRMEE, feries = null,
}) {
  const cle = normNom(ouvrier);
  const pts = (pointages || []).filter((p) => normNom(p.ouvrier) === cle && p.date);
  const rps = (rapports || []).filter((r) => normNom(r.ouvrier) === cle).map((r) => ({ ...r, date: dateRapportIso(r.date_rapport ?? r.date) })).filter((r) => r.date);
  const jours = joursDuMois(mois);
  const premier = jours[0], dernier = jours[jours.length - 1];
  const lundis = [];
  for (let l = lundiDe(premier); l <= dernier; l = ajouterJours(l, 7)) lundis.push(l);
  const finPlage = ajouterJours(lundis[lundis.length - 1], 6);
  const lesFeries = feries || { ...joursFeriesFrance(Number(lundis[0].slice(0, 4))), ...joursFeriesFrance(Number(finPlage.slice(0, 4))) };

  const parDate = {}; pts.forEach((p) => { (parDate[p.date] ||= []).push(p); });
  const crParDate = {}; rps.forEach((r) => { (crParDate[r.date] ||= []).push(r); });
  const vendrediTravaille = (lundi) => sumHeures(parDate[ajouterJours(lundi, 4)] || []) > 0;
  const refDe = (iso) => horaireReference(iso, { calendrier, alternance, vendrediTravaille: vendrediTravaille(lundiDe(iso)) });

  // Toutes les journées des semaines touchées (pour les totaux de semaine complète).
  const toutes = [];
  for (const l of lundis) for (let k = 0; k < 7; k++) {
    const iso = ajouterJours(l, k);
    toutes.push(journee(iso, parDate[iso] || [], crParDate[iso] || [], refDe(iso), lesFeries));
  }
  const dansMois = (d) => d.date >= premier && d.date <= dernier;
  const active = (d) => d.heures > 0 || d.nbComptesRendus > 0;

  const lignes = toutes.filter((d) => dansMois(d) && active(d));
  const sansActivite = toutes.filter((d) => dansMois(d) && !active(d) && d.jourTravailleReference === true).map((d) => d.date);

  const semaines = lundis.map((l) => {
    const js = toutes.filter((d) => d.lundi === l);
    const duMois = js.filter(dansMois);
    const refs = js.map((d) => d.dureeReference);
    const referenceSemaine = refs.some((x) => x === null) ? null : arrondi(refs.reduce((s, x) => s + x, 0));
    const heures = arrondi(js.reduce((s, d) => s + d.heures, 0));
    const regime = js[0].regime;
    return {
      lundi: l, dimanche: ajouterJours(l, 6), semaine: semaineIso(l), regime, sourceRegime: js[0].sourceRegime,
      complete: duMois.length === 7,
      heuresSemaine: heures, heuresMois: arrondi(duMois.reduce((s, d) => s + d.heures, 0)),
      joursTravailles: js.filter((d) => d.heures > 0).length,
      joursTravaillesMois: duMois.filter((d) => d.heures > 0).length,
      referenceSemaine,
      alerte48h: heures > MAX_HEURES_SEMAINE,
    };
  });

  const total = arrondi(sumHeures(pts.filter((p) => p.date >= premier && p.date <= dernier)));
  const compte = (code) => lignes.filter((d) => d.drapeaux.includes(code)).map((d) => d.date);
  return {
    ouvrier, nomComplet: nomComplet || ouvrier, mois, libelleMois: libelleMois(mois), entreprise,
    du: premier, au: dernier,
    lignes, semaines,
    totalMois: total,
    totalTrajetMois: arrondi(lignes.reduce((s, d) => s + d.trajet, 0)),
    joursTravailles: lignes.filter((d) => d.heures > 0).length,
    joursReferenceSansHeures: sansActivite,
    drapeaux: Object.fromEntries(Object.keys(DRAPEAUX).map((k) => [k, compte(k)])),
    // Information (décision de François du 09/12/2026) : un jour férié
    // travaillé n'est PAS une anomalie, il est seulement mentionné.
    feriesTravailles: lignes.filter((d) => d.ferie && d.heures > 0).map((d) => d.date),
    alertes: {
      plusDe10h: lignes.filter((d) => d.heures > MAX_HEURES_JOUR).map((d) => d.date),
      plusDe48h: semaines.filter((s) => s.alerte48h).map((s) => s.lundi),
    },
    periodes: [...new Set(toutes.filter(dansMois).map((d) => periodeDe(d.date, calendrier)).filter(Boolean))].map((p) => p.libelle),
  };
}

// ─── Mise en page HTML (charte Profero) ─────────────────────────────────────
const ROUGE = "#b91c1c";
export const echapperHtml = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const e = echapperHtml;
const signe = (x) => (x > 0 ? "+" : x < 0 ? "−" : "");
const ecartFr = (x) => (x === null ? '<span class="nr">inconnu</span>' : x === 0 ? "0" : `${signe(x)}${fmtHeures(Math.abs(x))}`);
const LIBELLES_REGIME = { [REGIMES.FIXE]: "4 jours", [REGIMES.CINQ_JOURS]: "5 jours", [REGIMES.QUATRE_JOURS]: "4 jours", [REGIMES.INDETERMINE]: "non déterminée" };

/** Nom de fichier : releve-AAAA-MM-<ouvrier>.pdf (ouvrier sans accents ni espaces). */
export function nomFichierReleve(mois, ouvrier) {
  const n = String(ouvrier || "ouvrier").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
  return `releve-${mois}-${n}.pdf`;
}

const STYLE = `
  .releve { font-family: ${POLICE_TEXTE}; color: ${ENCRE}; font-size: 10px; line-height: 1.35; background: #fff; }
  .releve * { box-sizing: border-box; }
  .releve .hero { position: relative; overflow: hidden; border-radius: 16px; background: ${FOND_HERO}; padding: 16px 22px; color: #fff; margin-bottom: 10px; }
  .releve .hero .halo { position: absolute; border-radius: 50%; }
  .releve .hero .halo-or { right: -60px; top: -75px; width: 235px; height: 235px; background: ${HALO_OR}; }
  .releve .hero .halo-bleu { left: -45px; bottom: -100px; width: 215px; height: 215px; background: ${HALO_BLEU}; }
  .releve .hero .logo { position: relative; display: block; height: 28px; margin-bottom: 12px; }
  .releve .hero .corps { position: relative; display: flex; align-items: flex-end; gap: 18px; }
  .releve .hero .txt { flex: 1; min-width: 0; }
  .releve .hero .eb { font-size: 9.5px; letter-spacing: .24em; font-weight: 700; color: ${OR}; text-transform: uppercase; }
  .releve .hero h1 { font-family: ${POLICE_TITRE}; font-weight: 800; font-size: 27px; line-height: 1.05; margin: 5px 0 4px; text-transform: uppercase; color: #fff; }
  .releve .hero .sous-titre { color: #aeb6c8; font-size: 11px; }
  .releve .hero .employeur { color: #e8ebf2; font-size: 10px; font-weight: 600; margin-top: 3px; letter-spacing: .02em; }
  .releve .hero .pills { margin-top: 10px; display: flex; flex-wrap: wrap; gap: 7px; }
  .releve .hero .pill { border: 1px solid #5a6278; background: #2a3147; border-radius: 999px; padding: 4px 11px; font-size: 9.5px; font-weight: 600; color: #e8ebf2; white-space: nowrap; }
  .releve .hero-kpi { flex: none; min-width: 130px; background: ${OR}; color: ${ENCRE}; border-radius: 12px; padding: 10px 16px 11px; text-align: center; }
  .releve .hero-kpi .l { font-size: 8px; letter-spacing: .2em; font-weight: 700; color: #6b5200; text-transform: uppercase; }
  .releve .hero-kpi .v { font-family: ${POLICE_TITRE}; font-weight: 800; font-size: 26px; line-height: 1.05; margin-top: 2px; white-space: nowrap; }
  .releve .hero-kpi .s { font-size: 9px; font-weight: 600; color: #6b5200; }
  .releve .mention { border: 1px solid ${OR}; border-left: 4px solid ${OR}; background: ${JAUNE_PALE}; border-radius: 8px; padding: 6px 10px; margin: 6px 0 8px; font-size: 9.5px; font-weight: 600; }
  .releve .sh { display: flex; align-items: center; gap: 12px; margin: 12px 0 6px; page-break-after: avoid; break-after: avoid; }
  .releve .sh h2 { margin: 0; font-family: ${POLICE_TITRE}; font-weight: 800; font-size: 14px; letter-spacing: .14em; text-transform: uppercase; white-space: nowrap; color: ${ENCRE}; }
  .releve .sh .ln { flex: 1; height: 2px; border-radius: 2px; background: ${FILET_TITRE}; }
  .releve table.tab { width: 100%; border-collapse: separate; border-spacing: 0; border: 1px solid ${BORDURE}; border-radius: 10px; overflow: hidden; margin: 3px 0; }
  .releve table.tab th { text-align: left; background: ${ENCRE}; color: #fff; font-weight: 700; font-size: 8px; letter-spacing: .05em; text-transform: uppercase; padding: 5px 5px; vertical-align: bottom; }
  .releve table.tab td { padding: 3.5px 5px; border-top: 1px solid ${FOND_DOUX}; vertical-align: top; }
  .releve table.tab tr { page-break-inside: avoid; break-inside: avoid; }
  .releve table.tab td.n, .releve table.tab th.n { text-align: right; white-space: nowrap; }
  .releve table.tab td.nw { white-space: nowrap; }
  .releve table.tab tr.total td { background: ${JAUNE_PALE}; font-weight: 800; }
  .releve table.tab tr.signale td { background: #fff4f4; }
  .releve .ref { color: ${TEXTE_SECONDAIRE}; }
  .releve .nr { color: ${TEXTE_SECONDAIRE}; font-style: italic; }
  .releve .rouge { color: ${ROUGE}; font-weight: 700; }
  .releve .info { color: ${TEXTE_SECONDAIRE}; font-weight: 600; }
  .releve .obs { font-size: 8.5px; }
  .releve .obs div + div { margin-top: 1px; }
  .releve .carte { border: 1px solid ${BORDURE}; border-radius: 12px; padding: 8px 12px; background: #fff; margin-bottom: 8px; page-break-inside: avoid; break-inside: avoid; }
  .releve ul.puces { list-style: none; margin: 2px 0; padding: 0 4px; }
  .releve ul.puces li { position: relative; padding: 2px 0 2px 15px; page-break-inside: avoid; break-inside: avoid; }
  .releve ul.puces li:before { content: ""; position: absolute; left: 2px; top: 7px; width: 6px; height: 6px; border-radius: 50%; background: ${OR}; }
  .releve .pied { margin-top: 12px; padding-top: 6px; border-top: 1px solid ${BORDURE}; display: flex; justify-content: space-between; gap: 10px; font-size: 8.5px; color: #9aa2b4; }
  .releve .pied b { letter-spacing: .16em; font-weight: 700; text-transform: uppercase; }
`;

function referenceHtml(d) {
  if (d.reference) {
    const r = d.reference;
    return `<td class="nw ref">${hFr(r.debut)} – ${hFr(r.fin)}</td><td class="nw ref">${hFr(r.pause.debut)} – ${hFr(r.pause.fin)}</td><td class="n ref">${fmtHeures(r.duree)}</td>`;
  }
  if (d.jourTravailleReference === false) return `<td class="nr" colspan="2">hors horaire collectif</td><td class="n ref">0h</td>`;
  return `<td class="nr" colspan="2">alternance non déterminée</td><td class="n nr">inconnue</td>`;
}

function observationsHtml(d) {
  const obs = [];
  if (d.ferie && d.heures > 0) obs.push(`<div class="info">Jour férié travaillé (${e(d.ferie)}) — information</div>`);
  d.drapeaux.forEach((c) => {
    const txt = c === "cr_en_attente"
      ? `${d.nbComptesRendusEnAttente} compte${d.nbComptesRendusEnAttente > 1 ? "s" : ""} rendu${d.nbComptesRendusEnAttente > 1 ? "s" : ""} en attente de validation — non compté${d.nbComptesRendusEnAttente > 1 ? "s" : ""}`
      : DRAPEAUX[c];
    obs.push(`<div class="rouge">${e(txt)}</div>`);
  });
  return obs.join("");
}

function lignesHtml(m) {
  if (!m.lignes.length) return `<div class="carte nr">Aucun jour travaillé ni compte rendu ce mois-ci.</div>`;
  const rows = m.lignes.map((d) => `<tr${d.drapeaux.length ? ' class="signale"' : ""}>
    <td class="nw"><b>${dateFr(d.date).slice(0, 5)}</b> <span class="ref">${e(d.jour.slice(0, 3))}.</span></td>
    ${referenceHtml(d)}
    <td class="n"><b>${fmtHeures(d.heures)}</b> <span class="ref">(${d.heures.toFixed(2).replace(".", ",")})</span></td>
    <td class="n ref">${d.trajet ? fmtHeures(d.trajet) : "—"}</td>
    <td class="n">${ecartFr(d.ecart)}</td>
    <td class="obs">${observationsHtml(d)}</td>
  </tr>`).join("");
  return `<table class="tab"><thead><tr>
    <th>Date</th><th>Horaire collectif<br>début – fin</th><th>Pause<br>(horaire collectif)</th><th class="n">Durée<br>(horaire collectif)</th>
    <th class="n">Heures<br>effectuées</th><th class="n">dont<br>trajet</th><th class="n">Écart</th><th>Observations</th>
  </tr></thead><tbody>${rows}
    <tr class="total"><td colspan="4">Total du mois — ${m.joursTravailles} jour${m.joursTravailles > 1 ? "s" : ""} travaillé${m.joursTravailles > 1 ? "s" : ""}</td><td class="n">${fmtHeures(m.totalMois)} (${m.totalMois.toFixed(2).replace(".", ",")})</td><td class="n">${fmtHeures(m.totalTrajetMois)}</td><td colspan="2"></td></tr>
  </tbody></table>`;
}

function semainesHtml(m) {
  const rows = m.semaines.map((s) => `<tr${s.alerte48h ? ' class="signale"' : ""}>
    <td class="nw"><b>S${String(s.semaine.semaine).padStart(2, "0")}</b></td>
    <td class="nw">${dateFr(s.lundi).slice(0, 5)} – ${dateFr(s.dimanche)}</td>
    <td>${e(LIBELLES_REGIME[s.regime] || s.regime)}${s.sourceRegime === "déduite du vendredi pointé" ? ' <span class="ref">(déduite du vendredi pointé)</span>' : ""}</td>
    <td class="n ref">${s.referenceSemaine === null ? '<span class="nr">inconnue</span>' : fmtHeures(s.referenceSemaine)}</td>
    <td class="n"><b>${fmtHeures(s.heuresSemaine)}</b> <span class="ref">(${s.joursTravailles} j)</span></td>
    <td class="n">${s.complete ? '<span class="ref">semaine entière</span>' : `${fmtHeures(s.heuresMois)} <span class="ref">(${s.joursTravaillesMois} j)</span>`}</td>
    <td>${s.alerte48h ? `<span class="rouge">Plus de ${MAX_HEURES_SEMAINE} h</span>` : `≤ ${MAX_HEURES_SEMAINE} h`}</td>
  </tr>`).join("");
  return `<table class="tab"><thead><tr>
    <th>Semaine</th><th>Du – au</th><th>Rythme</th><th class="n">Horaire<br>collectif</th><th class="n">Heures de la<br>semaine complète</th><th class="n">dont ce mois</th><th>Contrôle 48 h</th>
  </tr></thead><tbody>${rows}
    <tr class="total"><td colspan="5">Total du mois (jours du mois uniquement)</td><td class="n">${fmtHeures(m.totalMois)}</td><td></td></tr>
  </tbody></table>`;
}

function mentionsHtml(m) {
  const li = [
    `Horaire collectif applicable sur la période : ${m.periodes.map(e).join(" ; ")}.`,
    "Heures effectuées : total des comptes rendus journaliers du salarié validés par l'entreprise, temps de trajet et heures indirectes compris. Un compte rendu non encore validé n'est pas compté.",
    "Écart = heures effectuées − durée de l'horaire collectif du jour.",
    `Contrôle des durées maximales : ${MAX_HEURES_JOUR} h par jour, ${MAX_HEURES_SEMAINE} h par semaine (semaine complète du lundi au dimanche, même lorsqu'elle est à cheval sur deux mois). ${m.alertes.plusDe10h.length || m.alertes.plusDe48h.length ? `<span class="rouge">Dépassement : ${[...m.alertes.plusDe10h.map(dateFr), ...m.alertes.plusDe48h.map((l) => `semaine du ${dateFr(l)}`)].join(", ")}.</span>` : "Aucun dépassement sur ce relevé."}`,
  ];
  if (m.joursReferenceSansHeures.length) {
    li.push(`Jours de l'horaire collectif sans heure ni compte rendu (absence, congé ou jour non saisi — non distingués par ce relevé) : ${m.joursReferenceSansHeures.map((x) => dateFr(x).slice(0, 5)).join(", ")}.`);
  }
  // Une liste sans cadre : chaque <li> est insécable pour html2pdf (pagebreak
  // « avoid » sur li). Un cadre .carte autour de <li> imbriquerait deux
  // éléments insécables : html2pdf laisse alors un cadre vide en bas de page.
  return `<ul class="puces">${li.map((x) => `<li>${x}</li>`).join("")}</ul>`;
}

/**
 * HTML du relevé (fragment `.page`), à rendre en PDF A4.
 * @param {object} m résultat de construireReleve()
 * @param {object} [o] { logoUrl, editeLe: « JJ/MM/AAAA » fourni par l'appelant (aucune horloge ici) }
 */
export function htmlReleveHeures(m, { logoUrl = null, editeLe = null } = {}) {
  const nbSignales = m.lignes.filter((d) => d.drapeaux.length).length;
  const pills = [
    `Du ${dateFr(m.du)} au ${dateFr(m.au)}`,
    `${m.joursTravailles} jour${m.joursTravailles > 1 ? "s" : ""} travaillé${m.joursTravailles > 1 ? "s" : ""}`,
    nbSignales ? `${nbSignales} jour${nbSignales > 1 ? "s" : ""} signalé${nbSignales > 1 ? "s" : ""}` : "Aucun jour signalé",
  ];
  return `<div class="page releve"><style>${STYLE}</style>
  <div class="hero">
    <div class="halo halo-or"></div><div class="halo halo-bleu"></div>
    ${logoUrl ? `<img class="logo" src="${e(logoUrl)}" alt="Profero" crossorigin="anonymous">` : ""}
    <div class="corps">
      <div class="txt">
        <div class="eb">Relevé individuel des heures de travail</div>
        <h1>${e(m.nomComplet)}</h1>
        <div class="sous-titre">${e(m.libelleMois)}</div>
        <div class="employeur">Employeur : ${e(ligneEntreprise(m.entreprise))}</div>
        <div class="pills">${pills.map((x) => `<span class="pill">${e(x)}</span>`).join("")}</div>
      </div>
      <div class="hero-kpi"><div class="l">Total du mois</div><div class="v">${fmtHeures(m.totalMois)}</div><div class="s">${m.totalMois.toFixed(2).replace(".", ",")} h</div></div>
    </div>
  </div>
  <div class="mention">${e(MENTION_HORAIRE_REFERENCE)}</div>
  <div class="sh"><h2>Détail journalier</h2><div class="ln"></div></div>
  ${lignesHtml(m)}
  <div class="sh"><h2>Récapitulatif hebdomadaire</h2><div class="ln"></div></div>
  ${semainesHtml(m)}
  <div class="sh"><h2>Mentions</h2><div class="ln"></div></div>
  ${mentionsHtml(m)}
  <div class="pied"><b>${e(PIED_GAUCHE)}</b><span>Relevé d'heures — ${e(m.nomComplet)} — ${e(m.libelleMois)}${editeLe ? ` — édité le ${e(editeLe)}` : ""}</span></div>
</div>`;
}

// ─── Page « Relevés d'heures » (tâche 2) ────────────────────────────────────

/** Mention affichée quand le nom complet d'un ouvrier n'a pas pu être lu. */
export const NOM_COMPLET_INDISPONIBLE = "nom complet non disponible";

/**
 * Ouvriers ayant au moins un pointage ou un compte rendu dans le mois, avec
 * leur nom complet (fonction noms_ouvriers_releves : { nom, prenom_planning }).
 * Nom introuvable ou liste illisible (noms = null) : le prénom du planning
 * suivi de « (nom complet non disponible) », jamais un nom inventé.
 * @returns {Array<{ ouvrier, nomComplet, nomConnu }>}
 */
export function ouvriersDuMois({ mois, pointages = [], rapports = [], noms = null }) {
  const premier = `${mois}-01`, dernier = joursDuMois(mois).slice(-1)[0];
  const dedans = (d) => d >= premier && d <= dernier;
  const vus = new Map();
  for (const p of pointages || []) if (p.ouvrier && p.date && dedans(p.date)) vus.set(normNom(p.ouvrier), String(p.ouvrier).trim());
  for (const r of rapports || []) {
    const d = dateRapportIso(r.date_rapport ?? r.date);
    if (r.ouvrier && d && dedans(d) && !vus.has(normNom(r.ouvrier))) vus.set(normNom(r.ouvrier), String(r.ouvrier).trim());
  }
  const parPrenom = new Map((noms || []).filter((n) => n && n.prenom_planning).map((n) => [normNom(n.prenom_planning), n.nom]));
  return [...vus.entries()]
    .map(([cle, ouvrier]) => {
      const nom = parPrenom.get(cle);
      return nom ? { ouvrier, nomComplet: nom, nomConnu: true } : { ouvrier, nomComplet: `${ouvrier} (${NOM_COMPLET_INDISPONIBLE})`, nomConnu: false };
    })
    .sort((a, b) => a.ouvrier.localeCompare(b.ouvrier, "fr"));
}

/** Nom du ZIP de tous les relevés d'un mois. */
export const nomZipReleves = (mois) => `releves-heures-${mois}.zip`;

/** Durée lisible pour la page (même format que le PDF) : 8,75 → « 8h45 ». */
export const fmtHeuresReleve = (h) => fmtHeures(h);
