// ─────────────────────────────────────────────────────────────────────────────
// src/Energie/registreFluides.mjs — registre et déclaration annuelle des
// fluides frigorigènes (projet Pôle Énergie, tâche 3.5 ;
// docs/projets/pole-energie.md, étape 3 ; plan de lancement de François :
// « cumul des fluides achetés, chargés, récupérés et stockés, transmis chaque
// début d'année à l'organisme agréé »).
//
// Module pur : aucun accès Supabase, aucune horloge, aucun effet de bord.
// L'année arrive en paramètre, les lignes des tables energie_bouteilles,
// energie_bouteilles_mouvements et energie_interventions aussi.
// Façade front : registreFluides.js.
//
// UNE SEULE SOURCE : le stock de bouteilles. Chaque chiffre vient du bilan de
// bouteille de stockBouteilles.mjs (bilanBouteille), jamais recalculé ici :
//   - achetés   = contenu à l'entrée (poids d'entrée − tare) des bouteilles
//                 NEUVES entrées dans l'année (bilan.kgAchetes) ;
//   - chargés   = kg sortis des bouteilles NEUVES lors des sorties de l'année
//                 (poids au départ − poids au retour, bilan.sorties) ;
//   - récupérés = kg entrés dans les bouteilles de RÉCUPÉRATION lors des
//                 sorties de l'année (poids au retour − poids au départ) ;
//   - rendus    = contenu des bouteilles rendues au fournisseur dans l'année
//                 (bilan.renduFournisseur), séparé neuf / récupéré dans le détail ;
//   - stock au 31/12 = kg restant du bilan calculé sur les pesées jusqu'au
//                 31/12. Une sortie est rattachée à l'année de son DÉPART :
//                 si la bouteille revient après le 31/12, sa pesée de retour
//                 compte pour le stock, pour que le bilan de l'année tombe juste.
// Les kg déclarés sur les interventions ne sont PAS additionnés (ce serait une
// seconde source pour le même chiffre) ; les interventions de l'année qui
// déclarent des kg sans sortie de bouteille rattachée sont listées « à
// rapprocher », sans total.
//
// Une donnée manquante (tare, pesée, bouteille pas encore revenue) rend le
// cumul « partiel » avec la liste des bouteilles en cause : jamais 0 silencieux.
// ─────────────────────────────────────────────────────────────────────────────
import { bilanBouteille, mouvementsDeBouteille } from "./stockBouteilles.mjs";
import { lireNombre, lireDate, dateFr, nombreFr, normaliserFluide } from "./parcEquipements.mjs";

export const QUANTITES_REGISTRE = Object.freeze([
  Object.freeze({ id: "achetes", label: "Achetés", aide: "contenu des bouteilles neuves entrées dans l'année (poids pesé à l'entrée − tare)" }),
  Object.freeze({ id: "charges", label: "Chargés", aide: "kg sortis des bouteilles neuves lors des sorties de l'année (poids au départ − poids au retour)" }),
  Object.freeze({ id: "recuperes", label: "Récupérés", aide: "kg entrés dans les bouteilles de récupération lors des sorties de l'année (poids au retour − poids au départ)" }),
  Object.freeze({ id: "rendus", label: "Rendus au fournisseur", aide: "contenu des bouteilles rendues au fournisseur dans l'année (poids pesé au retour fournisseur − tare)" }),
  Object.freeze({ id: "stock", label: "En stock au 31/12", aide: "kg restant dans les bouteilles non rendues au 31/12 (dernière pesée − tare)" }),
]);
export const SOURCE_REGISTRE =
  "Source unique : les pesées des bouteilles de la page Stock fluides. Les kg déclarés sur les interventions ne sont pas additionnés ; ils restent affichés en regard de chaque sortie.";
export const FLUIDE_NON_RENSEIGNE_REGISTRE = "fluide non renseigné";

