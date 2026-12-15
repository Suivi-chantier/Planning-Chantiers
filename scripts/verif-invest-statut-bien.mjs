// Vérifie le projet « statuts-biens-avis », tâche 1 (15/12/2026) :
//  - module pur src/Invest/statutBien.mjs : 4 avis, traduction des anciens
//    statuts, avancement calculé (dont « information absente »), priorités,
//    statut de la carte « Offre d'achat » repris d'un ancien statut,
//    transmission à la Rénovation, abandon, pureté, façade ;
//  - garde-fous du code : Stock de biens à 4 avis, la visite terrain n'écrit
//    plus le statut, formulaire (avis + carte offre préservée), passerelles.
//
// Tous les biens, dates et propositions ci-dessous sont des exemples issus des
// tests, données fictives. Aucun réseau, aucune base.
//   node scripts/verif-invest-statut-bien.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as S from "../src/Invest/statutBien.mjs";
import * as A from "../src/Invest/actionBien.mjs";
import * as T from "../src/Passerelles/passerellesTransmission.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
let n = 0;
const test = (nom, f) => { f(); n++; console.log("ok -", nom); };

// ─── Exemples issus des tests, données fictives ─────────────────────────────
const JOUR = "2026-12-15";
const OFFRE = (statut, o = {}) => ({ id: "b-1", visite_data: { offre_achat: { statut } }, ...o });
const av = (bien, propositions = [], jour = JOUR) => S.avancementBien({ bien, propositions, jour }).libelle;

