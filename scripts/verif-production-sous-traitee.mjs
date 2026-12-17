// Vérification de la tâche 1 du projet « Production sous-traitée à part »
// (docs/projets/production-sous-traitee-a-part.md) : le module pur
// src/Renovation/productionSousTraiteeV1.mjs.
//
// Exemple issu des tests, données fictives : chantiers, relevés, montants et
// heures sont inventés pour le calcul.
//
//   - nos équipes + sous-traitance = total, au centime ;
//   - critère : la marque « chantier_sous_traite » du relevé de FIN, pas le
//     réglage actuel du chantier ;
//   - production inconnue → part inconnue (null), jamais 0 € ;
//   - chantier sans relevé de fin → nature inconnue, parts inconnues s'il a produit ;
//   - 0 € de sous-traitance seulement quand c'est vrai ;
//   - € par heure calculé sur nos équipes seulement ;
//   - le module ne recalcule rien : il range les montants reçus, et branché
//     sur productionSemaineV1 il redonne le même total au centime ;
//   - module pur (aucun Supabase, aucune horloge), façade .js, une seule explication ;
//   - tâche 2a — Validation fin de journée, tuile « Argent produit · semaine » :
//     total inchangé au centime, ligne « dont nos équipes / dont sous-traitance »
//     venue du module, explication unique en info-bulle, `warnings` chargé
//     avec les relevés de la semaine ; ligne absente seulement quand la
//     sous-traitance vaut 0 € avec certitude (aucun chantier sous-traité).
//   - tâche 2b — Validation fin de journée, la journée : case « Sous-traitance
//     du jour » à côté de l'argent produit du jour, qui reste celui de nos
//     équipes au centime ; chantiers sous-traités lus dans les relevés du jour
//     (marque du relevé), montant par productionJourneeV1 ; affichée seulement
//     si un sous-traité a avancé ; inconnu écrit « inconnue », jamais 0 € ;
//     premier relevé sans relevé de départ → « pas de relevé de départ ».
//
//   node scripts/verif-production-sous-traitee.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  separerProductionSousTraiteeV1, joindreRelevesFinV1, natureProductionReleveV1,
  EXPLICATION_PRODUCTION_SOUS_TRAITEE, NATURE_NOS_EQUIPES, NATURE_SOUS_TRAITANCE,
} from "../src/Renovation/productionSousTraiteeV1.mjs";
import { productionSemaineV1 } from "../src/Renovation/productionJourneeV1.mjs";
import { CODE_RELEVE_SOUS_TRAITE } from "../src/chantierFinance.mjs";
import { separerProductionSemaineV1, afficherLigneDontV1, arrondisRecomposesV1, sousTraitanceJourneeV1, EXPLICATION_SOUS_TRAITANCE_JOUR } from "../src/Renovation/productionSousTraiteeV1.mjs";
import { tuilesValidationJournee } from "../src/Renovation/accueilValidation.mjs";
import { EXPLICATION_PRODUCTION_SEMAINE, fmtEurJour, productionJourneeV1 } from "../src/Renovation/productionJourneeV1.mjs";

let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb++; };
const egal = (a, b, msg) => { assert.equal(a, b, msg); nb++; };
const lire = f => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

const MARQUE = [{ code: CODE_RELEVE_SOUS_TRAITE, gravite: "info", montant_sous_traite_ht: 9000 }];
const rel = (chantier_id, date_releve, production_cumulee, warnings = [], extra = {}) =>
  ({ chantier_id, date_releve, avancement: 50, production_cumulee, warnings, ...extra });