const texte = (v) => (v === null || v === undefined ? "" : String(v).trim());
const jour = (v) => (lireDate(v) ? texte(v).slice(0, 10) : null);
const arrondi = (n) => Math.round(n * 1000) / 1000;
const kg = (n) => `${nombreFr(n)} kg`;
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

/** Année civile valide (entier 2000–2100) ou null. */
export function lireAnnee(annee) {
  const n = typeof annee === "number" ? annee : /^\d{4}$/.test(texte(annee)) ? Number(texte(annee)) : NaN;
  return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : null;
}

/** Années proposées : celles des données, plus l'année courante et la précédente (passée par l'écran). Ordre décroissant. */
export function anneesDisponibles(bouteilles = [], mouvements = [], anneeCourante = null) {
  const s = new Set();
  for (const b of Array.isArray(bouteilles) ? bouteilles : []) { const d = lireDate(b?.date_entree); if (d) s.add(d.a); }
  for (const m of Array.isArray(mouvements) ? mouvements : []) { const d = lireDate(m?.date_mouvement); if (d) s.add(d.a); }
  const c = lireAnnee(anneeCourante);
  if (c) { s.add(c); s.add(c - 1); }
  return [...s].filter((a) => lireAnnee(a)).sort((a, b) => b - a);
}

function cumulVide() {
  return { kg: 0, nbOperations: 0, enCause: [] };
}
function ajouter(c, valeur, cause) {
  c.nbOperations += 1;
  if (valeur === null) c.enCause.push(cause);
  else c.kg = arrondi(c.kg + valeur);
}
/** Texte d'un cumul : complet, partiel (au moins…) ou non calculable. */
export function texteCumul(c) {
  const n = c.enCause.length;
  if (n === 0) return kg(c.kg);
  const qui = pluriel(new Set(c.enCause.map((x) => x.bouteille)).size, "bouteille");
  if (n === c.nbOperations) return `non calculable (${qui} en cause)`;
  return `au moins ${kg(c.kg)} — partiel (${qui} en cause)`;
}
function finaliser(c) {
  return { ...c, partiel: c.enCause.length > 0, texte: texteCumul(c) };
}

const nomBouteille = (b) => `n° ${texte(b?.numero) || "sans numéro"}`;
const libelleType = (b) => (b?.type === "recuperation" ? "récupération" : "neuve");

/**
 * Raison pour laquelle le contenu d'entrée d'une bouteille neuve n'est pas calculable.
 */
function raisonAchat(b) {
  const tare = lireNombre(b.tare_kg); const p = lireNombre(b.poids_entree_kg);
  if (p === null) return "poids à l'entrée non pesé";
  if (tare === null) return "tare non renseignée";
  return `poids à l'entrée (${kg(p)}) inférieur à la tare (${kg(tare)}) : pesée à vérifier`;
}

/**
 * Stock d'une bouteille au 31/12 : bilan calculé (stockBouteilles) sur les
 * mouvements jusqu'au 31/12, plus la pesée de retour d'une sortie partie
 * avant le 31/12 et revenue après (la sortie compte pour l'année de départ).
 * → { compte: bool, kg: nombre|null, raison, etat, dateRetourApres }
 */
function stockAu31(b, mouvements, bilanComplet, fin, interventions) {
  if (!jour(b.date_entree) || jour(b.date_entree) > fin) return { compte: false };
  const liste = mouvementsDeBouteille(mouvements, b.id);
  const jusquA = liste.filter((m) => (jour(m.date_mouvement) || "") <= fin);
  let dateRetourApres = null;
  for (const s of bilanComplet.sorties) {
    if (s.date && s.date <= fin && s.retour && s.dateRetour && s.dateRetour > fin) {
      jusquA.push(s.retour);
      dateRetourApres = s.dateRetour;
    }
  }
  const bl = bilanBouteille(b, jusquA, { interventions });
  if (bl.etat === "rendue") return { compte: false };
  if (bl.etat === "sortie") {
    const s = bl.sorties[bl.sorties.length - 1];
    return { compte: true, kg: null, etat: bl.etat, raison: `sortie le ${dateFr(s?.date) || "date non renseignée"}, pas encore revenue : contenu au 31/12 inconnu` };
  }
  if (!bl.calculable) return { compte: true, kg: null, etat: bl.etat, raison: bl.raison || "kg restant non calculable" };
  return { compte: true, kg: bl.kgRestant, etat: bl.etat, raison: null, dateRetourApres };
}