test("1. les 4 avis, dans l'ordre, avec une couleur et un sens chacun", () => {
  assert.deepEqual([...S.AVIS_BIEN], ["À qualifier", "Intéressant", "À négocier", "Pas intéressant"]);
  for (const a of S.AVIS_BIEN) {
    assert.match(S.COULEURS_AVIS[a], /^#[0-9a-f]{6}$/i, a);
    assert.ok(S.SENS_AVIS[a], a);
  }
  assert.equal(new Set(Object.values(S.COULEURS_AVIS)).size, 4, "4 couleurs distinctes");
  assert.equal(S.AVIS_PAR_DEFAUT, "À qualifier");
});

test("2. traduction de chaque ancien statut (correspondance validée par Matthieu)", () => {
  const attendu = {
    "À analyser": "À qualifier", "Agent contacté": "À qualifier", "Visite programmée": "À qualifier", "Visité": "À qualifier",
    "À relancer": "À qualifier", "Proposé à un client": "À qualifier", "Offre refusée": "À qualifier",
    "Offre à faire": "Intéressant", "Offre envoyée": "Intéressant", "Offre acceptée": "Intéressant", "En cours d'acquisition": "Intéressant",
    "Abandonné": "Pas intéressant",
  };
  for (const [ancien, avis] of Object.entries(attendu)) assert.equal(S.avisDuBien(ancien), avis, ancien);
  // Casse, accents, apostrophe typographique, espaces.
  assert.equal(S.avisDuBien("  EN COURS D’ACQUISITION "), "Intéressant");
  assert.equal(S.avisDuBien("abandonne"), "Pas intéressant");
  assert.equal(S.avisDuBien("offre envoyee"), "Intéressant");
  // Les avis eux-mêmes restent tels quels.
  for (const a of S.AVIS_BIEN) assert.equal(S.avisDuBien(a), a);
  assert.equal(S.avisDuBien("pas interessant"), "Pas intéressant");
  // Vide ou inconnu : « À qualifier », jamais un avis inventé.
  for (const x of ["", null, undefined, "Zzz", "Archivé", "À visiter"]) assert.equal(S.avisDuBien(x), "À qualifier", String(x));
});

test("3. avancement : carte « Offre d'achat » d'abord", () => {
  assert.equal(av(OFFRE("Acceptée")), "Offre acceptée");
  assert.equal(av(OFFRE("Refusée")), "Offre refusée");
  assert.equal(av(OFFRE("Abandonnée")), "Offre abandonnée");
  assert.equal(av(OFFRE("Envoyée")), "Offre envoyée");
  assert.equal(av(OFFRE("Relance à faire")), "Offre envoyée");
  assert.equal(av(OFFRE("À préparer")), "Offre en préparation");
  assert.equal(av(OFFRE("À envoyer")), "Offre en préparation");
  // Champ aplati (liste qui ne charge que ce champ).
  assert.equal(av({ id: "b-1", offre_statut: "Envoyée" }), "Offre envoyée");
  // La carte l'emporte sur l'ancien statut, les propositions et la visite.
  assert.equal(av(OFFRE("Envoyée", { statut: "Offre acceptée", date_visite: "2026-12-01" }), [{ bien_id: "b-1" }]), "Offre envoyée");
});

test("4. avancement : carte vide → étape d'offre de l'ancien statut (bien non repris)", () => {
  assert.equal(av({ statut: "Offre acceptée" }), "Offre acceptée");
  assert.equal(av({ statut: "En cours d'acquisition" }), "Offre acceptée");
  assert.equal(av({ statut: "Offre envoyée" }), "Offre envoyée");
  assert.equal(av({ statut: "Offre refusée" }), "Offre refusée");
  assert.equal(av({ statut: "Offre à faire" }), "Offre en préparation");
  assert.equal(av(OFFRE("", { statut: "Offre envoyée" })), "Offre envoyée", "carte vide = pas d'offre");
  // Le cas de la tâche : un bien « Offre envoyée » non repris s'affiche « Intéressant · Offre envoyée ».
  assert.equal(S.libelleStatutBien({ bien: { statut: "Offre envoyée" }, jour: JOUR }), "Intéressant · Offre envoyée");
});

test("5. avancement : proposition, visite faite, visite prévue, information absente", () => {
  const b = { id: "b-1", statut: "Intéressant" };
  assert.equal(av(b, [{ bien_id: "b-1" }]), "Proposé à un client");
  assert.equal(av(b, [{ bien_id: "autre" }]), "Pas encore visité", "proposition d'un autre bien ignorée");
  assert.equal(av(b, [{ client_id: "c1" }]), "Proposé à un client", "tableau déjà filtré");
  assert.equal(av({ ...b, date_visite: "2026-12-15" }, [{ bien_id: "b-1" }]), "Proposé à un client", "proposition avant visite");
  assert.equal(av({ ...b, date_visite: "2026-12-15" }), "Visité", "date de visite le jour même");
  assert.equal(av({ ...b, date_visite: "2026-12-10T09:00:00Z" }), "Visité");
  assert.equal(av({ ...b, visite_data: { mode_visite_terrain: { date_visite: "2026-12-02" } } }), "Visité");
  assert.equal(av({ ...b, visite_terrain_date: "2026-12-02" }), "Visité", "champ aplati");
  assert.equal(av({ statut: "Visité" }), "Visité", "ancien statut");
  assert.equal(av({ ...b, date_visite: "2026-12-20" }), "Visite prévue");
  assert.equal(av({ statut: "Visite programmée" }), "Visite prévue", "ancien statut");
  // Information absente : on le dit, on ne devine pas.
  assert.equal(av(b), "Pas encore visité");
  assert.equal(av({ ...b, visite_data: { mode_visite_terrain: { conclusion: "À creuser" } } }), "Pas encore visité", "visite terrain sans date");
  assert.equal(av(null), "Pas encore visité");
  assert.equal(av({ ...b, date_visite: "2026-12-01" }, [], null), "Pas encore visité", "sans jour, une date ne se compare pas");
  assert.deepEqual(S.avancementBien({ bien: b, jour: JOUR }), { cle: "pas_visite", libelle: "Pas encore visité" });
});

test("6. liste ordonnée de l'avancement (filtre)", () => {
  assert.deepEqual([...S.AVANCEMENTS_BIEN], ["Pas encore visité", "Visite prévue", "Visité", "Proposé à un client", "Offre en préparation", "Offre envoyée", "Offre acceptée", "Offre refusée", "Offre abandonnée"]);
});

test("7. offreDepuisAncienStatut : l'étape d'offre d'un ancien statut se garde dans la carte", () => {
  assert.equal(S.offreDepuisAncienStatut("Offre à faire"), "À préparer");
  assert.equal(S.offreDepuisAncienStatut("Offre envoyée"), "Envoyée");
  assert.equal(S.offreDepuisAncienStatut("Offre acceptée"), "Acceptée");
  assert.equal(S.offreDepuisAncienStatut("En cours d’acquisition"), "Acceptée");
  assert.equal(S.offreDepuisAncienStatut("Offre refusée"), "Refusée");
  for (const x of ["À analyser", "Visité", "Abandonné", "Intéressant", "", null]) assert.equal(S.offreDepuisAncienStatut(x), null, String(x));
  // Chaque valeur écrite existe dans la carte « Offre d'achat ».
  const shared = lire("src/Invest/_shared.jsx");
  const m = /const OFFRE_STATUTS_INVEST = \[([^\]]+)\]/.exec(shared);
  const valeurs = [...m[1].matchAll(/"([^"]*)"/g)].map((x) => x[1]);
  for (const x of ["À préparer", "Envoyée", "Acceptée", "Refusée"]) assert.ok(valeurs.includes(x), x);
});

