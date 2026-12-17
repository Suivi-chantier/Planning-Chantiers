#!/usr/bin/env node
// Vérifie la tâche 2 du projet crm-frise-cartes : « Faire le point » et « Appeler » depuis une carte de la vue
// « Frise & cartes » du CRM Clients.
//
//   node scripts/verif-crm-carte-faire-le-point.mjs
//
// Sans base ni réseau. Exemple issu des tests, données fictives : les dossiers et numéros ci-dessous sont inventés pour
// les besoins du contrôle, ils ne viennent pas de la base.
//   - « Faire le point » ouvre SUR PLACE un panneau latéral (PanneauLateral) contenant MissionSurPlace : même panneau
//     d'étape que l'Avancement (CrmEtapePanneau → PanneauEtape), aucun autre chemin d'écriture (la carte n'écrit rien) ;
//   - une seule carte ouverte à la fois ; étape ouverte = étape en cours de la ligne d'Avancement, aucune sans étape ;
//   - le formulaire « Faire le point » est ouvert d'emblée (gesteInitial relayé jusqu'à PanneauEtape), sans statut
//     présélectionné ; le relais ne s'applique qu'à l'étape qu'il nomme ;
//   - après un enregistrement : même rappel que l'Avancement (message + relecture), message gardé dans le panneau ;
//   - en-tête : client, référence, « Fiche client → » (même navigation que la carte), « Fermer » ;
//   - « Appeler » : lienTelephone (même service que le bandeau de la fiche client), « Pas de numéro » grisé sinon,
//     texte brut en infobulle ;
//   - étape branchée dans le workflow (lot rapides-*, if: !cancelled()).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { lignesAvancement } from "../src/Invest/crm/avancementVue.mjs";
import { lienTelephone } from "../src/Invest/crm/ficheOffres.mjs";
import { ETAPES_PARCOURS, etapeCourante } from "../src/Invest/dossiers/parcours.mjs";
import { ouvertureDepuisGeste, gestesDisponibles } from "../src/Invest/dossiers/transitions.mjs";
import * as F from "../src/Invest/crm/friseCartes.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*\*[\s\S]*?\*\//g, "");
const MOD = sansCommentaires(lire("src/Invest/crm/friseCartes.mjs"));
const COMP = sansCommentaires(lire("src/Invest/crm/CrmFriseCartes.jsx"));
const SP = sansCommentaires(lire("src/Invest/crm/MissionSurPlace.jsx"));
const PA = sansCommentaires(lire("src/Invest/crm/CrmEtapePanneau.jsx"));
const CARTE = lire("src/Invest/dossiers/DossierInvestCard.jsx");
const UI = sansCommentaires(lire("src/Invest/crm/ui.jsx"));
const V2 = sansCommentaires(lire("src/Invest/crm/CrmV2.jsx"));
const WF = lire(".github/workflows/verifications.yml");

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.message}`); }
};

// ── Exemple issu des tests, données fictives ────────────────────────────────
const AUJ = "2026-12-16";
const clients = [
  { id: "c1", nom: "FICTIF-A", telephone: "0700000001 (Léo)" },   // numéro suivi d'un texte : composable
  { id: "c2", nom: "FICTIF-B", telephone: "à demander" },          // texte sans numéro : inutilisable
  { id: "c3", nom: "FICTIF-C", telephone: "" },                    // non renseigné
  { id: "c4", nom: "FICTIF-D", telephone: "+33 7 00 00 00 04" },
];
const dossier = (id, client_id, statut = "actif") => ({ id, client_id, reference: `REF-${id}`, statut, type_mission: "accompagnement_acquisition", conseiller_id: "u1" });
const dossiers = [dossier("d1", "c1"), dossier("d2", "c2"), dossier("d3", "c3"), dossier("d4", "c4", "clos")];
let n = 0;
const e = (dossier_id, etape, statut, extra = {}) => ({ id: `e${++n}`, dossier_id, operation_id: null, etape, statut, balle: ["en_cours", "en_attente", "bloquee"].includes(statut) ? "profero" : null, ...extra });
const finies = (d, jusqua) => ETAPES_PARCOURS.slice(0, jusqua).map((r) => e(d, r.cle, "terminee"));
const etapes = [
  ...finies("d1", 5), e("d1", "recherche", "en_cours", { prochaine_action: "Visiter trois biens", echeance: "2026-12-20" }),
  ...finies("d2", 7), e("d2", "financement", "bloquee", { blocage_motif: "Attente banque" }),
  ...finies("d3", 11),                                                     // tout terminé : « à clore ? », aucune étape en cours
  ...finies("d4", 3), e("d4", "analyse", "en_cours"),
];
const lignes = lignesAvancement({ dossiers, clients, etapes, taches: [], utilisateurs: [{ id: "u1", nom: "Conseiller fictif" }], aujourdhui: AUJ });
const res = F.friseCartes({ lignes, clients, aujourdhui: AUJ });
const carte = (id) => res.cartes.find((c) => c.dossierId === id);

test("la carte n'écrit rien : aucun accès base dans CrmFriseCartes ni dans le module pur", () => {
  for (const [nom, src] of [["CrmFriseCartes", COMP], ["friseCartes.mjs", MOD], ["MissionSurPlace", SP]]) {
    assert.ok(!/supabase/.test(src), `${nom} : aucun accès Supabase`);
    assert.ok(!/\.(update|insert|delete|upsert)\(/.test(src), `${nom} : aucune écriture`);
  }
  assert.ok(!/new Date\(\)|Date\.now\(/.test(MOD), "module pur : aucune horloge");
});

test("même panneau que l'Avancement : PanneauLateral + MissionSurPlace → CrmEtapePanneau → PanneauEtape", () => {
  assert.match(COMP, /import MissionSurPlace from "\.\/MissionSurPlace";/);
  assert.match(COMP, /import \{[^}]*\bPanneauLateral\b[^}]*\} from "\.\/ui";/);
  assert.match(COMP, /<PanneauLateral T=\{T\}/);
  assert.match(COMP, /<MissionSurPlace T=\{T\} dossier=\{\{ id: point\.dossierId, reference: point\.reference, enCours \}\} etapes=\{donnees\?\.etapes \|\| \[\]\}/);
  assert.match(COMP, /utilisateurs=\{donnees\?\.utilisateurs \|\| \[\]\} taches=\{donnees\?\.taches \|\| \[\]\} profil=\{profil\} etape=\{etape\} onEtape=\{onEtape\} onChange=\{onChange\}/);
  assert.match(SP, /<CrmEtapePanneau key=\{ligneEtape\.id\} T=\{T\} ligne=\{ligne\} cellule=\{\{ id: ligneEtape\.id, etape: ch\.cle \}\}/);
  assert.match(PA, /<PanneauEtape T=\{T\} cle=\{cellule\.etape\} enLigne /);
  assert.ok(!/<PanneauEtape |<CrmEtapePanneau /.test(COMP), "aucun panneau d'étape recopié dans la carte");
  // Lecture seule d'un dossier clos : `clos = !ligne.enCours` dans CrmEtapePanneau, enCours relu des lignes rechargées.
  assert.match(PA, /const clos = !ligne\.enCours;/);
  assert.match(COMP, /enCours=\{lignePoint \? !!lignePoint\.enCours : point\.enCours\}/);
});

test("une seule carte ouverte à la fois", () => {
  assert.match(COMP, /const \[point, setPoint\] = useState\(null\);/);
  assert.equal((COMP.match(/<PanneauPoint /g) || []).length, 1, "un seul panneau rendu");
  assert.match(COMP, /\{point && \(\s*<PanneauPoint /);
  assert.ok(!/setPoint\(\(?\[|points\b/.test(COMP), "pas de liste de cartes ouvertes");
  const o1 = F.ouvrirFaireLePoint(carte("d1"), 1);
  const o2 = F.ouvrirFaireLePoint(carte("d2"), 2);
  assert.notEqual(o1.dossierId, o2.dossierId);
  assert.ok(!Array.isArray(o1), "un objet, pas une liste");
  assert.equal(F.ouvrirFaireLePoint(null), null);
});

test("étape ouverte = étape en cours de la ligne d'Avancement (= etapeCourante de MissionSurPlace) ; aucune sans étape", () => {
  for (const c of res.cartes) {
    const l = lignes.find((x) => x.dossierId === c.dossierId);
    const o = F.ouvrirFaireLePoint(c, 1);
    const siennes = etapes.filter((x) => x.dossier_id === c.dossierId && !x.operation_id);
    assert.equal(o.etape, l.etapeActuelle?.cle ?? null, `${c.dossierId} : étape de la ligne`);
    assert.equal(o.etape, etapeCourante(siennes)?.etape ?? null, `${c.dossierId} : même étape que le chemin`);
  }
  assert.equal(F.ouvrirFaireLePoint(carte("d1"), 1).etape, "recherche");
  assert.equal(F.ouvrirFaireLePoint(carte("d2"), 1).etape, "financement");
  // Sans étape en cours (« à clore ? ») : aucune étape inventée, aucun formulaire ; le chemin dit « choisissez une étape ».
  const sans = F.ouvrirFaireLePoint(carte("d3"), 1);
  assert.equal(carte("d3").urgence.badge.libelle, "à clore ?");
  assert.equal(sans.etape, null);
  assert.equal(sans.gesteInitial, null);
  assert.match(SP, /Aucune étape en cours sur ce dossier : choisissez une étape dans le chemin pour l'ouvrir ici\./);
  // Étape inconnue du parcours : aucune étape ouverte non plus.
  const inconnue = F.friseCartes({ lignes: lignesAvancement({ dossiers: [dossier("d9", "c1")], clients, etapes: [e("d9", "etape_inconnue", "en_cours")], taches: [], utilisateurs: [], aujourdhui: AUJ }), clients, aujourdhui: AUJ }).cartes[0];
  assert.equal(F.ouvrirFaireLePoint(inconnue, 1).etape, null);
  assert.match(COMP, /setPoint\(o\); setEtapeOuverte\(o\?\.etape \?\? null\);/);
});

test("formulaire « Faire le point » ouvert d'emblée, sans statut présélectionné : gesteInitial relayé jusqu'à PanneauEtape", () => {
  assert.equal(F.GESTE_FAIRE_LE_POINT, "prochaine_action");
  for (const statut of ["a_venir", "en_cours", "en_attente", "bloquee", "terminee", "non_applicable"]) {
    const etape = { id: "x", statut, balle: "profero" };
    assert.ok(gestesDisponibles(etape).some((g) => g.cle === F.GESTE_FAIRE_LE_POINT), `${statut} : geste permis`);
    const o = ouvertureDepuisGeste(etape, F.GESTE_FAIRE_LE_POINT);
    assert.equal(o.mode, "point", `${statut} : ouvre « Faire le point »`);
    assert.equal(o.statut, statut, `${statut} : statut actuel, aucun changement présélectionné`);
  }
  const o = F.ouvrirFaireLePoint(carte("d1"), 7);
  assert.deepEqual(o.gesteInitial, { etape: "recherche", geste: "prochaine_action", n: 7 });
  // Relais : carte → MissionSurPlace (seulement pour l'étape nommée) → CrmEtapePanneau → PanneauEtape.
  assert.match(COMP, /gesteInitial=\{point\.gesteInitial\}/);
  assert.match(SP, /gesteInitial = null \}\) \{/);
  assert.match(SP, /gesteInitial=\{gesteInitial\?\.etape === ch\.cle \? gesteInitial : null\}/);
  assert.match(PA, /gesteInitial = null \}\) \{/);
  assert.match(PA, /onSuivanteDemarree=\{onSuivanteDemarree\} gesteInitial=\{gesteInitial\}/);
  assert.match(CARTE, /if \(!etape \|\| clos \|\| !gesteInitial\?\.geste\) return;/, "dossier clos : lecture seule (aucun formulaire)");
  // L'Avancement et la fiche client ne passent rien : comportement inchangé pour eux.
  for (const f of ["CrmAvancement", "FicheMissions"]) assert.ok(!/gesteInitial/.test(sansCommentaires(lire(`src/Invest/crm/${f}.jsx`))), f);
});

test("après un enregistrement : même rappel que l'Avancement, message gardé dans le panneau ouvert", () => {
  const rappel = /onChange=\{\(texte\) => \{ setMessage\(texte\); charger\(\); \}\}/g;
  assert.equal((V2.match(rappel) || []).length, 3, "Avancement, Frise & cartes et Archives (tâche 4 crm-frise-4-phases) : même rappel (message + relecture)");
  assert.match(V2, /vue === "frise" && <CrmFriseCartes [^>]*donnees=\{donnees\} profil=\{profil\} onChange=\{\(texte\) => \{ setMessage\(texte\); charger\(\); \}\}/);
  assert.match(COMP, /const apresEcriture = \(texte\) => \{ setMessage\(texte \|\| ""\); onChange\?\.\(texte\); \};/);
  assert.match(COMP, /onChange=\{apresEcriture\}/);
  assert.match(COMP, /data-message-point="oui"/);
  assert.match(PA, /const apres = \(message\) => \{ charger\(\); onChange\?\.\(message\); \};/);
  // Les cartes sont recalculées à partir des lignes relues (place et badge suivent le nouvel état).
  // Tâche 3 du projet crm-frise-4-phases : les phases relues par CrmV2 (`phases`) entrent aussi dans le calcul.
  assert.match(COMP, /useMemo\(\(\) => friseCartes\(\{ lignes, clients, aujourdhui, phases \}\), \[lignes, clients, aujourdhui, phases\]\)/);
});

test("en-tête du panneau : client, référence, « Fiche client → » (même navigation que la carte), « Fermer »", () => {
  assert.match(UI, /export function PanneauLateral\(\{ T, titre, onFermer, children, largeur = 760, sousTitre = null, actions = null \}\)/);
  assert.match(UI, /\{actions\}\s*<button className="inv-btn inv-btn-sm" onClick=\{onFermer\}>Fermer<\/button>/);
  assert.match(COMP, /titre=\{point\.client \|\| "Client sans nom"\} sousTitre=\{point\.reference \? `Dossier \$\{point\.reference\}` : "Dossier sans référence"\}/);
  assert.match(COMP, />Fiche client →<\/button>/);
  assert.match(COMP, /onFiche=\{\(\) => onClient\(point\.clientId, point\.dossierId\)\}/);
  assert.match(COMP, /onClick=\{\(\) => onClient\(c\.clientId, c\.dossierId\)\}/, "même navigation que « Fiche → » de la carte");
  const o = F.ouvrirFaireLePoint(carte("d1"), 1);
  assert.equal(o.client, carte("d1").client);
  assert.equal(o.reference, "REF-d1");
  assert.equal(o.clientId, "c1");
});

test("« Appeler » : lienTelephone (même service que le bandeau de la fiche), sinon « Pas de numéro » grisé + texte brut", () => {
  assert.match(MOD, /import \{ lienTelephone \} from "\.\/ficheOffres\.mjs";/);
  assert.ok(!/contactClient/.test(MOD), "plus d'autre service de téléphone pour la carte");
  for (const c of res.cartes) {
    const brut = clients.find((x) => x.id === c.clientId)?.telephone;
    assert.equal(c.appel, lienTelephone(String(brut ?? "").trim() || null), `${c.dossierId} : même lien que la fiche`);
  }
  assert.equal(carte("d1").appel, "tel:0700000001", "numéro suivi d'un texte : texte écarté");
  assert.equal(carte("d2").appel, null);
  assert.equal(carte("d2").telephoneLibelle, "Pas de numéro");
  assert.equal(carte("d2").telephoneBrut, "à demander");
  assert.match(F.infobulleSansNumero(carte("d2")), /« à demander »/);
  assert.equal(carte("d3").telephoneBrut, null);
  assert.equal(F.infobulleSansNumero(carte("d3")), "Téléphone non renseigné");
  assert.match(COMP, /href=\{c\.appel\} data-appeler-carte="oui"/);
  assert.match(COMP, /<span title=\{infobulleSansNumero\(c\)\}/);
  assert.match(COMP, /disabled data-appeler-carte="sans-numero" style=\{\{ opacity: \.55/);
});

test("workflow : une étape dans un lot rapides-*, if: !cancelled()", () => {
  const i = WF.indexOf("node scripts/verif-crm-carte-faire-le-point.mjs");
  assert.ok(i > 0, "étape présente");
  assert.equal(WF.split("node scripts/verif-crm-carte-faire-le-point.mjs").length, 2, "une seule étape");
  const lot = [...WF.slice(0, i).matchAll(/^  ([a-z0-9-]+):$/gm)].pop()[1];
  assert.match(lot, /^rapides-/);
  assert.match(WF.slice(WF.lastIndexOf("- name:", i), i), /if: \$\{\{ !cancelled\(\) \}\}/);
});

// Correctif du 17/12/2026 (capture de Matthieu : panneau « Faire le point » coupé à gauche). Une grille sans
// colonne bornée s'élargit à la largeur du chemin d'étapes (~1 000 px) : le panneau défilait de côté et la mise
// au point du champ le décalait vers la droite. La colonne est bornée, le panneau ne défile jamais de côté.
test("panneau « Faire le point » : jamais plus large que l'écran", () => {
  const F = readFileSync(new URL("../src/Invest/crm/CrmFriseCartes.jsx", import.meta.url), "utf8");
  const U = readFileSync(new URL("../src/Invest/crm/ui.jsx", import.meta.url), "utf8");
  assert.match(F, /data-panneau-faire-le-point=\{point\.dossierId\} style=\{\{ display: "grid", gridTemplateColumns: "minmax\(0,1fr\)"/);
  assert.match(U, /overflowY: "auto", overflowX: "hidden"/);
});

if (echecs) { console.error(`\n${echecs} vérification(s) en échec`); process.exit(1); }
console.log("\nToutes les vérifications réussies (exemple issu des tests, données fictives)");