/**
 * Registre de l'année civile `annee`.
 * → {
 *     annee, debut, fin, erreur (texte | null),
 *     fluides: [{ fluide, achetes, charges, recuperes, rendus, stock }]
 *       (chaque quantité : { kg, nbOperations, enCause: [{ bouteille, raison, quantite }], partiel, texte }),
 *     operations: [{ date, fluide, bouteille, typeBouteille, quantite, libelle, kg (nombre|null), texte, destination }],
 *     enCause: [{ fluide, bouteille, quantite, raison }],
 *     aRapprocher: [{ id, date, fluide, type, kgCharges, kgRecuperes, texte }],
 *     partiel: bool
 *   }
 */
export function registreAnnuel(annee, { bouteilles = [], mouvements = [], interventions = [], chantiers = [], equipements = [] } = {}) {
  const a = lireAnnee(annee);
  if (!a) return { annee, debut: null, fin: null, erreur: "année non valide", fluides: [], operations: [], enCause: [], aRapprocher: [], partiel: false };
  const debut = `${a}-01-01`; const fin = `${a}-12-31`;
  const dans = (d) => !!d && d >= debut && d <= fin;
  const nomChantier = (id) => (Array.isArray(chantiers) ? chantiers : []).find((c) => String(c?.id) === String(id))?.nom || id;
  const equipement = (id) => (Array.isArray(equipements) ? equipements : []).find((e) => String(e?.id) === String(id));

  const parFluide = new Map();
  const ligne = (fluide) => {
    const cle = normaliserFluide(fluide) || "§";
    if (!parFluide.has(cle)) {
      parFluide.set(cle, { fluide: texte(fluide) || FLUIDE_NON_RENSEIGNE_REGISTRE, achetes: cumulVide(), charges: cumulVide(), recuperes: cumulVide(), rendus: cumulVide(), stock: cumulVide() });
    }
    return parFluide.get(cle);
  };
  const operations = [];
  const op = (o) => operations.push({ ...o, texte: o.kg === null ? `non calculable — ${o.raison}` : kg(o.kg) });
  const mvts = Array.isArray(mouvements) ? mouvements : [];

  for (const b of Array.isArray(bouteilles) ? bouteilles : []) {
    const bl = bilanBouteille(b, mvts, { interventions });
    const nom = nomBouteille(b);
    const entree = jour(b.date_entree);
    const rendueAvant = bl.renduFournisseur?.date && bl.renduFournisseur.date < debut;
    if (!entree || entree > fin || rendueAvant) continue;   // bouteille hors de l'année
    const L = ligne(b.fluide);
    const base = { fluide: L.fluide, bouteille: nom, typeBouteille: libelleType(b) };

    // achetés : bouteille neuve entrée dans l'année
    if (b.type === "neuve" && dans(entree)) {
      const raison = bl.kgAchetes === null ? raisonAchat(b) : null;
      ajouter(L.achetes, bl.kgAchetes, { bouteille: nom, raison, quantite: "achetes" });
      op({ ...base, date: entree, quantite: "achetes", libelle: `Entrée (achat${texte(b.fournisseur) ? `, ${texte(b.fournisseur)}` : ""})`, kg: bl.kgAchetes, raison, destination: "" });
    }

    // chargés / récupérés : sorties parties dans l'année
    for (const s of bl.sorties) {
      if (!dans(s.date)) continue;
      const quantite = b.type === "recuperation" ? "recuperes" : "charges";
      const valeur = s.calculable ? s.kg : null;
      const raison = s.calculable ? null : s.texte.replace(/^non calculable — /, "");
      ajouter(L[quantite], valeur, { bouteille: nom, raison: `sortie du ${dateFr(s.date)} : ${raison}`, quantite });
      const m = s.mouvement || {};
      const eq = m.equipement_id ? equipement(m.equipement_id) : null;
      const destination = [
        m.chantier_id ? `chantier ${nomChantier(m.chantier_id)}` : "",
        m.equipement_id ? `équipement ${eq ? [eq.marque, eq.modele, eq.numero_serie && `n° ${eq.numero_serie}`].filter(Boolean).join(" ") || m.equipement_id : m.equipement_id}` : "",
        m.intervention_id ? "intervention rattachée" : "",
      ].filter(Boolean).join(", ");
      op({ ...base, date: s.date, quantite, libelle: quantite === "charges" ? "Charge (sortie de bouteille neuve)" : "Récupération (sortie de bouteille de récupération)",
        kg: valeur, raison: `sortie du ${dateFr(s.date)} : ${raison}`, destination, dateRetour: s.dateRetour || null });
    }

    // rendus au fournisseur dans l'année
    if (bl.renduFournisseur && dans(bl.renduFournisseur.date)) {
      const r = bl.renduFournisseur;
      const raison = r.kg === null ? r.texte.replace(/^Rendue au fournisseur le [^—]*— /, "") : null;
      ajouter(L.rendus, r.kg, { bouteille: nom, raison, quantite: "rendus" });
      op({ ...base, date: r.date, quantite: "rendus", libelle: b.type === "recuperation" ? "Rendu au fournisseur (fluide récupéré, pour traitement)" : "Rendu au fournisseur (fluide neuf non utilisé)",
        kg: r.kg, raison, destination: texte(b.fournisseur) });
    }

    // stock au 31/12
    const st = stockAu31(b, mvts, bl, fin, interventions);
    if (st.compte) {
      ajouter(L.stock, st.kg, { bouteille: nom, raison: st.raison, quantite: "stock" });
      op({ ...base, date: fin, quantite: "stock", libelle: `En stock au 31/12 (bouteille ${libelleType(b)})${st.dateRetourApres ? ` — pesée du retour du ${dateFr(st.dateRetourApres)}` : ""}`,
        kg: st.kg, raison: st.raison, destination: "" });
    }
  }

  const ordreQ = Object.fromEntries(QUANTITES_REGISTRE.map((q, i) => [q.id, i]));
  operations.sort((x, y) => (x.date === y.date ? (ordreQ[x.quantite] - ordreQ[y.quantite]) || x.bouteille.localeCompare(y.bouteille, "fr") : x.date < y.date ? -1 : 1));

  const fluides = [...parFluide.values()]
    .sort((x, y) => x.fluide.localeCompare(y.fluide, "fr"))
    .map((L) => ({ fluide: L.fluide, achetes: finaliser(L.achetes), charges: finaliser(L.charges), recuperes: finaliser(L.recuperes), rendus: finaliser(L.rendus), stock: finaliser(L.stock) }));
  const enCause = fluides.flatMap((f) => QUANTITES_REGISTRE.flatMap((q) => f[q.id].enCause.map((c) => ({ fluide: f.fluide, ...c }))));

  // Interventions de l'année qui déclarent des kg sans sortie de bouteille rattachée : à rapprocher, sans total.
  const rattachees = new Set(mvts.filter((m) => m?.type === "sortie" && texte(m.intervention_id)).map((m) => texte(m.intervention_id)));
  const aRapprocher = (Array.isArray(interventions) ? interventions : [])
    .filter((i) => i?.statut !== "rejetee" && dans(jour(i?.date_intervention)) && !rattachees.has(texte(i?.id)))
    .filter((i) => lireNombre(i.kg_charges) || lireNombre(i.kg_recuperes))
    .map((i) => {
      const ch = lireNombre(i.kg_charges); const re = lireNombre(i.kg_recuperes);
      const quoi = [ch ? `${kg(ch)} chargés` : "", re ? `${kg(re)} récupérés` : ""].filter(Boolean).join(", ");
      return { id: i.id, date: jour(i.date_intervention), fluide: texte(i.fluide) || FLUIDE_NON_RENSEIGNE_REGISTRE, type: texte(i.type), kgCharges: ch, kgRecuperes: re,
        texte: `${dateFr(jour(i.date_intervention))} — ${texte(i.fluide) || FLUIDE_NON_RENSEIGNE_REGISTRE} — ${quoi} déclarés, aucune sortie de bouteille rattachée${i.statut === "saisie" ? " (en attente de validation)" : ""}` };
    })
    .sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));

  return { annee: a, debut, fin, erreur: null, fluides, operations, enCause, aRapprocher, partiel: enCause.length > 0 };
}