test("8. transmission à la Rénovation : offre « Acceptée », ou ancien statut d'acquisition", () => {
  assert.equal(S.bienTransmissible(OFFRE("Acceptée", { statut: "Intéressant" })), true);
  assert.equal(S.bienTransmissible({ statut: "À négocier", offre_statut: "Acceptée" }), true);
  assert.equal(S.bienTransmissible({ statut: "Offre acceptée" }), true);
  assert.equal(S.bienTransmissible({ statut: "En cours d'acquisition" }), true);
  for (const b of [OFFRE("Envoyée", { statut: "Intéressant" }), { statut: "Intéressant" }, { statut: "Offre envoyée" }, {}, null]) assert.equal(S.bienTransmissible(b), false, JSON.stringify(b));
  assert.equal(A.bienTransmissible, S.bienTransmissible, "une seule implémentation");
  assert.equal(T.bienTransmissible, S.bienTransmissible, "une seule implémentation");
  const r = T.recapTransmission({ bien: { id: "b-1", statut: "Intéressant" } });
  assert.ok(r.erreurs.some((e) => /seul un bien dont l'offre est acceptée \(carte « Offre d'achat »\) se transmet/.test(e)));
});

test("9. abandon : avis « Pas intéressant », offre refusée ou abandonnée, archivé", () => {
  assert.deepEqual(S.abandonBien({ statut: "Pas intéressant" }), { abandonne: true, motif: "abandonne", libelle: "bien jugé « Pas intéressant »" });
  assert.equal(S.abandonBien({ statut: "Abandonné" }).motif, "abandonne");
  assert.equal(S.abandonBien(OFFRE("Refusée", { statut: "Intéressant" })).motif, "offre_refusee");
  assert.equal(S.abandonBien(OFFRE("Abandonnée", { statut: "Intéressant" })).libelle, "offre abandonnée");
  assert.equal(S.abandonBien({ statut: "Offre refusée" }).motif, "offre_refusee");
  assert.equal(S.abandonBien({ statut: "Intéressant", archive_le: "2026-12-01" }).motif, "archive");
  assert.equal(S.abandonBien({ statut: "Archivé" }).motif, "archive");
  for (const b of [{ statut: "Intéressant" }, { statut: "À qualifier" }, { statut: "À négocier" }, OFFRE("Acceptée"), OFFRE("Envoyée"), {}, null]) assert.equal(S.abandonBien(b).abandonne, false, JSON.stringify(b));
  assert.equal(A.abandonBien, S.abandonBien, "une seule implémentation");
});

