// Vérification : argent produit dans la journée (comptes rendus validés de la
// page « Validation fin de journée »). Exemple issu des tests, données
// fictives : chantiers « C1 » à « C6 », jour 2026-11-30.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { productionJourneeV1, fmtEurJour, EXPLICATION_PRODUCTION_JOUR, productionSemaineV1, joursWeekEndSemaineV1 } from "../src/Renovation/productionJourneeV1.mjs";
import { syntheseChantiersV3, indexerRelevesV3, bornesComparaisonV3, periodeSemaineV3 } from "../src/Renovation/bilanPeriodeV3.mjs";

let nbOk = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); nbOk++; };
const ok = (v, m) => { assert.ok(v, m); nbOk++; };

const J = "2026-11-30";
const rel = (chantier_id, date_releve, production_cumulee, calcule_le = `${date_releve}T19:00:00Z`) =>
  ({ chantier_id, date_releve, production_cumulee, calcule_le });
const releves = [
  rel("C1", "2026-11-20", 1000), rel("C1", "2026-11-26", 1500), rel("C1", J, 1772),   // +272 (relevé d'avant = le dernier, pas la veille)
  rel("C2", "2026-11-26", 800), rel("C2", J, 800),                                    // 0 € : travail sans prix
  rel("C3", "2026-11-26", 500),                                                       // pas de relevé ce jour
  rel("C4", "2026-11-26", 200), rel("C4", J, 400, `${J}T10:00:00Z`),                  // relevé plus ancien que la validation
  rel("C5", J, 63921),                                                                // premier relevé (chantier repris)
  rel("C6", "2026-11-26", 3000), rel("C6", J, 2900),                                  // correction à la baisse
];
const valides = [
  { chantier_id: "C1", valide_le: `${J}T17:00:00Z` }, { chantier_id: "C1", valide_le: `${J}T17:30:00Z` },
  { chantier_id: "C2", valide_le: `${J}T17:00:00Z` },
  { chantier_id: "C6", valide_le: `${J}T17:00:00Z` },
];

// ── Tout connu ──────────────────────────────────────────────────────────────
const a = productionJourneeV1({ date: J, releves, rapportsValides: valides });
eq(a.parChantier.C1.montant, 272, "relevé du jour − dernier relevé avant le jour");
eq(a.parChantier.C1.nbComptesRendus, 2, "deux comptes rendus sur le même chantier : montant du chantier, compté une fois");
eq(a.parChantier.C2.montant, 0, "aucun avancement chiffré : 0 € réel, relevé présent");
eq(a.parChantier.C6.montant, -100, "correction à la baisse : montant négatif affiché tel quel");
eq(a.total, 172, "total = somme des chantiers, chaque chantier une seule fois");
eq(a.nbChantiers, 3, "3 chantiers");
ok(/172 € produits/.test(a.texteTotal), "texte du total");

// ── Impossibilités visibles, jamais 0 € ─────────────────────────────────────
const b = productionJourneeV1({ date: J, releves, rapportsValides: [
  ...valides, { chantier_id: "C3", valide_le: `${J}T17:00:00Z` }, { chantier_id: "C4", valide_le: `${J}T17:00:00Z` },
  { chantier_id: "C5", valide_le: `${J}T17:00:00Z` }] });
eq(b.parChantier.C3.etat, "pas_de_releve", "pas de relevé ce jour-là");
eq(b.parChantier.C3.montant, null, "pas de relevé : montant inconnu, pas 0");
eq(b.parChantier.C3.texte, "relevé pas encore calculé", "pas de relevé : dit en clair");
eq(b.parChantier.C4.etat, "calcul_en_cours", "relevé calculé avant la dernière validation : calcul en cours");
eq(b.parChantier.C5.etat, "sans_depart", "premier relevé : pas de relevé de départ (pas 63 921 €)");
eq(b.total, null, "un chantier inconnu : pas de total présenté comme complet");
eq(b.totalConnu, 172, "partie connue gardée à part");
eq(b.nbInconnus, 3, "3 chantiers inconnus");
ok(/total incomplet/.test(b.texteTotal), "total incomplet signalé en clair");
const c = productionJourneeV1({ date: J, releves, rapportsValides: [{ chantier_id: "C3" }] });
eq(c.texteTotal, "argent produit : relevé pas encore disponible", "tout inconnu : aucun montant affiché");
eq(productionJourneeV1({ date: J, releves, rapportsValides: [] }).texteTotal, "", "aucun compte rendu validé : rien");
eq(productionJourneeV1({ date: J, releves: [rel("C1", "2026-11-26", 10), rel("C1", J, null)], rapportsValides: [{ chantier_id: "C1" }] }).parChantier.C1.etat,
  "production_inconnue", "colonne vide dans le relevé : inconnue");


