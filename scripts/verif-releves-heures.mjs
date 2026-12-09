#!/usr/bin/env node
// Vérifie le module pur src/Renovation/relevesHeures.mjs (relevés individuels
// des heures — tâche 1 du projet docs/projets/releves-heures.md) :
//   - calendrier des horaires collectifs (4 périodes successives) ;
//   - alternance 5 jours / 4 jours : configurée, déduite d'un vendredi pointé,
//     sinon « non déterminée » (jamais inventée, durée inconnue et non 0) ;
//   - semaine à cheval sur deux mois (semaine complète ET part du mois) ;
//   - drapeaux : compte rendu en attente, sans heures, heures sans compte
//     rendu, jour hors horaire collectif, jour férié ;
//   - alertes légales 10 h / jour et 48 h / semaine ;
//   - total = somme des pointages (sumHeures, même chiffre que la page
//     « Heures des salariés ») ;
//   - HTML : mention « horaire collectif », aucune zone de signature, pied de page, aucun
//     horaire de référence présenté comme pointé.
//
// Exemples issus des tests, données fictives : ouvriers, dates et heures sont
// inventés. Aucune base, aucun réseau.
//   node scripts/verif-releves-heures.mjs
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CALENDRIER_HORAIRES, ALTERNANCE_CONFIRMEE, REGIMES, MENTION_HORAIRE_REFERENCE,
  horaireReference, regimeSemaine, construireReleve, htmlReleveHeures, nomFichierReleve,
  semaineIso, joursFeriesFrance, dateRapportIso, lundiDe, echapperHtml,
  ouvriersDuMois, nomZipReleves, NOM_COMPLET_INDISPONIBLE, ENTREPRISE_RELEVES, ligneEntreprise,
} from "../src/Renovation/relevesHeures.mjs";
import { sumHeures } from "../src/chantierFinance.mjs";
import { PIED_GAUCHE } from "../src/Renovation/charteDocProfero.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
let n = 0;
function test(nom, fn) { fn(); n++; console.log("ok -", nom); }
const duree = (iso, opts) => horaireReference(iso, opts).horaire?.duree ?? null;

// ── Calendrier ───────────────────────────────────────────────────────────────
test("calendrier : 4 périodes contiguës, sans trou ni chevauchement", () => {
  assert.equal(CALENDRIER_HORAIRES.length, 4);
  assert.equal(CALENDRIER_HORAIRES[0].du, null);
  assert.equal(CALENDRIER_HORAIRES[3].au, null);
  assert.deepEqual(CALENDRIER_HORAIRES.slice(1).map((p) => p.du), ["2026-08-31", "2026-10-05", "2026-10-19"]);
  assert.deepEqual(CALENDRIER_HORAIRES.slice(0, 3).map((p) => p.au), ["2026-08-30", "2026-10-04", "2026-10-18"]);
});

test("jusqu'au 30/08 : lun-mer 7h30-12h / 12h30-18h (10 h), jeu 12h30-17h (9 h), vendredi non travaillé", () => {
  const lun = horaireReference("2026-08-24").horaire;
  assert.deepEqual([lun.debut, lun.pause.debut, lun.pause.fin, lun.fin, lun.duree], ["07:30", "12:00", "12:30", "18:00", 10]);
  assert.equal(duree("2026-08-27"), 9);
  assert.equal(horaireReference("2026-08-28").jourTravaille, false);
});

test("31/08 – 04/10 : parité inconnue (semaines non confirmées) → « alternance non déterminée », durée inconnue (pas 0)", () => {
  const r = horaireReference("2026-09-08");
  assert.equal(r.regime, REGIMES.INDETERMINE);
  assert.equal(r.jourTravaille, null);
  assert.equal(r.horaire, null);
  assert.equal(horaireReference("2026-09-12").jourTravaille, false, "samedi reste non travaillé");
});