// ── 1. Nature d'un relevé ────────────────────────────────────────────────────
egal(natureProductionReleveV1(rel("A", "2026-01-09", 10, MARQUE)), NATURE_SOUS_TRAITANCE, "marque → sous-traitance");
egal(natureProductionReleveV1(rel("A", "2026-01-09", 10, [])), NATURE_NOS_EQUIPES, "sans marque → nos équipes");
egal(natureProductionReleveV1(rel("A", "2026-01-09", 10, null)), NATURE_NOS_EQUIPES, "warnings absent → nos équipes");
egal(natureProductionReleveV1(rel("A", "2026-01-09", 10, [{ code: "autre" }])), NATURE_NOS_EQUIPES, "autre avertissement → nos équipes");
egal(natureProductionReleveV1(null), null, "pas de relevé → nature inconnue");

// ── 2. Séparation simple, somme au centime ──────────────────────────────────
{
  const r = separerProductionSousTraiteeV1({
    lignes: [
      { chantierId: "A", nom: "Chantier fictif A", montant: 1234.56, releveFin: rel("A", "2026-01-09", 0) },
      { chantierId: "B", nom: "Chantier fictif B", montant: 0.1, releveFin: rel("B", "2026-01-09", 0) },
      { chantierId: "S", nom: "Sous-traité fictif S", montant: 0.2, releveFin: rel("S", "2026-01-09", 0, MARQUE) },
      { chantierId: "T", nom: "Sous-traité fictif T", montant: 10404, releveFin: rel("T", "2026-01-09", 0, MARQUE) },
    ],
    heuresNosEquipes: 10,
  });
  egal(r.total.montant, 11638.86, "total");
  egal(r.nosEquipes.montant, 1234.66, "nos équipes");
  egal(r.sousTraitance.montant, 10404.2, "sous-traitance");
  egal(Math.round((r.nosEquipes.montant + r.sousTraitance.montant) * 100), Math.round(r.total.montant * 100), "équipes + sous-traitance = total au centime");
  egal(r.eurParHeureNosEquipes, 123.47, "€ / h sur nos équipes seulement (1 234,66 ÷ 10)");
  egal(r.sousTraitance.chantiers.map(c => c.chantierId).join(","), "S,T", "détail des chantiers sous-traités");
  egal(r.nosEquipes.nbChantiers, 2, "deux chantiers d'équipe");
  egal(r.explication, EXPLICATION_PRODUCTION_SOUS_TRAITEE, "même explication rendue");
  ok(/dont nos équipes 1 235 € · dont sous-traitance 10 404 €/.test(r.texteDont.replace(/\u202f|\u00a0/g, " ")), `texte « dont » : ${r.texteDont}`);
  ok(r.texteSousTraitanceChantiers.includes("Sous-traité fictif T"), "texte des chantiers sous-traités");
}

// ── 3. Critère = relevé de fin, pas le réglage du chantier ──────────────────
{
  // Un chantier passé en sous-traitance après la période : réglage actuel
  // « sous-traité » mais relevé de fin sans marque → reste à nos équipes.
  const r = separerProductionSousTraiteeV1({ lignes: [
    { chantierId: "A", montant: 500, sous_traite: true, mode_execution: "sous_traite", releveFin: rel("A", "2026-01-09", 0) },
  ] });
  egal(r.nosEquipes.montant, 500, "le réglage actuel ne réécrit pas le passé");
  egal(r.sousTraitance.montant, 0, "0 € de sous-traitance : vrai, tous les chantiers sont classés");
}

// ── 4. Production inconnue : jamais 0 € ─────────────────────────────────────
{
  const r = separerProductionSousTraiteeV1({ lignes: [
    { chantierId: "A", montant: 300, releveFin: rel("A", "2026-01-09", 0) },
    { chantierId: "S", montant: null, releveFin: rel("S", "2026-01-09", null, MARQUE) },
  ], heuresNosEquipes: 3 });
  egal(r.sousTraitance.montant, null, "sous-traitance inconnue, pas 0 €");
  egal(r.total.montant, null, "total inconnu");
  egal(r.total.montantConnu, 300, "montant connu gardé pour « total incomplet »");
  egal(r.nosEquipes.montant, 300, "nos équipes reste connu (chantier classé)");
  egal(r.eurParHeureNosEquipes, 100, "€ / h équipes reste calculable");
  ok(r.texteDont.includes("dont sous-traitance inconnue"), `texte : ${r.texteDont}`);
  ok(r.texteSousTraitanceChantiers.includes("production inconnue"), "chantier inconnu nommé");
}