// ── Total de la semaine = Production de la période du Bilan semaine ────────
// Exemple issu des tests, données fictives : semaine 2026-W48 (lundi 23/11).
const rs = (chantier_id, date_releve, production_cumulee) => ({ chantier_id, date_releve, avancement: 50, production_cumulee });
const relSem = [
  rs("S1", "2026-11-18", 1000), rs("S1", "2026-11-20", 1200), rs("S1", "2026-11-24", 1500), rs("S1", "2026-11-26", 2000),
  rs("S2", "2026-11-19", 700), rs("S2", "2026-11-25", 650),                          // correction à la baisse
  rs("S3", "2026-11-10", 400),                                                        // n'a pas bougé : hors semaine
  rs("DEP", "2026-11-24", 50),                                                         // DÉPOT : jamais repris
  { chantier_id: "S4", date_releve: "2026-11-24", avancement: null, production_cumulee: 10 }, // relevé inexploitable
];
const chSem = [{ id: "S1", nom: "Chantier S1" }, { id: "S2", nom: "Chantier S2" }, { id: "S3", nom: "Chantier S3" }, { id: "DEP", nom: "DÉPOT" }];
const sCompl = productionSemaineV1({ date: "2026-11-27", releves: relSem, chantiers: chSem });
eq([sCompl.dateDepart, sCompl.dateFin, sCompl.complete], ["2026-11-20", "2026-11-27", true], "semaine complète : du vendredi précédent au vendredi, comme le Bilan");
eq(sCompl.parChantier.S1.montant, 800, "S1 : relevé du vendredi (au plus tard) − relevé du vendredi précédent");
eq(sCompl.parChantier.S2.montant, -50, "S2 : baisse comptée");
ok(!sCompl.parChantier.S3 && !sCompl.parChantier.DEP, "chantier immobile et DÉPOT hors total");
eq(sCompl.total, 750, "total de la semaine");
// Même chiffre que le Bilan : syntheseChantiersV3 sur les mêmes relevés et bornes.
const periodeW48 = periodeSemaineV3("2026-W48");
const synth = syntheseChantiersV3({ releves: indexerRelevesV3(relSem), chantiers: [{ id: "S1", nom: "S1" }, { id: "S2", nom: "S2" }],
  bornes: bornesComparaisonV3(periodeW48, []), periode: periodeW48 });
eq(synth.map(x => x.production), [sCompl.parChantier.S1.montant, sCompl.parChantier.S2.montant], "production identique à celle du Bilan, chantier par chantier");
const sEnCours = productionSemaineV1({ date: "2026-11-24", releves: relSem, chantiers: chSem });
eq([sEnCours.dateFin, sEnCours.complete, sEnCours.parChantier.S1.montant, sEnCours.parChantier.S2?.montant ?? null], ["2026-11-24", false, 300, null],
  "semaine en cours : jusqu'au jour affiché (S2 n'a pas encore bougé)");
ok(/semaine en cours/.test(sEnCours.texteBornes), "semaine en cours dite en clair");
const sSam = productionSemaineV1({ date: "2026-11-28", releves: relSem, chantiers: chSem, joursTravailles: ["2026-11-28"] });
eq(sSam.dateFin, "2026-11-28", "samedi travaillé : la semaine va jusqu'au samedi, comme le Bilan");
eq(joursWeekEndSemaineV1("2026-11-25"), ["2026-11-21", "2026-11-22", "2026-11-28", "2026-11-29"], "week-ends lus pour les bornes");
const sInc = productionSemaineV1({ date: "2026-11-27", releves: relSem, chantiers: [...chSem, { id: "S4", nom: "Chantier S4" }] });
eq([sInc.total, sInc.totalConnu, sInc.nbInconnus], [null, 750, 1], "relevé inexploitable : total incomplet, jamais compté 0");
ok(/hors total/.test(sInc.texteInconnus), "chantier inexploitable signalé");

// ── Format et explication ───────────────────────────────────────────────────
eq(fmtEurJour(1310.4), `${(1310).toLocaleString("fr-FR")}\u00a0€`, "format euros arrondi");
eq(fmtEurJour(null), "—", "inconnu : tiret");
ok(/production/.test(EXPLICATION_PRODUCTION_JOUR) && /Bilan/.test(EXPLICATION_PRODUCTION_JOUR), "explication : même chiffre que le Bilan");

// ── Même service : lu dans les relevés, aucun recalcul ──────────────────────
const src = readFileSync(new URL("../src/Renovation/productionJourneeV1.mjs", import.meta.url), "utf8");
ok(!/supabase|Date\.now|new Date\(\)/.test(src.replace(/^\/\/.*$/gm, "")), "module pur : pas de base, pas d'horloge");
ok(/from "\.\/bilanPeriodeV3\.mjs"/.test(src), "relevés lus avec les fonctions du Bilan");
const page = readFileSync(new URL("../src/Renovation/ValidationJournee.jsx", import.meta.url), "utf8");
ok(/EXPLICATION_PRODUCTION_JOUR/.test(page) && /productionJour/.test(page), "page : montant et explication branchés");
ok(/EXPLICATION_PRODUCTION_SEMAINE/.test(page) && /productionSemaine/.test(page), "page : total de la semaine branché");
const bilan = readFileSync(new URL("../src/Renovation/bilanPeriodeV3.mjs", import.meta.url), "utf8");
ok(/const production = productionEntreRelevesV3\(fin, dep\)/.test(bilan), "le Bilan utilise la même fonction de production");
const valid = readFileSync(new URL("../src/Renovation/Validation.jsx", import.meta.url), "utf8");
ok(/chantier_releves_journaliers[\s\S]{0,120}production_cumulee/.test(valid), "page : lit production_cumulee des relevés");

console.log(`verif-production-journee : ${nbOk} vérifications OK`);
