// Vérifie le projet « statuts-biens-avis », tâche 1 (15/12/2026) :
//  - module pur src/Invest/statutBien.mjs : 4 avis, traduction des anciens
//    statuts, avancement calculé (dont « information absente »), priorités,
//    statut de la carte « Offre d'achat » repris d'un ancien statut,
//    transmission à la Rénovation, abandon, pureté, façade ;
//  - garde-fous du code : Stock de biens à 4 avis, la visite terrain n'écrit
//    plus le statut, formulaire (avis + carte offre préservée), passerelles.
// Tâche 2 (15/12/2026) : les autres lecteurs passent à l'avis + avancement :
//  - suiviOffreBien / compterOffresBiens (statutBien.mjs) ;
//  - tableau de bord (tableauBord.mjs) : score, alertes, sous-titre, action,
//    colonnes chargées, biens archivés exclus ;
//  - décisions du tableau de bord (decisionBien.mjs) : plus jamais `statut`,
//    « Archiver » pose archive_le ;
//  - suivi financier (Finance.jsx), création depuis le Sourcing, relances.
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
import * as TB from "../src/Invest/tableauBord.mjs";
import * as D from "../src/Invest/decisionBien.mjs";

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
  // L'enregistrement du formulaire est sorti à l'identique dans
  // bienEnregistrement.js (projet invest-mobile, lot 3) : le formulaire
  // l'appelle, et les règles ci-dessous y sont vérifiées.
  assert.match(corps, /const pristine = useMemo\(\(\) => formulaireDepuisBien\(bien\), \[bien\]\);/, "valeurs initiales = module commun");
  assert.match(corps, /await enregistrerBien\(\{ supabase, geocodage: GEOCODAGE_BIEN \}, \{ bien, form \}\)/, "le formulaire enregistre par le module commun");
  assert.doesNotMatch(src, /from\("invest_biens"\)\.insert\(/, "plus aucune création de bien écrite dans Biens.jsx");
  const enr = lire("src/Invest/bienEnregistrement.js");
  assert.equal((enr.match(/from\("invest_biens"\)\.insert\(/g) || []).length, 1, "une seule création de bien");
  assert.match(enr, /statut: bien \? avisDuBien\(bien\.statut\) : AVIS_PAR_DEFAUT/, "valeur initiale = avis traduit ; nouveau bien = À qualifier");
  assert.match(enr, /statut:\s+avisDuBien\(form\.statut\),/, "écrit l'avis");
  assert.match(enr, /offreDepuisAncienStatut\(bien\.statut\)/);
  assert.match(enr, /select\("visite_data"\)\.eq\("id", bien\.id\)\.single\(\)/, "visite_data relu avant écriture");
  assert.match(enr, /if \(errLecture\) return \{ erreur: errLecture\.message \|\| "erreur inconnue", etape: "lecture" \};/, "lecture impossible : rien n'est écrit");
  assert.match(corps, /if \(r\.etape === "lecture"\) \{ alert\("Erreur : lecture du bien impossible avant l'enregistrement \(" \+ r\.erreur \+ "\)\. Rien n'a été modifié\."\); return; \}/, "… et c'est dit à l'écran");
  assert.match(enr, /payload\.visite_data = \{ \.\.\.vd, offre_achat: \{ \.\.\.\(vd\.offre_achat \|\| \{\}\), statut: offreAncienne \} \};/, "fusion, jamais d'objet partiel");
  assert.match(enr, /if \(!statutOffreDuBien\(\{ visite_data: vd \}\)\)/, "seulement si la carte est vide");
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

// ─── Tâche 2 : les autres lecteurs (exemples issus des tests, données fictives) ─
test("16. suiviOffreBien : avis, avancement et drapeaux d'offre, anciens statuts traduits", () => {
  const sv = (bien, propositions = []) => S.suiviOffreBien({ bien: { id: "b-1", ...bien }, propositions, jour: JOUR });
  const envoyee = sv({ statut: "Intéressant", montant_offre: 150000, visite_data: { offre_achat: { statut: "Envoyée" } } });
  assert.equal(envoyee.avis, "Intéressant"); assert.equal(envoyee.avancement.libelle, "Offre envoyée");
  assert.ok(envoyee.offreEnvoyee && envoyee.offreEnCours && envoyee.offreActive && !envoyee.ecarte);
  // Champ aplati (tableau de bord) = même résultat que visite_data complet.
  assert.deepEqual(sv({ statut: "Intéressant", montant_offre: 150000, offre_statut: "Envoyée" }), envoyee);
  const ancien = sv({ statut: "En cours d'acquisition", montant_offre: 1 });
  assert.equal(ancien.avis, "Intéressant"); assert.ok(ancien.offreAcceptee && !ancien.offreEnCours);
  assert.ok(sv({ statut: "Offre à faire" }).offreEnCours, "ancien « Offre à faire » = offre en préparation");
  const pi = sv({ statut: "Pas intéressant", montant_offre: 99000 });
  assert.ok(pi.ecarte && !pi.offreActive, "« Pas intéressant » : jamais une offre active");
  const ref = sv({ statut: "Intéressant", montant_offre: 99000, offre_statut: "Refusée" });
  assert.ok(ref.ecarte && ref.offreArretee && !ref.offreActive);
  assert.ok(sv({ statut: "Abandonné", montant_offre: 1 }).ecarte, "ancien « Abandonné » écarté");
  // Statut vide : avis « À qualifier » MAIS signalé comme non donné.
  const vide = sv({ statut: "" });
  assert.equal(vide.avis, "À qualifier"); assert.equal(vide.sansAvis, true);
  assert.equal(sv({ statut: "À qualifier" }).sansAvis, false);
  // Une proposition sans bien_id ne marque pas tous les biens « Proposé à un client ».
  assert.equal(sv({ statut: "Intéressant" }, [{ id: "p", bien_id: null }]).avancement.libelle, "Pas encore visité");
  assert.equal(sv({ statut: "Intéressant" }, [{ id: "p", bien_id: "b-1" }, { id: "q", bien_id: "b-2" }]).avancement.libelle, "Proposé à un client");
});

test("17. compterOffresBiens : offres envoyées / acceptées lues dans l'avancement, plus dans le texte", () => {
  const biens = [
    { id: 1, statut: "Offre envoyée", montant_offre: 100 },
    { id: 2, statut: "Offre acceptée", montant_offre: 100 },
    { id: 3, statut: "En cours d'acquisition", montant_offre: 100 },
    { id: 4, statut: "Intéressant", offre_statut: "Acceptée", montant_offre: 100 },
    { id: 5, statut: "Intéressant", offre_statut: "Relance à faire", montant_offre: 100 },
    { id: 6, statut: "Abandonné", montant_offre: 100 },
    { id: 7, statut: "Offre refusée", montant_offre: 100 },
    { id: 8, statut: "À analyser", montant_offre: 100 },
    { id: 9, statut: "Pas intéressant", offre_statut: "Envoyée", montant_offre: 100 },
    { id: 10, statut: "À négocier", montant_offre: 0 },
  ];
  const c = S.compterOffresBiens(biens, { propositions: [], jour: JOUR });
  const ids = (l) => l.map((x) => x.bien.id);
  assert.deepEqual(ids(c.envoyees), [1, 5, 9]);
  assert.deepEqual(ids(c.acceptees), [2, 3, 4], "« En cours d'acquisition » compte comme offre acceptée");
  assert.deepEqual(ids(c.actives), [1, 2, 3, 4, 5, 8], "montant > 0, ni « Pas intéressant », ni offre refusée");
  assert.deepEqual(ids(c.ecartes), [6, 7, 9]);
});

test("18. score du tableau de bord : bonus selon l'avis et l'avancement, mêmes valeurs qu'avant pour les anciens statuts", () => {
  // Ancienne règle, recopiée pour comparaison.
  const ancienBonus = (statut) => (["Offre à faire", "Visité", "À analyser", "A analyser"].includes(statut) ? 12 : 0) + (["Offre envoyée", "Offre acceptée"].includes(statut) ? 18 : 0);
  for (const st of ["À analyser", "Visité", "Offre à faire", "Offre envoyée", "Offre acceptée", "Offre refusée", "Abandonné"]) {
    assert.equal(TB.bonusAvisBien({ id: 1, statut: st }), ancienBonus(st), st);
  }
  // Écarts assumés : un bien encore à qualifier (visite prévue, à relancer) garde
  // le bonus « à traiter » ; une acquisition en cours compte comme offre acceptée.
  assert.equal(TB.bonusAvisBien({ id: 1, statut: "Visite programmée" }), 12);
  assert.equal(TB.bonusAvisBien({ id: 1, statut: "À relancer" }), 12);
  assert.equal(TB.bonusAvisBien({ id: 1, statut: "En cours d'acquisition" }), 18);
  for (const avis of ["À qualifier", "Intéressant", "À négocier"]) assert.equal(TB.bonusAvisBien({ id: 1, statut: avis }), 12, avis);
  assert.equal(TB.bonusAvisBien({ id: 1, statut: "Intéressant", offre_statut: "Envoyée" }), 18);
  assert.equal(TB.bonusAvisBien({ id: 1, statut: "Intéressant", offre_statut: "Refusée" }), 0);
  assert.equal(TB.bonusAvisBien({ id: 1, statut: "Pas intéressant" }), 0);
  assert.equal(TB.getBienScore({ id: 1, statut: "Intéressant", offre_statut: "Acceptée", visite_note: "5" }), 68);
});

test("19. fiche « bien » du tableau de bord : avis + avancement, alertes, action", () => {
  const bd = (b, props = []) => TB.buildBienDossier({ adresse: "1 rue Fictive", ville: "Exempleville", ...b }, [], props, "Alice", { jour: JOUR });
  const codes = (d) => d.alerts.map((a) => a.code);
  const env = bd({ id: "b1", statut: "Intéressant", offre_statut: "Envoyée" });
  assert.equal(env.meta.statut, "Intéressant"); assert.equal(env.meta.avancement, "Offre envoyée");
  assert.match(env.subtitle, /^Intéressant · Offre envoyée · Exempleville/);
  assert.ok(env.alerts.some((a) => a.code === "offer" && a.label === "Offre en cours : Offre envoyée"));
  assert.equal(env.next_action, "Obtenir la réponse du vendeur sur l'offre", "action selon l'avancement");
  // Sans avis en base : reste signalé, jamais masqué.
  const vide = bd({ id: "b2", statut: "" });
  assert.equal(vide.meta.statut, "À qualifier (avis non donné)");
  assert.ok(vide.alerts.some((a) => a.code === "no_status" && a.label === "Avis non donné : à qualifier" && a.level === "danger"));
  assert.ok(!codes(bd({ id: "b3", statut: "À qualifier" })).includes("no_status"), "avis « À qualifier » donné : pas d'alerte d'avis manquant");
  assert.ok(codes(bd({ id: "b3", statut: "À qualifier" })).includes("no_due"), "à qualifier sans échéance : action à prévoir");
  // « Offre en cours » déclenchée par l'avancement, plus par le texte.
  assert.ok(codes(bd({ id: "b4", statut: "Offre à faire" })).includes("offer"), "ancien statut traduit : offre en préparation");
  assert.ok(!codes(bd({ id: "b5", statut: "Intéressant", offre_statut: "Acceptée" })).includes("offer"));
  const pi = bd({ id: "b6", statut: "Pas intéressant", offre_statut: "Envoyée" });
  assert.ok(!codes(pi).includes("offer") && !codes(pi).includes("no_due"), "« Pas intéressant » : ni offre en cours ni action à prévoir");
  assert.equal(pi.meta.actionPertinente, false);
  const prop = bd({ id: "b7", statut: "Intéressant" }, [{ id: "p1", bien_id: "b7" }, { id: "p2", bien_id: "autre" }]);
  assert.equal(prop.meta.avancement, "Proposé à un client");
  assert.equal(prop.meta.propositions.length, 1);
  // Bien archivé (archive_le) : hors du tableau de bord.
  assert.equal(TB.isActiveBien({ id: 1, statut: "Pas intéressant", archive_le: "2026-12-01T10:00:00Z" }), false);
  assert.equal(TB.isActiveBien({ id: 1, statut: "Intéressant", archive_le: null }), true);
  assert.equal(TB.isActiveBien({ id: 1, statut: "Archivé" }), false, "ancienne écriture du tableau de bord toujours exclue");
});

test("20. tableau de bord : la requête des biens amène l'offre, la visite terrain et l'archivage, sans visite_data complet", () => {
  const src = lire("src/Invest/tableauBord.mjs");
  const m = /const COLONNES_BIENS_TABLEAU_BORD = \[([\s\S]*?)\]\.join/.exec(src);
  assert.ok(m);
  const cols = [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  for (const c of ["statut", "archive_le", "montant_offre", "date_visite", "offre_statut:visite_data->offre_achat->>statut", "visite_terrain_date:visite_data->mode_visite_terrain->>date_visite"]) assert.ok(cols.includes(c), c);
  assert.ok(!cols.includes("visite_data") && !cols.includes("*"), "jamais visite_data complet");
  assert.match(src, /buildBienDossier\(b, actions, propositions, pilote, \{ jour \}\)/);
  assert.match(src, /actionPourBien\(\{ statut: b\.statut, avancement: suivi\.avancement, echeance: due, jour \}\)/);
  assert.ok(!/"Offre à faire", "Visité", "À analyser"/.test(src), "plus de bonus lu dans le texte du statut");
});

test("21. décisions du tableau de bord : jamais le statut ; « Archiver » archive le bien", () => {
  const T0 = "2026-12-15T09:00:00.000Z";
  const archive = D.champsDecisionBien({ decision: "Archiver", responsable: "Alice", next_action: "x", due_date: JOUR }, { maintenant: T0 });
  assert.deepEqual(archive, { archive_le: T0 });
  for (const decision of ["Fait", "Relancé, j'attends", "Reporter", "Confié à quelqu'un", "Bloqué", "Faire offre", "Demander visite terrain", "Proposer à un client", "Analyser", "Mettre en attente"]) {
    const c = D.champsDecisionBien({ decision, responsable: "Alice", next_action: " Envoyer l'offre au vendeur ", due_date: "2026-12-20" }, { maintenant: T0 });
    assert.ok(!("statut" in c), `${decision} : le statut (avis) n'est jamais écrit`);
    assert.deepEqual(c, { date_relance: "2026-12-20", conseiller_profero: "Alice", statut_relance: "Envoyer l'offre au vendeur" }, decision);
  }
  assert.deepEqual(D.champsArchivageBien({ archiver: false }), { archive_le: null });
  assert.throws(() => D.champsArchivageBien({ archiver: true }), /instant/);
  const pur = sansCommentaires(lire("src/Invest/decisionBien.mjs"));
  assert.ok(!/supabase|Date\.now|new Date\(|fetch\(|window\./.test(pur), "module pur");
  assert.match(lire("src/Invest/decisionBien.js"), /export \* from "\.\/decisionBien\.mjs";/);
  const dash = lire("src/Invest/Dashboard.jsx");
  const apply = dash.slice(dash.indexOf("const applyEntityUpdate"), dash.indexOf("const saveDecision"));
  const branche = apply.slice(apply.indexOf('item.type === "bien"'));
  assert.match(branche, /from\("invest_biens"\)\.update\(champsDecisionBien\(d, \{ maintenant:new Date\(\)\.toISOString\(\) \}\)\)/);
  assert.ok(!/statut\s*[:=]/.test(sansCommentaires(branche)), "la branche « bien » n'écrit plus de statut");
  assert.ok(!/"Offre à faire"|"À visiter"|"À matcher"|"Proposé à client"/.test(dash), "plus aucun ancien statut écrit par le tableau de bord");
  // Le bouton « Archiver » du Stock de biens fait la même écriture.
  const biens = lire("src/Invest/Biens.jsx");
  const corps = biens.slice(biens.indexOf("async function basculerArchiveBien("), biens.indexOf("function useUtilisateursConseillers"));
  assert.match(corps, /champsArchivageBien\(\{ archiver, maintenant: new Date\(\)\.toISOString\(\) \}\)/);
});

test("22. suivi financier, Sourcing et relances lisent / écrivent l'avis", () => {
  const fin = lire("src/Invest/Finance.jsx");
  assert.match(fin, /compterOffresBiens\(biens, \{ propositions, jour: isoDate\(new Date\(\)\) \}\)/);
  assert.match(fin, /const offresEnvoyees = suiviBiens\.envoyees\.map/);
  assert.match(fin, /const offresAcceptees = suiviBiens\.acceptees\.map/);
  assert.match(fin, /suiviBiens\.actives\.forEach/);
  assert.match(fin, /const biensAbandonnes = suiviBiens\.ecartes\.length;/);
  assert.ok(!/includesAny\(b\.statut/.test(fin), "plus de recherche de mots dans le statut d'un bien");
  // Un bien non repris garde exactement l'ancienne probabilité d'offre.
  assert.match(fin, /if \(!estAvis\(bien\?\.statut\)\) return getOffreProbability\(bien\?\.statut \|\| "Offre renseignée"\);/);
  const sourcing = lire("src/Invest/Sourcing.jsx");
  assert.match(sourcing, /statut: AVIS_PAR_DEFAUT,\s+annonce_id: annonce\.id,/, "un bien créé depuis le Sourcing est « À qualifier »");
  const cron = lire("api/_cron/cron-invest-echeances.js");
  assert.match(cron, /pas int\[ée\]ressant/);
  assert.match(cron, /if \(b\.archive_le\) continue;/);
  // CRM : « Offre à faire » n'y est qu'un libellé de point d'étape client.
  assert.ok(!/from\("invest_biens"\)\.update\(\{[^}]*statut/.test(lire("src/Invest/CRM.jsx")));
});

test("23. journal des mises à jour : tableau de bord et suivi financier", () => {
  const j = lire("src/Renovation/journalMaj.js");
  assert.match(j, /Tableau de bord et suivi financier Invest : l'avis et l'avancement des biens/);
});

console.log(`\n${n} tests passés`);