// ── 5. Chantier sans relevé de fin : nature inconnue ────────────────────────
{
  const r = separerProductionSousTraiteeV1({ lignes: [
    { chantierId: "A", montant: 300, releveFin: rel("A", "2026-01-09", 0) },
    { chantierId: "X", montant: 50, releveFin: null },
  ], heuresNosEquipes: 3 });
  egal(r.total.montant, 350, "le total reste juste");
  egal(r.nosEquipes.montant, null, "nos équipes inconnu : X peut en faire partie");
  egal(r.sousTraitance.montant, null, "sous-traitance inconnue : X peut en faire partie");
  egal(r.eurParHeureNosEquipes, null, "€ / h équipes inconnu, jamais un ratio faux");
  egal(r.natureInconnue.nbChantiers, 1, "chantier rangé à part");
  ok(r.texteDont.includes("sans relevé"), "impossibilité visible dans le texte");
  const r0 = separerProductionSousTraiteeV1({ lignes: [
    { chantierId: "A", montant: 300, releveFin: rel("A", "2026-01-09", 0) },
    { chantierId: "X", montant: 0, releveFin: null },
  ] });
  egal(r0.nosEquipes.montant, 300, "nature inconnue à 0 € : ne change rien");
  egal(r0.sousTraitance.montant, 0, "et la sous-traitance reste 0 €");
}

// ── 6. Cas limites ──────────────────────────────────────────────────────────
{
  const v = separerProductionSousTraiteeV1({ lignes: [] });
  egal(v.total.montant, 0, "aucune ligne → 0 €");
  egal(v.eurParHeureNosEquipes, null, "sans heures → pas de € / h");
  const h0 = separerProductionSousTraiteeV1({ lignes: [{ chantierId: "A", montant: 10, releveFin: rel("A", "2026-01-09", 0) }], heuresNosEquipes: 0 });
  egal(h0.eurParHeureNosEquipes, null, "0 heure → pas de € / h (jamais une division par zéro)");
  const neg = separerProductionSousTraiteeV1({ lignes: [
    { chantierId: "S", montant: -120.5, releveFin: rel("S", "2026-01-09", 0, MARQUE) },
    { chantierId: "A", montant: 20, releveFin: rel("A", "2026-01-09", 0) },
  ] });
  egal(neg.sousTraitance.montant, -120.5, "correction négative gardée telle quelle");
  egal(neg.total.montant, -100.5, "total avec correction");
  const sansId = separerProductionSousTraiteeV1({ lignes: [{ montant: 99 }, null] });
  egal(sansId.total.nbChantiers, 0, "ligne sans chantier ignorée");
}

// ── 7. Branché sur productionSemaineV1 : aucun recalcul, même total ─────────
{
  // Semaine fictive 2026-W02 (lundi 05/01 → vendredi 09/01), départ = dimanche 04/01.
  const chantiers = [{ id: "A", nom: "Chantier fictif A", statut: "en_cours" }, { id: "S", nom: "Sous-traité fictif S", statut: "en_cours" }];
  const releves = [
    rel("A", "2026-01-02", 1000), rel("A", "2026-01-09", 1850.35),
    rel("S", "2026-01-02", 0), rel("S", "2026-01-07", 5000.1, MARQUE), rel("S", "2026-01-09", 7200.4, MARQUE),
  ];
  const sem = productionSemaineV1({ date: "2026-01-09", releves, chantiers });
  const lignes = joindreRelevesFinV1({ lignes: Object.values(sem.parChantier), releves, dateFin: sem.dateFin });
  egal(lignes.find(l => l.chantierId === "S").releveFin.date_releve, "2026-01-09", "relevé de fin = dernier au plus tard à la fin de semaine");
  const r = separerProductionSousTraiteeV1({ lignes, heuresNosEquipes: 7 });
  egal(r.total.montant, sem.total, "total identique au centime à productionSemaineV1");
  egal(r.sousTraitance.montant, 7200.4, "part sous-traitée = production du chantier marqué");
  egal(r.nosEquipes.montant, 850.35, "nos équipes = total − sous-traitance");
  egal(r.eurParHeureNosEquipes, 121.48, "€ / h nos équipes");
  egal(lignes.find(l => l.chantierId === "A").montant, sem.parChantier.A.montant, "montant par chantier non modifié");
}