test("31/08 – 04/10 : un vendredi pointé fait de la semaine une semaine de 5 jours (8 h lun-jeu, 7 h ven)", () => {
  const opts = { vendrediTravaille: true };
  assert.equal(regimeSemaine("2026-09-07", opts).source, "déduite du vendredi pointé");
  assert.equal(duree("2026-09-07", opts), 8);
  assert.equal(duree("2026-09-11", opts), 7);
  assert.equal(horaireReference("2026-09-11", opts).horaire.fin, "15:30");
});

test("31/08 – 04/10 : semaine de 4 jours configurée → 10/10/10/9, vendredi non travaillé", () => {
  const alternance = { "2026-09-14": REGIMES.QUATRE_JOURS };
  assert.deepEqual(["2026-09-14", "2026-09-15", "2026-09-16", "2026-09-17"].map((d) => duree(d, { alternance })), [10, 10, 10, 9]);
  assert.equal(horaireReference("2026-09-18", { alternance }).jourTravaille, false);
});

test("correction de François du 09/12 : 43 h / 35 h seulement à partir du 05/10 ; 21/09 et 28/09 en première alternance", () => {
  // Semaine du 21/09 (4 jours) : 10/10/10/9 ; semaine du 28/09 (5 jours) : 8 h lun-jeu, 7 h ven.
  assert.deepEqual(["2026-09-21", "2026-09-22", "2026-09-23", "2026-09-24"].map((d) => duree(d)), [10, 10, 10, 9]);
  assert.equal(horaireReference("2026-09-25").jourTravaille, false);
  assert.equal(duree("2026-10-01"), 8);
  assert.equal(duree("2026-10-02"), 7);
  assert.equal(horaireReference("2026-10-02").horaire.fin, "15:30");
  assert.equal(horaireReference("2026-10-01").horaire.pause.fin, "13:00");
});

test("05/10 – 18/10 : alternance confirmée passée en paramètre (5 j = 28/09 et 12/10 ; 4 j = 21/09 et 05/10)", () => {
  assert.deepEqual(ALTERNANCE_CONFIRMEE, { "2026-09-21": "4j", "2026-09-28": "5j", "2026-10-05": "4j", "2026-10-12": "5j" });
  const sem = (l) => [0, 1, 2, 3, 4].map((k) => duree(`2026-${l.slice(0, 2)}-${String(Number(l.slice(3)) + k).padStart(2, "0")}`) ?? 0)
    .reduce((s, x) => s + x, 0);
  assert.equal(sem("10-12"), 43);
  assert.equal(sem("10-05"), 35);
  assert.equal(horaireReference("2026-10-16").horaire.fin, "16:15");
  assert.equal(horaireReference("2026-10-09").jourTravaille, false);
  // Sans configuration, la même semaine redevient non déterminée : rien n'est codé en dur.
  assert.equal(horaireReference("2026-10-13", { alternance: {} }).regime, REGIMES.INDETERMINE);
});

test("depuis le 19/10 : lun-jeu 7h30-12h / 12h45-18h = 9h45, 39 h, vendredi non travaillé", () => {
  const h = horaireReference("2026-11-05").horaire;
  assert.deepEqual([h.debut, h.pause.debut, h.pause.fin, h.fin, h.duree], ["07:30", "12:00", "12:45", "18:00", 9.75]);
  assert.equal(horaireReference("2026-11-06").jourTravaille, false);
});

test("semaines ISO, fériés, dates de compte rendu", () => {
  assert.deepEqual(semaineIso("2026-10-01"), { annee: 2026, semaine: 40 });
  assert.deepEqual(semaineIso("2027-01-01"), { annee: 2026, semaine: 53 });
  assert.equal(lundiDe("2026-11-01"), "2026-10-26");
  const f = joursFeriesFrance(2026);
  assert.equal(f["2026-04-06"], "Lundi de Pâques");
  assert.equal(f["2026-11-11"], "Armistice 1918");
  assert.equal(dateRapportIso("05/11/2026"), "2026-11-05");
  assert.equal(dateRapportIso("2026-11-05"), "2026-11-05");
});