// ─── Export CSV (Excel, séparateur « ; ») ───────────────────────────────────
const cellule = (v) => {
  const s = texte(v);
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const nombreCsv = (n) => String(arrondi(n)).replace(".", ",");
/** Valeur d'un cumul dans une cellule : nombre si complet, texte explicite sinon (jamais un nombre partiel nu). */
export function celluleCumul(c) {
  return c.partiel ? texteCumul(c).replace(/\u202f/g, " ") : nombreCsv(c.kg);
}

/**
 * Registre → texte CSV (sans BOM ; l'écran l'ajoute pour Excel).
 * `etabliLe` (« AAAA-MM-JJ », facultatif) est fourni par l'écran.
 */
export function registreVersCsv(reg, { etabliLe = null, provisoire = false } = {}) {
  const l = [];
  const row = (...c) => l.push(c.map(cellule).join(";"));
  row(`Registre des fluides frigorigènes — année ${reg.annee}`);
  if (etabliLe) row(`Établi le ${dateFr(etabliLe)}`);
  if (provisoire) row("Année non terminée : chiffres provisoires");
  row(SOURCE_REGISTRE);
  if (reg.partiel) row(`ATTENTION : registre partiel — ${reg.enCause.length} donnée${reg.enCause.length > 1 ? "s" : ""} manquante${reg.enCause.length > 1 ? "s" : ""} (liste plus bas)`);
  row("");
  row("Synthèse par fluide (kg)");
  row("Fluide", ...QUANTITES_REGISTRE.map((q) => q.label));
  if (reg.fluides.length === 0) row("Aucune bouteille de fluide enregistrée pour cette année");
  for (const f of reg.fluides) row(f.fluide, ...QUANTITES_REGISTRE.map((q) => celluleCumul(f[q.id])));
  row("");
  row("Définitions");
  for (const q of QUANTITES_REGISTRE) row(q.label, q.aide);
  row("");
  row("Détail des opérations");
  row("Date", "Fluide", "Bouteille", "Type de bouteille", "Opération", "Kg", "Destination / fournisseur");
  for (const o of reg.operations) row(dateFr(o.date), o.fluide, o.bouteille, o.typeBouteille, o.libelle, o.kg === null ? o.texte.replace(/\u202f/g, " ") : nombreCsv(o.kg), o.destination);
  if (reg.enCause.length) {
    row("");
    row("Données manquantes (cumul partiel)");
    row("Fluide", "Bouteille", "Quantité", "Raison");
    const lib = Object.fromEntries(QUANTITES_REGISTRE.map((q) => [q.id, q.label]));
    for (const c of reg.enCause) row(c.fluide, c.bouteille, lib[c.quantite], c.raison);
  }
  if (reg.aRapprocher.length) {
    row("");
    row("Interventions à rapprocher (kg déclarés sans sortie de bouteille rattachée — non comptés ci-dessus)");
    for (const i of reg.aRapprocher) row(i.texte.replace(/\u202f/g, " "));
  }
  return l.join("\r\n").replace(/\u202f/g, " ");
}

/** Nom du fichier exporté. */
export function nomFichierRegistre(annee) {
  return `registre-fluides-${lireAnnee(annee) || "annee"}.csv`;
}