// ── 8. Module pur, façade, explication unique ───────────────────────────────
{
  const src = lire("src/Renovation/productionSousTraiteeV1.mjs");
  const code = src.split("\n").filter(l => !l.trim().startsWith("//")).join("\n");
  ok(!/supabase/i.test(code), "aucun accès Supabase");
  ok(!/new Date|Date\.now|performance\.now/.test(code), "aucune horloge");
  ok(!/production_cumulee|productionEntreRelevesV3/.test(code), "aucun recalcul de production dans le module");
  egal(lire("src/Renovation/productionSousTraiteeV1.js").trim().split("\n").pop(), 'export * from "./productionSousTraiteeV1.mjs";', "façade .js");
  ok(EXPLICATION_PRODUCTION_SOUS_TRAITEE.includes("relevé") && EXPLICATION_PRODUCTION_SOUS_TRAITEE.includes("nos équipes")
    && EXPLICATION_PRODUCTION_SOUS_TRAITEE.includes("jamais 0 €"), "explication complète");
  ok((src.match(/EXPLICATION_PRODUCTION_SOUS_TRAITEE =/g) || []).length === 1, "une seule explication définie");
}

// ── 9. Tâche 2a : Validation fin de journée, tuile « Argent produit · semaine » ──
{
  // Exemple issu des tests, données fictives (même semaine fictive que le §7).
  const chantiers = [{ id: "A", nom: "Chantier fictif A", statut: "en_cours" }, { id: "S", nom: "Sous-traité fictif S", statut: "en_cours" }];
  const releves = [
    rel("A", "2026-01-02", 1000), rel("A", "2026-01-09", 1850.35),
    rel("S", "2026-01-02", 0), rel("S", "2026-01-09", 7200.4, MARQUE),
  ];
  const RESUME = { aValider: 0, dontEcarts: 0, valides: 0, heuresValidees: 0, heuresDeclarees: 0, heuresAttendues: 0, nonEnvoyes: [] };
  const tuile = ps => tuilesValidationJournee({ resume: RESUME, productionSemaine: ps, nbValides: 0 }).find(t => t.cle === "production_semaine");
  const sem = productionSemaineV1({ date: "2026-01-09", releves, chantiers });
  const separation = separerProductionSemaineV1({ productionSemaine: sem, releves });
  egal(separation.total.montant, sem.total, "2a : total du module = total de la semaine, au centime");
  egal(separation.sousTraitance.montant, 7200.4, "2a : part sous-traitée");
  egal(separation.nosEquipes.montant, 850.35, "2a : part nos équipes");
  egal(afficherLigneDontV1(separation), true, "2a : chantier sous-traité dans la semaine → ligne affichée");

  const avant = tuile(sem), apres = tuile({ ...sem, separation });
  egal(apres.valeur, avant.valeur, "2a : chiffre principal de la tuile inchangé");
  egal(apres.valeur, fmtEurJour(8050.75), "2a : chiffre principal = total");
  ok(Array.isArray(apres.sous) && apres.sous[0] === avant.sous, "2a : première ligne (bornes de la semaine) inchangée");
  egal(apres.sous[1], separation.texteDont, "2a : ligne « dont » = texte du module, sans recalcul");
  ok(apres.info.includes(EXPLICATION_PRODUCTION_SEMAINE) && apres.info.includes(EXPLICATION_PRODUCTION_SOUS_TRAITEE),
    "2a : info-bulle = explication de la semaine + explication unique de la sous-traitance");
  ok(apres.info.includes("Sous-traité fictif S"), "2a : info-bulle nomme les chantiers sous-traités");

  // Semaine sans chantier sous-traité : 0 € certain → pas de ligne, tuile identique à avant.
  const semInterne = productionSemaineV1({ date: "2026-01-09", releves: releves.filter(r => r.chantier_id === "A"), chantiers });
  const sepInterne = separerProductionSemaineV1({ productionSemaine: semInterne, releves });
  egal(sepInterne.sousTraitance.montant, 0, "2a : sans sous-traité, 0 € (connu)");
  egal(afficherLigneDontV1(sepInterne), false, "2a : sans sous-traité, pas de ligne « dont »");
  assert.deepEqual(tuile({ ...semInterne, separation: sepInterne }), tuile(semInterne)); nb++;

  // Sous-traité à 0 € dans la semaine : ligne affichée, « 0 € » vrai.
  const releves0 = [rel("A", "2026-01-02", 1000), rel("A", "2026-01-09", 1100), rel("S", "2026-01-02", 500), rel("S", "2026-01-08", 500, MARQUE)];
  const sem0 = productionSemaineV1({ date: "2026-01-09", chantiers, releves: releves0 });
  const sep0 = separerProductionSemaineV1({ productionSemaine: sem0, releves: releves0 });
  egal(afficherLigneDontV1(sep0), true, "2a : sous-traité à 0 € → ligne affichée");
  ok(sep0.texteDont.replace(/\u202f|\u00a0/g, " ").includes("dont sous-traitance 0 €"), `2a : 0 € écrit quand c'est vrai : ${sep0.texteDont}`);

  // Production inconnue d'un sous-traité : jamais 0 €, l'inconnu s'écrit.
  const semInc = { ...sem, parChantier: { ...sem.parChantier, S: { ...sem.parChantier.S, montant: null } }, total: null, totalConnu: 850.35, nbInconnus: 1,
    texteInconnus: "1 chantier sans relevé exploitable (hors total)" };
  const sepInc = separerProductionSemaineV1({ productionSemaine: semInc, releves });
  egal(sepInc.sousTraitance.montant, null, "2a : part sous-traitée inconnue, pas 0 €");
  egal(afficherLigneDontV1(sepInc), true, "2a : part inconnue → ligne affichée");
  const tInc = tuile({ ...semInc, separation: sepInc });
  ok(tInc.sous[1].includes("dont sous-traitance inconnue"), `2a : inconnue écrite : ${tInc.sous[1]}`);
  egal(tInc.valeur, tuile(semInc).valeur, "2a : chiffre principal inchangé même avec un inconnu");

  // Chargement / erreur : pas de séparation, jamais un « 0 € » par défaut.
  egal(separerProductionSemaineV1({ productionSemaine: null, releves }), null, "2a : chargement → pas de séparation");
  egal(separerProductionSemaineV1({ productionSemaine: { erreur: true }, releves }), null, "2a : erreur → pas de séparation");
  egal(afficherLigneDontV1(null), false, "2a : pas de séparation → pas de ligne");
  egal(tuile({ erreur: true, separation: separation }).sous, "relevés illisibles : montant inconnu", "2a : erreur → texte d'erreur seul");

  // Branchement dans l'écran (lecture des sources).
  const sansCom = f => lire(f).split("\n").filter(l => !l.trim().startsWith("//")).join("\n");
  const v = sansCom("src/Renovation/Validation.jsx");
  const blocChargement = v.slice(v.indexOf("const chargerProductionSemaine"), v.indexOf("setDonneesSemaine({ date"));
  ok(/const col = "[^"]*\bwarnings\b[^"]*"/.test(blocChargement), "2a : relevés de la semaine chargés avec la colonne warnings");
  ok(/production_cumulee/.test(blocChargement), "2a : mêmes colonnes de production qu'avant");
  const blocMemo = v.slice(v.indexOf("const productionSemaine = useMemo"), v.indexOf("}, [donneesSemaine, chantiers, dateFilter]);"));
  ok(/productionSemaineV1\(\{ date: dateFilter, releves: donneesSemaine\.releves, chantiers, joursTravailles: donneesSemaine\.joursTravailles \}\)/.test(blocMemo),
    "2a : total de la semaine toujours calculé par productionSemaineV1, mêmes paramètres");
  ok(/separerProductionSemaineV1\(\{ productionSemaine: semaine, releves: donneesSemaine\.releves \}\)/.test(blocMemo),
    "2a : la tuile passe par le module productionSousTraiteeV1");
  ok(/\.\.\.semaine/.test(blocMemo), "2a : la semaine (total) est transmise telle quelle");
  ok(/title=\{t\.info \|\| INFOS\[t\.cle\]\}/.test(sansCom("src/Renovation/ValidationJournee.jsx")), "2a : info-bulle de la tuile = explication rendue par le module");
  const acc = sansCom("src/Renovation/accueilValidation.mjs");
  ok(/afficherLigneDontV1/.test(acc) && /sep\.texteDont/.test(acc) && /sep\.explication/.test(acc), "2a : textes de la tuile pris dans le module");
  ok(!/production_cumulee|productionEntreRelevesV3|montantConnu \+|nosEquipes\.montant \+/.test(acc), "2a : aucun recalcul dans la présentation");
}