// ── Relevé mensuel (exemple issu des tests, données fictives) ───────────────
const P = (date, heures, extra = {}) => ({ ouvrier: "Ouvrier Test", date, heures, type_pointage: "tache", ...extra });
const R = (date, statut = "valide") => ({ ouvrier: "Ouvrier Test", date_rapport: date.split("-").reverse().join("/"), statut });
const pointages = [
  // Semaine à cheval sur octobre et novembre : 26/10 → 01/11.
  P("2026-10-26", 9.75), P("2026-10-27", 9), P("2026-10-27", 0.75, { type_pointage: "indirect", motif_indirect: "Trajet" }),
  P("2026-10-28", 9.75), P("2026-10-29", 9.75),
  P("2026-10-30", 7),                      // vendredi d'une semaine de 4 jours, sans compte rendu
  P("2026-10-31", 3.5),                    // samedi
  // Semaine du 02/11 : 9h45 × 4 + 10h30 le jeudi → alertes 10 h et 48 h (avec le samedi).
  P("2026-11-02", 9.75), P("2026-11-03", 9.75), P("2026-11-04", 9.75), P("2026-11-05", 10.5), P("2026-11-07", 9),
  P("2026-11-11", 9.75),                   // férié travaillé
  P("2026-11-30", 9.75),                   // semaine à cheval novembre / décembre
  P("2026-12-01", 9.75),
  { ouvrier: "Autre Ouvrier", date: "2026-11-02", heures: 9.75, type_pointage: "tache" },
];
const rapports = [
  R("2026-10-26"), R("2026-10-27"), R("2026-10-28"), R("2026-10-29"), R("2026-10-31"),
  R("2026-11-02"), R("2026-11-03"), R("2026-11-04"), R("2026-11-05"), R("2026-11-07"), R("2026-11-11"),
  R("2026-11-12"),                          // compte rendu validé sans heures
  R("2026-11-16", "en_attente"),            // en attente : pas encore de pointage
  R("2026-11-30"), R("2026-12-01"),
];
const nov = construireReleve({ ouvrier: "ouvrier test ", nomComplet: "Ouvrier TEST", mois: "2026-11", pointages, rapports });
const oct = construireReleve({ ouvrier: "Ouvrier Test", mois: "2026-10", pointages, rapports });

test("total du mois = sumHeures des pointages du mois de l'ouvrier (même chiffre que « Heures des salariés »)", () => {
  const attendu = sumHeures(pointages.filter((p) => p.ouvrier === "Ouvrier Test" && p.date.startsWith("2026-11")));
  assert.equal(nov.totalMois, Math.round(attendu * 100) / 100);
  assert.equal(nov.totalMois, 68.25);
  assert.equal(oct.totalMois, 49.5);
  assert.equal(oct.totalTrajetMois, 0.75);
});