test("10. module pur (ni base, ni horloge, ni effet de bord) et façade", () => {
  const pur = sansCommentaires(lire("src/Invest/statutBien.mjs"));
  assert.ok(!/supabase|Date\.now|new Date\(|fetch\(|localStorage|window\./.test(pur));
  assert.ok(!/^import /m.test(pur), "aucune dépendance");
  assert.match(lire("src/Invest/statutBien.js"), /export \* from "\.\/statutBien\.mjs";/);
  const action = sansCommentaires(lire("src/Invest/actionBien.mjs"));
  assert.ok(!/supabase|Date\.now|new Date\(/.test(action));
  assert.ok(!/function bienTransmissible|function abandonBien/.test(action), "pas de copie dans actionBien.mjs");
});

test("11. Stock de biens : 4 avis, avis + avancement, filtres, carte, fiche", () => {
  // Biens.jsx lu tel quel : « accept="image/*" » fausserait le retrait des commentaires.
  const src = lire("src/Invest/Biens.jsx");
  assert.match(src, /const STATUTS_BIEN = \["À qualifier","Intéressant","À négocier","Pas intéressant"\];/);
  assert.match(src, /const STATUT_BIEN_COLORS = COULEURS_AVIS;/);
  assert.match(src, /from "\.\/statutBien\.js";/);
  assert.match(src, /<option value="">Tous avis<\/option>/);
  assert.match(src, /<option value="">Tout avancement<\/option>/);
  assert.match(src, /AVANCEMENTS_BIEN\.map/);
  assert.match(src, /if \(cible\.key === "statut"\) setFiltreStatut\(cible\.value \? avisDuBien\(cible\.value\) : ""\);/, "navigation : ancien statut traduit en avis");
  assert.match(src, /supabase\.from\("invest_propositions"\)\.select\("bien_id"\)/, "propositions chargées pour l'avancement");
  assert.match(src, /\{avisFiche\} · \{avancementFiche\}/, "pastille de la fiche");
  assert.match(src, /\["Statut", `\$\{avisFiche\} · \$\{avancementFiche\}`\]/, "ligne Statut de la synthèse");
  assert.ok(!/STATUT_BIEN_COLORS\[(b|bien|point\.b)\.statut\]/.test(src), "les couleurs suivent l'avis, pas l'ancien statut");
  assert.ok(!/>\{b\.statut\}<|>\{bien\.statut\}</.test(src), "aucun ancien statut affiché brut");
});

test("12. la visite terrain n'écrit plus le statut du bien", () => {
  const src = lire("src/Invest/Biens.jsx");
  const debut = src.indexOf("function ModeVisiteTerrainOnglet(");
  const corps = src.slice(debut, src.indexOf("\nconst STATUTS_BIEN", debut)).replace(/^\s*\/\/[^\n]*$/gm, "");
  assert.ok(debut > 0);
  assert.ok(!/getSuggestedStatut/.test(src), "plus de statut suggéré par la visite");
  const payload = /const payload = \{([\s\S]*?)\};\s*const \{ error \} = await supabase\.from\("invest_biens"\)\.update\(payload\)/.exec(corps);
  assert.ok(payload, "payload de la visite terrain introuvable");
  assert.ok(!/(^|[\s,{])statut\s*:/.test(payload[1]), "payload sans statut");
  assert.match(payload[1], /visite_data,/);
  assert.match(payload[1], /date_visite:/);
});

test("13. formulaire : avis proposé, valeur traduite, carte « Offre d'achat » préservée", () => {
  const src = lire("src/Invest/Biens.jsx");
  const debut = src.indexOf("function FormulaireBien(");
  const corps = src.slice(debut, src.indexOf("\nfunction ", debut + 10));
  assert.match(corps, /statut: bien \? avisDuBien\(bien\.statut\) : AVIS_PAR_DEFAUT/, "valeur initiale = avis traduit ; nouveau bien = À qualifier");
  assert.match(corps, /statut:\s+avisDuBien\(form\.statut\),/, "écrit l'avis");
  assert.match(corps, /offreDepuisAncienStatut\(bien\.statut\)/);
  assert.match(corps, /select\("visite_data"\)\.eq\("id", bien\.id\)\.single\(\)/, "visite_data relu avant écriture");
  assert.match(corps, /payload\.visite_data = \{ \.\.\.vd, offre_achat: \{ \.\.\.\(vd\.offre_achat \|\| \{\}\), statut: offreAncienne \} \};/, "fusion, jamais d'objet partiel");
  assert.match(corps, /if \(!statutOffreDuBien\(\{ visite_data: vd \}\)\)/, "seulement si la carte est vide");
  assert.match(corps, /STATUTS_BIEN\.map\(s=><option key=\{s\}>\{s\}<\/option>\)/);
});

test("14. passerelles et tâche planifiée : le bien entier est passé, l'offre est lue", () => {
  const tr = sansCommentaires(lire("src/Passerelles/TransmissionBienRenovation.jsx"));
  assert.match(tr, /bienTransmissible\(bien\)/);
  assert.match(tr, /Offre acceptée : il peut être transmis à la Rénovation/);
  assert.ok(!/bienTransmissible\([^)]*\.statut\)/.test(tr + sansCommentaires(lire("src/Passerelles/passerellesTransmission.mjs"))));
  assert.match(lire("api/_cron/cron-passerelles-abandons.js"), /offre_statut:visite_data->offre_achat->>statut/);
  assert.match(lire("src/Passerelles/transmissionDonnees.js"), /from\("invest_biens"\)\.select\("[^"]*visite_data[^"]*"\)/, "bandeau de l'opération : visite_data chargé");
});

test("15. journal des mises à jour : entrée en langage métier", () => {
  const j = lire("src/Renovation/journalMaj.js");
  assert.match(j, /Stock de biens : le statut devient l'avis du conseiller/);
});

console.log(`\n${n} tests passés`);