// ── 10. Affichage : les arrondis à l'euro se recomposent ────────────────────
{
  // Exemple issu des tests, données fictives : 10 590,12 + 13 775,40 = 24 365,52
  // tombait mal (10 590 + 13 775 ≠ 24 366).
  const r = separerProductionSousTraiteeV1({ lignes: [
    { chantierId: "A", montant: 10590.12, releveFin: rel("A", "2026-01-09", 0) },
    { chantierId: "S", montant: 13775.4, releveFin: rel("S", "2026-01-09", 0, MARQUE) },
  ] });
  egal(r.total.montant, 24365.52, "montants au centime inchangés (total)");
  egal(r.nosEquipes.montant, 10590.12, "montants au centime inchangés (nos équipes)");
  const a = arrondisRecomposesV1(r);
  egal(a.total, 24366, "total arrondi");
  egal(a.sousTraitance, 13775, "sous-traitance arrondie");
  egal(a.nosEquipes, 10591, "nos équipes = total arrondi − sous-traitance arrondie");
  egal(a.nosEquipes + a.sousTraitance, Math.round(r.total.montant), "les arrondis affichés se recomposent");
  const txt = r.texteDont.replace(/\u202f|\u00a0/g, " ");
  egal(txt, "dont nos équipes 10 591 € · dont sous-traitance 13 775 €", `texte « dont » recomposé : ${txt}`);
  egal(fmtEurJour(r.total.montant).replace(/\u202f|\u00a0/g, " "), "24 366 €", "chiffre principal de la case = 24 366 €");
  egal(arrondisRecomposesV1({ ...r, sousTraitance: { ...r.sousTraitance, montant: null } }), null, "part inconnue : pas de recomposition, l'inconnu reste écrit");
}