test("une ligne par jour travaillé ou avec compte rendu, avec horaire de référence et écart", () => {
  assert.deepEqual(nov.lignes.map((d) => d.date), ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-07", "2026-11-11", "2026-11-12", "2026-11-16", "2026-11-30"]);
  const jeu = nov.lignes.find((d) => d.date === "2026-11-05");
  assert.equal(jeu.dureeReference, 9.75);
  assert.equal(jeu.ecart, 0.75);
  assert.equal(nov.joursTravailles, 7);
});

test("semaine à cheval sur deux mois : semaine complète ET part du mois", () => {
  const s44o = oct.semaines.find((s) => s.lundi === "2026-10-26");
  const s44n = nov.semaines.find((s) => s.lundi === "2026-10-26");
  assert.equal(s44o.heuresSemaine, 49.5);
  assert.equal(s44o.heuresMois, 49.5);
  assert.equal(s44n.heuresSemaine, 49.5);
  assert.equal(s44n.heuresMois, 0);
  const s49 = nov.semaines.find((s) => s.lundi === "2026-11-30");
  assert.equal(s49.heuresSemaine, 19.5);
  assert.equal(s49.heuresMois, 9.75);
  assert.equal(s49.complete, false);
  assert.equal(nov.semaines.find((s) => s.lundi === "2026-11-09").complete, true);
});

test("drapeaux : en attente, sans heures, heures sans compte rendu, hors horaire ; férié en information", () => {
  assert.deepEqual(nov.drapeaux.cr_en_attente, ["2026-11-16"]);
  assert.deepEqual(nov.drapeaux.cr_sans_heures, ["2026-11-12", "2026-11-16"]);
  assert.deepEqual(oct.drapeaux.heures_sans_cr, ["2026-10-30"]);
  assert.deepEqual(oct.drapeaux.hors_horaire, ["2026-10-30", "2026-10-31"]);
  assert.deepEqual(nov.drapeaux.hors_horaire, ["2026-11-07"]);
  assert.deepEqual(nov.feriesTravailles, ["2026-11-11"], "férié travaillé : information");
  assert.ok(!("ferie" in nov.drapeaux), "le férié travaillé n'est pas une anomalie");
  assert.deepEqual(nov.lignes.find((d) => d.date === "2026-11-11").drapeaux, []);
});

test("alertes légales : plus de 10 h dans la journée, plus de 48 h dans la semaine", () => {
  assert.deepEqual(nov.alertes.plusDe10h, ["2026-11-05"]);
  assert.deepEqual(nov.alertes.plusDe48h, ["2026-10-26", "2026-11-02"], "la semaine du 26/10 touche novembre (dimanche 01/11) : contrôlée en entier");
  assert.deepEqual(oct.alertes.plusDe48h, ["2026-10-26"]);
  assert.ok(nov.lignes.find((d) => d.date === "2026-11-05").drapeaux.includes("plus_de_10h"));
});

test("jours de l'horaire collectif sans heure ni compte rendu : listés, jamais présentés comme travaillés", () => {
  assert.ok(nov.joursReferenceSansHeures.includes("2026-11-09"));
  assert.ok(!nov.joursReferenceSansHeures.includes("2026-11-06"), "vendredi hors horaire");
});

test("semaine à alternance non déterminée : durée de semaine inconnue, drapeau sur la ligne", () => {
  const sep = construireReleve({ ouvrier: "Ouvrier Test", mois: "2026-09", pointages: [P("2026-09-08", 8)], rapports: [R("2026-09-08")] });
  const l = sep.lignes[0];
  assert.equal(l.dureeReference, null);
  assert.equal(l.ecart, null);
  assert.ok(l.drapeaux.includes("alternance_indeterminee"));
  assert.equal(sep.semaines.find((s) => s.lundi === "2026-09-07").referenceSemaine, null);
});

// ── HTML ────────────────────────────────────────────────────────────────────
const html = htmlReleveHeures(nov, { editeLe: "01/12/2026" });
test("HTML : mention « horaire collectif » exacte, en-tête, pas de signatures, pied de page", () => {
  assert.equal(MENTION_HORAIRE_REFERENCE, "Horaires de début et de fin, et pauses : horaire collectif applicable à l'ensemble des salariés de l'entreprise sur la période. Heures effectuées : relevé quotidien des heures de travail (comptes rendus journaliers validés, temps de trajet compris).");
  assert.ok(html.includes(MENTION_HORAIRE_REFERENCE));
  assert.ok(html.includes("Ouvrier TEST"));
  assert.ok(html.includes("novembre 2026"));
  assert.ok(html.includes("PROFERO RENOVATION REHABILITATION"));
  assert.ok(!/signature/i.test(html), "aucune zone de signature (décision de François du 09/12/2026)");
  assert.ok(!html.includes("Le salarié") && !html.includes("L'employeur"));
  assert.ok(html.includes(echapperHtml(PIED_GAUCHE)));
  assert.ok(html.includes("Récapitulatif hebdomadaire"));
  assert.ok(html.includes("68h15"));
  assert.ok(html.includes("Plus de 48 h"));
  assert.ok(html.includes("Jour férié travaillé (Armistice 1918) — information"));
  assert.ok(html.includes("Employeur : PROFERO RENOVATION REHABILITATION — SAS — Siège : Rue Paul Langevin, 49240 Avrillé — SIRET 921 024 584 00028 — RCS Angers"));
  assert.ok(!/\b12,? rue Paul Langevin/i.test(html), "numéro de rue non confirmé : absent");
});

test("HTML : aucun horaire présenté comme pointé (en-têtes « horaire collectif »)", () => {
  assert.ok(!/heure d[e']\s*(arrivée|départ)/i.test(html));
  assert.ok(!/pointé[es]* (à|de) \d/i.test(html));
  assert.match(html, /Horaire collectif<br>début – fin/);
  assert.match(html, /Pause<br>\(horaire collectif\)/);
  assert.ok(!/référence|pointé|relevé individuel des horaires|heure d'arrivée/i.test(html.replace(/RELEV[ÉE] INDIVIDUEL DES HEURES/gi, "")), "aucun mot laissant croire à des horaires pointés");
  const sep = construireReleve({ ouvrier: "Ouvrier Test", mois: "2026-09", pointages: [P("2026-09-08", 8)], rapports: [R("2026-09-08")] });
  assert.ok(htmlReleveHeures(sep).includes("alternance non déterminée"));
});

test("nom de fichier : releve-AAAA-MM-<ouvrier>.pdf", () => {
  assert.equal(nomFichierReleve("2026-11", "Venceslas"), "releve-2026-11-venceslas.pdf");
  assert.equal(nomFichierReleve("2026-10", "Jérôme Dupont"), "releve-2026-10-jerome-dupont.pdf");
});

test("module pur : aucun accès Supabase, aucune horloge ; façade .js", () => {
  const src = readFileSync(join(racine, "src/Renovation/relevesHeures.mjs"), "utf8").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
  assert.ok(!/supabase/i.test(src));
  assert.ok(!/Date\.now|new Date\(\)/.test(src));
  assert.equal(readFileSync(join(racine, "src/Renovation/relevesHeures.js"), "utf8").includes('export * from "./relevesHeures.mjs"'), true);
});

// ── Tâches 2 et 2b : onglet « Relevés » de « Heures des salariés » ────────────
test("ouvriers du mois : nom complet lu, sinon prénom + « nom complet non disponible »", () => {
  const liste = ouvriersDuMois({
    mois: "2026-11",
    pointages: [P("2026-11-02", 8), { ouvrier: "Autre", date: "2026-10-30", heures: 8 }],
    rapports: [{ ouvrier: "Sans Fiche", date_rapport: "05/11/2026", statut: "valide" }],
    noms: [{ nom: "Ouvrier TEST", prenom_planning: "ouvrier test" }],
  });
  assert.deepEqual(liste.map((o) => o.nomComplet), ["Ouvrier TEST", `Sans Fiche (${NOM_COMPLET_INDISPONIBLE})`]);
  assert.equal(ouvriersDuMois({ mois: "2026-11", pointages: [P("2026-11-02", 8)], noms: null })[0].nomConnu, false);
  assert.equal(nomZipReleves("2026-11"), "releves-heures-2026-11.zip");
});

test("employeur : une seule configuration (SIRET du siège confirmé par François le 09/12/2026)", () => {
  assert.equal(ligneEntreprise(), "PROFERO RENOVATION REHABILITATION — SAS — Siège : Rue Paul Langevin, 49240 Avrillé — SIRET 921 024 584 00028 — RCS Angers");
  assert.equal(ENTREPRISE_RELEVES.siret, "921 024 584 00028");
});

test("onglet « Relevés » de « Heures des salariés » (tâche 2b) : plus de page autonome ; lecture seule ; mêmes briques que l'appli", () => {
  // Demande de François du 09/12/2026 : les relevés sont un onglet de la page
  // « Heures des salariés » ; la page « Relevés d'heures » n'existe plus.
  const acc = readFileSync(join(racine, "src/access.js"), "utf8");
  assert.ok(!acc.includes("releves-heures"), "access.js : plus d'enregistrement ni de défaut par rôle");
  const app = readFileSync(join(racine, "src/App.jsx"), "utf8");
  assert.ok(!app.includes("releves-heures") && !app.includes("PageRelevesHeures"), "App.jsx : plus de route");
  const nav = readFileSync(join(racine, "src/Renovation/Navigation.jsx"), "utf8");
  assert.ok(!nav.includes("releves-heures"), "Navigation.jsx : plus d'entrée de menu");
  const aide = readFileSync(join(racine, "src/Renovation/PageAide.jsx"), "utf8");
  assert.ok(!aide.includes('"releves-heures"'), "PageAide.jsx : plus d'aide de page autonome");
  assert.match(aide, /Onglet « Relevés »/, "aide déplacée dans « Heures des salariés »");
  assert.ok(!existsSync(join(racine, "src/Renovation/PageRelevesHeures.jsx")), "ancienne page supprimée");
  const hs = readFileSync(join(racine, "src/Renovation/HeuresSalaries.jsx"), "utf8");
  assert.match(hs, /lazy\(\(\) => import\("\.\/OngletRelevesHeures"\)\)/);
  assert.match(hs, /\{ id: "releves", label: "Relevés", icon: FileText \}/);
  assert.match(hs, /<OngletRelevesHeures T=\{T\} \/>/);
  // Les trois vues existantes restent là.
  for (const v of ['{ id: "jour", label: "Jour", icon: Clock }', '{ id: "semaine", label: "Semaine", icon: CalendarDays }', '{ id: "mois", label: "Mois", icon: Calendar }']) assert.ok(hs.includes(v), v);
  const page = readFileSync(join(racine, "src/Renovation/OngletRelevesHeures.jsx"), "utf8");
  assert.ok(!/MobileHero/.test(page), "onglet intégrable : pas d'en-tête de page propre");
  assert.match(page, /import \{ chargerDonneesReleves \} from "\.\/relevesHeuresDonnees\.js"/);
  assert.match(page, /import \{ rendrePdfBlob \} from "\.\/securitePdfRendu\.js"/);
  assert.match(page, /import \{ zipStocke \} from "\.\/securiteDossierControle\.js"/);
  assert.ok(!/signature/i.test(page));
  const don = readFileSync(join(racine, "src/Renovation/relevesHeuresDonnees.js"), "utf8");
  assert.match(don, /import \{ fetchPointages \} from "\.\.\/pointages"/);
  assert.match(don, /rpc\("noms_ouvriers_releves"\)/);
  assert.ok(!/\.(insert|update|upsert|delete)\(/.test(don), "aucune écriture");
  const mig = readFileSync(join(racine, "supabase/migrations/20261209121141_noms_ouvriers_releves.sql"), "utf8");
  assert.match(mig, /security definer\s+set search_path = ''/);
  assert.match(mig, /est_collaborateur_actif\(\)/);
  assert.match(mig, /mon_role\(\) in \('admin', 'comptable'\)/);
  assert.match(mig, /revoke all on function public\.noms_ouvriers_releves\(\) from public, anon;/);
  assert.ok(!/invest_dossier_etapes|insert|update |delete /i.test(mig.replace(/--.*$/gm, "")), "lecture seule, jamais invest_dossier_etapes");
  const jm = readFileSync(join(racine, "src/Renovation/journalMaj.js"), "utf8");
  assert.ok(!jm.includes('id: "releves-heures"'), "journal : plus de lien vers la page autonome");
  assert.match(jm, /titre: "Relevés d'heures : ils sont maintenant un onglet de la page « Heures des salariés »"/);
});

console.log(`\n${n} vérifications réussies (exemples issus des tests, données fictives).`);