// ── 11. Tâche 2b : Validation fin de journée, sous-traitance du jour ─────────
{
  // Exemple issu des tests, données fictives : A = chantier de nos équipes
  // (compte rendu validé), S = sous-traité, N = sous-traité dont le premier
  // relevé porte déjà de la production (pas de relevé de départ).
  const sp = t => String(t).replace(/\u202f|\u00a0/g, " ");
  const chantiers = [{ id: "A", nom: "Chantier fictif A" }, { id: "S", nom: "Sous-traité fictif S" }, { id: "N", nom: "Sous-traité fictif N" }];
  const releves = [
    rel("A", "2026-01-07", 1000), rel("A", "2026-01-08", 1250.4),
    rel("S", "2026-01-06", 0), rel("S", "2026-01-07", 4000, MARQUE), rel("S", "2026-01-08", 6716.2, MARQUE),
    rel("N", "2026-01-08", 655.2, MARQUE),
  ];
  const rapportsValides = [{ chantier_id: "A", valide_le: null }];
  const RESUME = { aValider: 0, dontEcarts: 0, valides: 1, heuresValidees: 8, heuresDeclarees: 8, heuresAttendues: 8, nonEnvoyes: [] };
  const pj = productionJourneeV1({ date: "2026-01-08", releves, rapportsValides });
  const tuiles = stj => tuilesValidationJournee({ resume: RESUME, productionJour: pj, sousTraitanceJour: stj, nbValides: 1 });
  const caseJour = stj => tuiles(stj).find(t => t.cle === "production_jour");
  const caseST = stj => tuiles(stj).find(t => t.cle === "sous_traitance_jour");

  // Jour où S avance et N n'a pas de relevé de départ.
  const j8 = sousTraitanceJourneeV1({ date: "2026-01-08", releves, chantiers });
  egal(j8.afficher, true, "2b : un sous-traité a avancé → case affichée");
  egal(j8.nbChantiers, 2, "2b : S et N concernés");
  egal(j8.chantiers.find(c => c.chantierId === "S").montant, 2716.2, "2b : montant du jour = relevé du jour − relevé d'avant");
  egal(j8.chantiers.find(c => c.chantierId === "S").montant, productionJourneeV1({ date: "2026-01-08", releves, rapportsValides: [{ chantier_id: "S" }] }).parChantier.S.montant,
    "2b : même calcul que productionJourneeV1 (même service)");
  egal(j8.chantiers.find(c => c.chantierId === "N").montant, null, "2b : pas de relevé de départ → montant inconnu, jamais 0 €");
  egal(j8.chantiers.find(c => c.chantierId === "N").texte, "pas de relevé de départ", "2b : la raison est écrite");
  egal(j8.montant, null, "2b : total du jour inconnu tant qu'un chantier est inconnu");
  egal(j8.montantConnu, 2716.2, "2b : montant connu gardé");
  const c8 = caseST(j8);
  egal(c8.libelle, "Sous-traitance du jour", "2b : libellé de la case");
  egal(sp(c8.valeur), "2 716 € *", "2b : total incomplet signalé par *");
  ok(sp(c8.sous[0]).includes("Sous-traité fictif N pas de relevé de départ") && sp(c8.sous[0]).includes("Sous-traité fictif S 2 716 €"), `2b : chantiers listés : ${c8.sous[0]}`);
  ok(/total incomplet/.test(c8.sous[1]), "2b : total incomplet expliqué");
  ok(c8.info.includes(EXPLICATION_PRODUCTION_SOUS_TRAITEE) && c8.info.includes(EXPLICATION_SOUS_TRAITANCE_JOUR), "2b : explication unique en info-bulle");

  // Chiffre du jour de nos équipes : identique au centime, avec ou sans la case.
  assert.deepEqual(caseJour(j8), caseJour(null)); nb++;
  egal(pj.total, 250.4, "2b : argent produit du jour = nos équipes seulement (S et N n'y entrent pas)");
  const ordre = tuiles(j8).map(t => t.cle);
  egal(ordre.indexOf("sous_traitance_jour"), ordre.indexOf("production_jour") + 1, "2b : la case est à côté de l'argent produit du jour");
  assert.deepEqual(tuiles(j8).filter(t => t.cle !== "sous_traitance_jour"), tuiles(null)); nb++;

  // Jour où S avance seul : montant connu.
  const j7 = sousTraitanceJourneeV1({ date: "2026-01-07", releves, chantiers });
  egal(j7.montant, 4000, "2b : jour connu");
  egal(sp(caseST(j7).valeur), "4 000 €", "2b : montant affiché");

  // Seul N, inconnu : « inconnue », jamais 0 €.
  const jN = sousTraitanceJourneeV1({ date: "2026-01-08", releves: releves.filter(r => r.chantier_id === "N"), chantiers });
  egal(jN.texteValeur, "inconnue", "2b : part inconnue écrite « inconnue »");
  ok(!/0 €/.test(caseST(jN).valeur), "2b : jamais 0 € pour un inconnu");

  // Journée sans avancement sous-traité : pas de case (relevé sous-traité à 0 €, ou aucun relevé).
  const r0 = [...releves, rel("S", "2026-01-09", 6716.2, MARQUE), rel("A", "2026-01-09", 1300)];
  egal(sousTraitanceJourneeV1({ date: "2026-01-09", releves: r0, chantiers }).afficher, false, "2b : sous-traité sans avancement → pas de case");
  egal(sousTraitanceJourneeV1({ date: "2026-01-05", releves, chantiers }).afficher, false, "2b : aucun relevé sous-traité → pas de case");
  egal(caseST(sousTraitanceJourneeV1({ date: "2026-01-05", releves, chantiers })), undefined, "2b : case absente");
  // Relevé du jour sans marque : nos équipes, pas de case (critère = marque du relevé).
  egal(sousTraitanceJourneeV1({ date: "2026-01-08", releves: releves.map(r => ({ ...r, warnings: [] })), chantiers }).afficher, false, "2b : sans marque → pas sous-traité");

  // Relevés illisibles : « inconnue », la case reste (jamais absente comme un 0 €) ; chargement : pas de case.
  const jErr = sousTraitanceJourneeV1({ date: "2026-01-08", releves: null, chantiers });
  egal(jErr.afficher, true, "2b : relevés illisibles → case affichée");
  egal(caseST(jErr).valeur, "inconnue", "2b : relevés illisibles → « inconnue »");
  egal(caseST(null), undefined, "2b : chargement → pas de case");

  // Branchement (lecture des sources).
  const sansCom = f => lire(f).split("\n").filter(l => !l.trim().startsWith("//")).join("\n");
  const v = sansCom("src/Renovation/Validation.jsx");
  const memo = v.slice(v.indexOf("const sousTraitanceJour = useMemo"), v.indexOf("}, [donneesSemaine, chantiers, dateFilter]);", v.indexOf("const sousTraitanceJour = useMemo")));
  ok(/sousTraitanceJourneeV1\(\{ date: dateFilter, releves: donneesSemaine\.releves, chantiers \}\)/.test(memo), "2b : relevés déjà chargés (avec warnings) passés au module");
  ok(/sousTraitanceJour=\{sousTraitanceJour\}/.test(v), "2b : transmis à l'écran");
  const pjMemo = v.slice(v.indexOf("const productionJour = useMemo"), v.indexOf("}, [relevesProduction, rapports, dateFilter]);"));
  ok(/productionJourneeV1\(\{ date: dateFilter, releves: relevesProduction\.lignes, rapportsValides: rapports\.filter\(r => r\.statut === "valide"\) \}\)/.test(pjMemo),
    "2b : argent produit du jour inchangé (mêmes paramètres)");
  ok(/tuilesValidationJournee\(\{ resume, productionJour, productionSemaine, sousTraitanceJour, nbValides: valides\.length \}\)/.test(sansCom("src/Renovation/ValidationJournee.jsx")), "2b : case branchée dans le bandeau");
  const acc = sansCom("src/Renovation/accueilValidation.mjs");
  ok(/stj\.texteValeur/.test(acc) && /stj\.explication/.test(acc) && /stj\.texteChantiers/.test(acc), "2b : textes de la case pris dans le module");
}

console.log(`OK — production sous-traitée à part : ${nb} contrôles (exemple issu des tests, données fictives).`);
