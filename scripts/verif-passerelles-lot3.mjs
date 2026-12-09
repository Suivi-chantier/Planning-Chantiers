// Vérifie le lot 3 du projet « Passerelles Invest ↔ Rénovation » (l'Invest
// suit les travaux d'un bien transmis) : module de lecture unique
// src/Invest/travauxRenovation.mjs (chiffres = fonctions Rénovation
// existantes, aucun recalcul), « non calculable » / « devis non signé » visibles,
// jamais de coût côté Invest, règle « tous terminés » et date proposée,
// destinataire des notifications (Q10), dédoublonnage, et garde-fous du code
// (interrupteur, lecture seule de la Rénovation, tâche du dispatcher, aucune
// date de fin prévue, aucune migration, aucun droit touché).
//
// Toutes les personnes, opérations, chantiers et montants ci-dessous sont des
// exemples issus des tests, données fictives. Aucun réseau, aucune base.
//   node scripts/verif-passerelles-lot3.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as R from "../src/Invest/travauxRenovation.mjs";
import { facturationLogement, agregerFacturationOperation } from "../src/Renovation/facturationOperation.mjs";
import { computeChantierFinance } from "../src/chantierFinance.mjs";
import { agregerOperation } from "../src/Renovation/operationExportModele.mjs";
import { statutOperation } from "../src/Renovation/statutsChantier.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
let n = 0;
const test = async (nom, f) => { await f(); n++; console.log("ok -", nom); };

// ─── Exemples issus des tests, données fictives ─────────────────────────────
const OP = { id: "op-1", nom: "Opération Fictive", charge_affaires_id: "u-ca", charge_affaires_nom: "Chargé Fictif", invest_bien_id: "b-1", invest_client_id: "cl-1" };
const ouvrages = (av, prix) => [{ libelle: "Ouvrage A", prix_ht: prix, taches: [{ avancement: av, heures_estimees: 4 }] }];
const PH = (chantierId, av, prix, meta = {}) => ({ id: `ph-${chantierId}`, chantier_id: chantierId, chantier_nom: chantierId, ouvrages: ouvrages(av, prix), plan_travaux: { meta } });
const CH = (id, statut, o = {}) => ({ id, nom: `Logement ${id}`, operation_id: OP.id, statut, archive_le: null, ...o });
const signe = (id) => ({ chantier_id: id, etape_id: "devis_signe", etat: { fait: true, date: "2026-10-01" } });
const reception = (id, date) => ({ chantier_id: id, etape_id: "reception_pv", etat: { fait: true, donnees: { date } } });
const FACT = (id, ligne, ht, encaissee) => ({ id: `f-${id}-${ligne}`, chantier_id: id, ligne_id: ligne, montant_ht: ht, statut: encaissee ? "encaissee" : "emise", source: "manuel" });

const CHANTIERS = [CH("c1", "en_cours"), CH("c2", "en_cours"), CH("c3", "a_l_etude"), CH("c4", "termine", { charge_affaires_id: "u-2", charge_affaires_nom: "Autre Chargé" }), CH("c5", "en_cours", { archive_le: "2026-11-01" })];
const PHASAGES = [PH("c1", 50, 10000), PH("c2", 100, 30000), PH("c3", 0, 5000), PH("c4", 100, 20000)];
const LIGNES_CV = { c1: [signe("c1")], c2: [], c4: [signe("c4")] };
const FACTURES = { c1: [FACT("c1", "acompte", 5000, true)], c2: [FACT("c2", "acompte", 15000, false)], c4: [FACT("c4", "acompte", 10000, true), FACT("c4", "demarrage", 4000, true)] };

/** Exactement ce que fait le hook useFacturationOperation de l'onglet Facturation (un appel par logement, puis le total). */
function facturationCommeRenovation(chantiers, phasages, lignes = LIGNES_CV) {
  return agregerFacturationOperation(chantiers.map((c) => facturationLogement({
    chantier: c, phasages, lignesCycleVie: lignes[c.id] || [], facturesManuelles: FACTURES[c.id] || [], facturesProgbat: [], reglementsProgbat: [],
  })));
}
const eur = (x) => `${Math.round(parseFloat(x) || 0).toLocaleString("fr-FR")} €`;

// ─── 1. Devis signé (Q8) ────────────────────────────────────────────────────
await test("1. devis signé = étape « Devis signé » validée (table du cycle de vie, sinon ancien cycle du phasage)", () => {
  assert.equal(R.devisSigne({ lignes: [signe("x")] }), true);
  assert.equal(R.devisSigne({ lignes: [] }), false);
  assert.equal(R.devisSigne({ lignes: [], meta: { cycle_vie_etapes: { devis_signe: { fait: true } } } }), true, "ancien cycle repris");
  assert.equal(R.devisSigne({ lignes: [{ chantier_id: "x", etape_id: "devis_signe", etat: { fait: false } }], meta: { cycle_vie_etapes: { devis_signe: { fait: true } } } }), false, "la table prime");
  assert.equal(R.devisSigne({ lignes: [{ chantier_id: "x", etape_id: "devis_envoye", etat: { fait: true } }] }), false);
});

// ─── 2. Mêmes chiffres que la Rénovation ────────────────────────────────────
const fact = facturationCommeRenovation(CHANTIERS.filter((c) => !c.archive_le), PHASAGES);
const vue = R.assemblerTravaux({ operation: OP, chantiers: CHANTIERS, phasages: PHASAGES, lignesCycleVie: LIGNES_CV, facturation: fact, eur });

await test("2. montants par chantier = facturationLogement (ref, facturé, encaissé) ; devis non signé affiché tel quel", () => {
  const parId = Object.fromEntries(fact.pris.concat(fact.exclus).map((l) => [l.id, l]));
  const c1 = vue.chantiers.find((c) => c.id === "c1");
  assert.equal(c1.devis.montant, parId.c1.ref);
  assert.equal(c1.facture.montant, parId.c1.bandeau.emis);
  assert.equal(c1.encaisse.montant, parId.c1.bandeau.encaisse);
  assert.equal(c1.devis.texte, eur(parId.c1.ref), "même mise en forme");
  assert.ok(parId.c1.ref > 0 && parId.c1.bandeau.emis === 5000 && parId.c1.bandeau.encaisse === 5000, "cas non trivial");
  const c2 = vue.chantiers.find((c) => c.id === "c2");
  assert.equal(c2.devisSigne, false);
  assert.equal(c2.devis.texte, "devis non signé");
  assert.equal(c2.devis.montant, null, "jamais 0 € à la place d'un devis non signé");
  assert.equal(c2.facture.montant, parId.c2.bandeau.emis, "le facturé reste affiché");
  const c3 = vue.chantiers.find((c) => c.id === "c3");
  assert.equal(c3.devis.texte, "devis non signé");
  assert.match(c3.facture.texte, /pas de facturation : à l'étude/, "raison de la Rénovation, telle quelle");
  assert.ok(!vue.chantiers.some((c) => c.id === "c5"), "chantier archivé écarté");
});
await test("3. totaux : facturé / encaissé = total de agregerFacturationOperation ; devis signé = même fonction sur les seuls devis signés", () => {
  assert.equal(vue.totaux.facture.montant, fact.total.emis);
  assert.equal(vue.totaux.encaisse.montant, fact.total.encaisse);
  const signes = fact.pris.filter((l) => ["c1", "c4"].includes(l.id));
  assert.equal(vue.totaux.devis.montant, agregerFacturationOperation(signes).total.ref);
  assert.match(vue.totaux.devis.detail, /2 devis signés ; 1 logement au devis non signé, non compté/);
  const lu = R.assemblerTravaux({ operation: OP, chantiers: CHANTIERS, phasages: PHASAGES, lignesCycleVie: LIGNES_CV, facturation: null, eur });
  assert.equal(lu.totaux.pret, false, "lecture en cours : rien n'est affiché comme un zéro");
  assert.equal(lu.chantiers[0].devis.texte, "…");
  const ko = R.assemblerTravaux({ operation: OP, chantiers: CHANTIERS, phasages: PHASAGES, lignesCycleVie: LIGNES_CV, facturation: null, erreurFacturation: "réseau", eur });
  assert.match(ko.totaux.facture.texte, /facturation illisible : réseau/);
  const incomplet = facturationCommeRenovation([CH("z1", "en_cours"), CH("z2", "en_cours")], [PH("z1", 10, 1000)]);
  const v2 = R.assemblerTravaux({ operation: OP, chantiers: [CH("z1", "en_cours"), CH("z2", "en_cours")], phasages: [PH("z1", 10, 1000)], facturation: incomplet, eur });
  assert.equal(v2.totaux.facture.texte, "total incomplet");
  assert.match(v2.totaux.facture.detail, /Logement z2/);
});
await test("4. avancement : brut.avancementChantier de computeChantierFinance ; opération = agregerOperation ; « non calculable », jamais 0 %", () => {
  const c1 = vue.chantiers.find((c) => c.id === "c1");
  assert.equal(c1.avancement.valeur, computeChantierFinance({ phasage: PHASAGES[0] }).brut.avancementChantier);
  const fin = {};
  for (const p of [PHASAGES[0], PHASAGES[1], PHASAGES[3]]) fin[p.chantier_id] = { finance: computeChantierFinance({ phasage: p }) };
  const agg = agregerOperation(CHANTIERS.filter((c) => !c.archive_le), fin, []);
  assert.equal(vue.avancement.valeur, agg.avancement, "même moyenne pondérée que la page Opération");
  assert.equal(vue.avancement.texte, `${agg.avancement}%`);
  assert.equal(vue.chantiers.find((c) => c.id === "c3").avancement.texte, "non calculable", "à l'étude : hors chiffres");
  assert.equal(R.avancementLogement(CH("x", "en_cours"), []).texte, "non calculable");
  assert.equal(R.avancementLogement(CH("x", "en_cours"), [PH("x", 10, 1), PH("x", 20, 1)]).raison, "2 phasages reliés à ce logement");
  assert.equal(R.avancementLogement(CH("x", "en_cours"), [{ id: "p", chantier_id: "x", ouvrages: [], plan_travaux: {} }]).texte, "non calculable", "ancien format : pas de 0 %");
  const sans = R.assemblerTravaux({ operation: OP, chantiers: [CH("y", "planifie")], phasages: [], facturation: facturationCommeRenovation([CH("y", "planifie")], []), eur });
  assert.equal(sans.avancement.texte, "non calculable");
  assert.equal(sans.avancement.valeur, null);
});
await test("5. statuts et chargé d'affaires : libellés de statutsChantier, statutOperation, chargeAffairesEffectif", () => {
  assert.deepEqual(vue.chantiers.map((c) => c.statut.label), ["En cours", "En cours", "À l'étude", "Terminé"]);
  assert.equal(vue.statut.label, statutOperation(CHANTIERS).label);
  assert.equal(vue.chantiers.find((c) => c.id === "c4").chargeAffaires, "Autre Chargé", "celui du chantier prime");
  assert.equal(vue.chantiers.find((c) => c.id === "c1").chargeAffaires, "Chargé Fictif");
  const vide = R.assemblerTravaux({ operation: OP, chantiers: [], facturation: { pris: [], exclus: [], incomplet: [], total: null, aucunLogement: true }, eur });
  assert.equal(vide.aucunChantier, true);
  assert.equal(vide.statut.label, "Sans chantier");
});
await test("6. Q5 : aucune heure, main-d'œuvre, achat, marge ni coût réel dans ce que le module renvoie", () => {
  const cles = new Set();
  const parcourir = (o) => { if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) { cles.add(k); parcourir(v); } };
  parcourir(vue);
  parcourir(R.avancementLogement(CHANTIERS[0], PHASAGES));
  for (const p of PHASAGES.filter((x) => x.chantier_id !== "c3")) {
    const brut = computeChantierFinance({ phasage: p }).brut;
    const a = R.avancementLogement(CHANTIERS.find((c) => c.id === p.chantier_id), PHASAGES);
    assert.equal(a.valeur, brut.avancementChantier, "même avancement que computeChantierFinance");
    assert.equal(a.poids, brut.prixHTChantier, "même poids (vendu HT) que computeChantierFinance");
  }
  const interdit = /marge|cout|coût|heure|mo(Reel|Prev)|achat|^mat|^fg|pointage|commande|debours|production|derive/i;
  assert.deepEqual([...cles].filter((k) => interdit.test(k)), []);
  assert.ok(!/marge|coût|heures?\b|main-d/i.test(JSON.stringify(vue)), "aucun texte de coût");
});

// ─── 3. « Tous terminés » et date proposée ──────────────────────────────────
await test("7. tous terminés = statutOperation « Terminée » : au moins un terminé, perdus exclus, aucun à l'étude ni en cours", () => {
  const e = (cs) => R.etatTravaux({ chantiers: cs }).termines;
  assert.equal(e([CH("a", "termine"), CH("b", "termine")]), true);
  assert.equal(e([CH("a", "termine"), CH("b", "perdu")]), true, "perdus exclus");
  assert.equal(e([CH("a", "termine"), CH("b", "a_l_etude")]), false, "un devis complémentaire à l'étude bloque");
  assert.equal(e([CH("a", "termine"), CH("b", "en_pause")]), false);
  assert.equal(e([CH("a", "termine"), CH("b", null)]), false, "sans statut = Planifié");
  assert.equal(e([CH("a", "perdu")]), false, "tous perdus : pas de fin de travaux");
  assert.equal(e([]), false, "aucun chantier");
  assert.equal(e([CH("a", "termine"), CH("b", "en_cours", { archive_le: "2026-01-01" })]), true, "archivé écarté");
  assert.equal(R.etatTravaux({ chantiers: [CH("a", "planifie"), CH("b", "en_cours")] }).demarres, true);
  assert.equal(R.etatTravaux({ chantiers: [CH("a", "planifie"), CH("b", "a_l_etude")] }).demarres, false);
});
await test("8. fin des travaux proposée : date de réception la plus tardive ; sinon sans date et on dit pourquoi ; rien sans acquisition ou si déjà saisie", () => {
  const cs = [CH("a", "termine"), CH("b", "termine"), CH("p", "perdu")];
  const acq = { id: "acq", travaux_fin_le: null };
  const p = R.propositionFinTravaux({ acquisition: acq, chantiers: cs, lignesCycleVie: { a: [reception("a", "2026-11-03")], b: [reception("b", "2026-11-20")] } });
  assert.equal(p.date, "2026-11-20");
  assert.match(p.raison, /20\/11\/2026/);
  const sansDate = R.propositionFinTravaux({ acquisition: acq, chantiers: cs, lignesCycleVie: { a: [reception("a", "2026-11-03")] } });
  assert.equal(sansDate.date, null, "une date manque : rien de pré-rempli");
  assert.match(sansDate.raison, /non renseignée pour : Logement b/);
  assert.equal(R.propositionFinTravaux({ acquisition: null, chantiers: cs }), null);
  assert.equal(R.propositionFinTravaux({ acquisition: { travaux_fin_le: "2026-12-01" }, chantiers: cs }), null);
  assert.equal(R.propositionFinTravaux({ acquisition: acq, chantiers: [CH("a", "termine"), CH("b", "en_cours")] }), null);
});

// ─── 4. Destinataire (Q10) et notifications ─────────────────────────────────
const UTIL = [
  { id: "u-tom", nom: "Conseiller Un", email: "un@exemple.test", role: "commercial", actif: true },
  { id: "u-adm", nom: "Admin Deux", email: "deux@exemple.test", role: "admin", actif: true },
];
await test("9. destinataire : conseiller du bien, sinon de l'acquéreur, sinon message visible ; « admin » = administrateurs seulement", () => {
  let d = R.destinataireInvest({ bien: { conseiller_profero: "Conseiller Un" }, acquereur: { conseiller: "Admin Deux" }, utilisateurs: UTIL, position: "tous" });
  assert.equal(d.utilisateur.id, "u-tom");
  d = R.destinataireInvest({ bien: { conseiller_profero: "" }, acquereur: { conseiller: "Admin Deux" }, utilisateurs: UTIL, position: "tous" });
  assert.equal(d.utilisateur.id, "u-adm");
  assert.equal(d.source, "conseiller_acquereur");
  d = R.destinataireInvest({ bien: { conseiller_profero: "Inconnu Total" }, acquereur: { conseiller: "Admin Deux" }, utilisateurs: UTIL, position: "tous" });
  assert.equal(d.utilisateur.id, "u-adm", "introuvable → acquéreur");
  d = R.destinataireInvest({ bien: {}, acquereur: null, utilisateurs: UTIL, position: "tous" });
  assert.equal(d.ok, false);
  assert.equal(d.message, "notification sans destinataire : conseiller non renseigné.");
  d = R.destinataireInvest({ bien: { conseiller_profero: "Conseiller Un" }, acquereur: null, utilisateurs: UTIL, position: "admin" });
  assert.equal(d.ok, false, "non-admin en position « admin »");
  assert.match(d.message, /^notification sans destinataire : conseiller non renseigné \(Conseiller Un : interrupteur en « Admins seulement/);
  d = R.destinataireInvest({ bien: { conseiller_profero: "Texte Libre" }, utilisateurs: null });
  assert.equal(d.ok, true);
  assert.equal(d.verifie, false, "navigateur : nom affiché, compte vérifié par la tâche");
  assert.equal(R.destinataireInvest({ bien: { conseiller_profero: "X" }, utilisateurs: UTIL, position: "coupe" }).bloque, "coupe");
});
await test("10. notifications : trois événements, une fois par événement et par opération ; coupé = rien ; ligne de la cloche Invest", () => {
  const base = {
    operations: [{ ...OP }], chantiers: [CH("c1", "en_cours"), CH("c4", "termine")], phasages: [], lignesCycleVie: { c1: [signe("c1")] },
    biens: [{ id: "b-1", adresse: "1 rue Fictive", ville: "Villefictive", conseiller_profero: "Conseiller Un" }], clients: [], utilisateurs: UTIL,
    // opération déjà connue sans événement (passage de référence fait) : ses événements sont nouveaux
    reglageModifieLe: "2026-12-01T08:00:00Z", memoire: { modifieLe: "2026-12-01T08:00:00Z", operations: { "op-1": [] } },
  };
  const p = R.planNotificationsTravaux({ ...base, position: "tous" });
  assert.deepEqual(p.aEnvoyer.map((x) => x.evenement), ["devis_signe", "travaux_demarres"]);
  const l = p.aEnvoyer[0].ligne;
  assert.equal(l.recipient, "Conseiller Un");
  assert.equal(l.linked_entity_type, "bien");
  assert.equal(l.linked_entity_id, "b-1", "un clic ouvre la fiche du bien");
  assert.equal(l.action_id, R.cleEvenementTravaux("op-1", "devis_signe"));
  assert.equal(l.source_module, R.SOURCE_NOTIFICATIONS_TRAVAUX);
  assert.deepEqual(p.aEnvoyer[0].complement, { destinataire_id: "u-tom", cle_etat: l.action_id });
  const deja = R.planNotificationsTravaux({ ...base, position: "tous", dejaEnvoyees: p.aEnvoyer.map((x) => x.cle) });
  assert.equal(deja.aEnvoyer.length, 0, "déjà envoyées : rien de nouveau");
  const fini = R.planNotificationsTravaux({ ...base, chantiers: [CH("c1", "termine"), CH("c4", "termine")], position: "tous", dejaEnvoyees: p.aEnvoyer.map((x) => x.cle) });
  assert.deepEqual(fini.aEnvoyer.map((x) => x.evenement), ["travaux_termines"]);
  assert.equal(R.planNotificationsTravaux({ ...base, position: "coupe" }).aEnvoyer.length, 0);
  const admin = R.planNotificationsTravaux({ ...base, position: "admin" });
  assert.equal(admin.aEnvoyer.length, 0, "position « admin » : un commercial n'est jamais notifié");
  assert.equal(admin.sansDestinataire.length, 2);
  const sans = R.planNotificationsTravaux({ ...base, biens: [{ id: "b-1" }], position: "tous" });
  assert.match(sans.sansDestinataire[0].message, /notification sans destinataire : conseiller non renseigné/);
  assert.equal(R.planNotificationsTravaux({ ...base, operations: [{ ...OP, archive_le: "2026-12-01" }], position: "tous" }).aEnvoyer.length, 0);
});

// ─── 5. Garde-fous du code ──────────────────────────────────────────────────
function fichiers(dir) {
  const out = [];
  for (const nom of readdirSync(join(racine, dir))) {
    const rel = `${dir}/${nom}`;
    if (statSync(join(racine, rel)).isDirectory()) out.push(...fichiers(rel));
    else if (/\.(js|jsx|mjs)$/.test(nom)) out.push(rel);
  }
  return out;
}
const SRC = fichiers("src");
const LOT3 = ["src/Invest/travauxRenovation.mjs", "src/Invest/travauxRenovation.js", "src/Invest/travauxRenovationDonnees.js", "src/Passerelles/TravauxRenovationInvest.jsx"];
const UI_INVEST = ["src/Invest/travauxRenovationDonnees.js", "src/Passerelles/TravauxRenovationInvest.jsx", "src/Invest/dossiers/MissionTravaux.jsx"];

await test("11. module pur : ni base, ni horloge ; façade .js ; de chantierFinance, seules les briques de l'avancement", () => {
  const pur = sansCommentaires(lire("src/Invest/travauxRenovation.mjs"));
  assert.ok(!/supabase|Date\.now|new Date\(|fetch\(/.test(pur));
  assert.match(lire("src/Invest/travauxRenovation.js"), /export \* from "\.\/travauxRenovation\.mjs";/);
  const imp = pur.match(/import \{([^}]*)\} from "\.\.\/chantierFinance\.mjs";/);
  assert.ok(imp, "import de chantierFinance explicite");
  assert.deepEqual(imp[1].split(",").map((x) => x.trim()).filter(Boolean), ["avancementChantier", "prixHTOuvrage"]);
  assert.ok(!/computeChantierFinance/.test(pur), "aucun calcul de coût chargé");
  for (const f of UI_INVEST) assert.ok(!/chantierFinance/.test(sansCommentaires(lire(f))), `${f} n'importe pas chantierFinance`);
});
await test("12. Invest : jamais de pointages, commandes, achats, coûts ; Rénovation en lecture seule", () => {
  const tout = [...LOT3, "src/Invest/dossiers/MissionTravaux.jsx", "api/_cron/cron-passerelles-travaux.js"].map((f) => sansCommentaires(lire(f))).join("\n");
  assert.ok(!/from\(\s*["'`](pointages|commandes|commande_lignes|achats[a-z_]*|chantier_achats|factures_fournisseurs)["'`]/.test(tout), "aucune table de coûts lue");
  assert.ok(!/from\(\s*["'`](operations|chantiers|clients|phasages|chantier_factures_client|chantier_factures_reglements|chantier_cycle_vie)["'`]\s*\)\s*\.\s*(insert|update|upsert|delete)/.test(tout), "Rénovation en lecture seule");
  assert.ok(!/\.(insert|update|upsert|delete)\(/.test(LOT3.map((f) => sansCommentaires(lire(f))).join("\n")), "les fichiers du lot 3 n'écrivent rien");
  const ui = UI_INVEST.map((f) => sansCommentaires(lire(f))).join("\n");
  assert.ok(!/margeChantier|coutMO|moReel|coutMat|heuresReelles|margeAvancement|\.marge\b|Coût réel|Marge/.test(ui), "aucun champ de coût affiché");
  const cd = sansCommentaires(lire("src/Renovation/chantiersDonnees.js"));
  assert.match(cd, /const COLS_CHANTIER_SUIVI_INVEST = "id, operation_id, nom, statut, ordre, created_at, archive_le, client_id, charge_affaires_id, charge_affaires_nom";/);
  assert.match(cd, /\.from\("chantiers"\)\.select\(COLS_CHANTIER_SUIVI_INVEST\)\.eq\("operation_id", operation\.id\)/, "seulement les chantiers de l'opération du bien");
  assert.match(cd, /\.from\("operations"\)\.select\(COLS_LIEN_INVEST\)\.eq\("invest_bien_id", bienId\)/, "seulement l'opération du bien");
  const don = sansCommentaires(lire("src/Invest/travauxRenovationDonnees.js"));
  assert.match(don, /\.from\("phasages"\)\.select\(COLS_PHASAGE\)\.in\("chantier_id", ids\)/, "seulement les phasages de ces chantiers");
  assert.match(don, /chargerCycleVie\(ids\)/, "lecteur existant du cycle de vie");
});
await test("13. même service que la Rénovation : facturation par useFacturationOperation, montants par eurFacturation", () => {
  const ui = sansCommentaires(lire("src/Passerelles/TravauxRenovationInvest.jsx"));
  assert.match(ui, /import \{ useFacturationOperation, eurFacturation \} from "\.\.\/Renovation\/FacturationOperation\.jsx";/);
  assert.match(ui, /useFacturationOperation\(\{ chantiersOp: chantiers, tousPhasages: phasages, phasagesCharges: charge, actif: charge && chantiers\.length > 0 \}\)/);
  assert.match(ui, /eur: eurFacturation/);
  assert.ok(!/\.reduce\(/.test(ui), "aucune addition dans l'écran");
  const pur = sansCommentaires(lire("src/Invest/travauxRenovation.mjs"));
  assert.ok(!/\.reduce\(/.test(pur), "aucune addition dans le module : agregerFacturationOperation et agregerOperation font les sommes");
});
await test("14. interrupteur : coupé ou fermé = rien de monté, rien de lu ; bien non transmis = rien", () => {
  const ui = sansCommentaires(lire("src/Passerelles/TravauxRenovationInvest.jsx"));
  assert.match(ui, /const actif = usePasserellesActives\(profil\);\s*const \{ charge, donnees \} = useTravauxDuBien\(bienId, actif && !!bienId\);/);
  assert.match(ui, /if \(!suivi\.actif \|\| !suivi\.charge\) return null;\s*if \(!suivi\.lie && !suivi\.donnees\?\.erreur\) return null;/);
  const don = sansCommentaires(lire("src/Invest/travauxRenovationDonnees.js"));
  assert.match(don, /if \(!cle\) \{ setEtat\(\{ cle: "", donnees: null \}\); return undefined; \}/, "fermé : aucune requête");
  const biens = sansCommentaires(lire("src/Invest/Biens.jsx"));
  assert.equal((biens.match(/<TravauxRenovationBien T=\{T\} bienId=\{bien\.id\} profil=\{profil\} \/>/g) || []).length, 1);
  const usages = SRC.filter((f) => /<TravauxRenovationBien\b|<BlocTravauxRenovation\b/.test(sansCommentaires(lire(f)))).sort();
  assert.deepEqual(usages, ["src/Invest/Biens.jsx", "src/Invest/dossiers/MissionTravaux.jsx", "src/Passerelles/TravauxRenovationInvest.jsx"]);
});
await test("15. onglet Travaux : lien + bloc à la place du nom de chantier, ancienne saisie gardée et affichée, fin des travaux par le chemin d'écriture existant", () => {
  const mt = sansCommentaires(lire("src/Invest/dossiers/MissionTravaux.jsx"));
  assert.match(mt, /const suivi = useSuiviTravauxBien\(a\?\.bien_id \|\| null, profil\);/);
  assert.match(mt, /t\.mode === "profero" && !lie && <Champ T=\{T\} libelle="Chantier \(nom\)">/, "le champ disparaît seulement si le bien est lié");
  assert.match(mt, /chantier: f\.chantier\.trim\(\)/, "le texte saisi est réécrit tel quel, jamais effacé");
  assert.match(mt, /Ancienne saisie : \{t\.chantier\}/);
  assert.match(mt, /const verif = erreursAcquisition\(\{ \.\.\.a, \.\.\.patch, budget_travaux: budget \?\? "" \}\);\s*if \(verif\.length\) throw new Error\(verif\.join\(" "\)\);/, "contraintes de dates et message de refus");
  assert.match(mt, /await ecrireAcquisition\(\{ travaux_fin_le: dateFinProposee \}\);/);
  assert.match(mt, /propFin && a && modifiable &&/, "seulement avec une acquisition");
  assert.equal((mt.match(/from\("invest_dossier_acquisitions"\)\.update\(/g) || []).length, 2, "aucun nouveau chemin d'écriture");
});
await test("16. Q9 : aucune date de fin prévue (ni planning, ni Bilan Semaine) côté Invest", () => {
  const tout = [...LOT3, "src/Invest/dossiers/MissionTravaux.jsx"].map((f) => sansCommentaires(lire(f))).join("\n");
  assert.ok(!/finPrevisionnelle|fin_prevue|fin prévue|bilan_semaine|bilanSemaine|simulation|planning/i.test(tout));
});
await test("17. tâche planifiée : dans le dispatcher, interrupteur lu d'abord, écritures = cloche Invest + mémoire des événements vus ; aucune fonction Vercel ajoutée", () => {
  const disp = lire("api/cron-dispatcher.js");
  assert.match(disp, /require\("\.\/_cron\/cron-passerelles-travaux\.js"\)/);
  assert.match(disp, /passerelles_travaux: \{\s*fenetre: \(t\) =>/);
  const job = sansCommentaires(lire("api/_cron/cron-passerelles-travaux.js"));
  assert.ok(job.indexOf('lireInterrupteurPasserelles(cfg?.value ?? null)') < job.indexOf('.from("operations")'));
  assert.ok(job.indexOf('if (position === "coupe") return') < job.indexOf('R.CLE_MEMOIRE_TRAVAUX'), "coupé : la mémoire n'est ni lue ni écrite");
  assert.match(job, /if \(position === "coupe"\) return/);
  const ecritures = job.match(/\.from\([^)]*\)\.(upsert|insert|update|delete)\(/g) || [];
  assert.equal(ecritures.length, 3, ecritures.join(" | "));
  assert.equal(ecritures.filter((e) => /from\(TABLE\)\.insert\(/.test(e)).length, 2, "cloche Invest (avec / sans colonnes de la migration)");
  assert.equal(ecritures.filter((e) => /from\("planning_config"\)\.upsert\(/.test(e)).length, 1, "mémoire des événements vus");
  assert.match(job, /\.upsert\(\{ key: R\.CLE_MEMOIRE_TRAVAUX, value \}/, "seule clé planning_config écrite : la mémoire");
  assert.match(job, /if \(!simulation\) \{\s*const value = R\.memoireApresEnvoi/, "simulation : mémoire non écrite");
  assert.match(job, /const TABLE = "invest_action_notifications";/);
  assert.match(job, /if \(simulation\) \{ resultat\.detail\.push\(ligne\); continue; \}/);
  assert.ok(!/appelerSendPush|send-push|webpush/.test(job), "cloche seulement, pas de téléphone");
  const fonctions = readdirSync(join(racine, "api")).filter((f) => !f.startsWith("_") && f.endsWith(".js"));
  assert.ok(fonctions.length <= 11, `${fonctions.length} fonctions Vercel`);
});
await test("18. aucun droit touché, aucune migration du lot 3, journal des mises à jour", () => {
  const tout = [...LOT3, "api/_cron/cron-passerelles-travaux.js"].map((f) => sansCommentaires(lire(f))).join("\n");
  assert.ok(!/from\s+["'](\.\.\/)+access(\.js)?["']/.test(tout));
  assert.ok(!/invest_dossier_etapes|progbat-|\.rpc\(/i.test(tout));
  assert.deepEqual(readdirSync(join(racine, "supabase/migrations")).filter((f) => /passerelles_travaux|passerelles_suivi/.test(f)), []);
  assert.ok(existsSync(join(racine, "supabase/migrations/20261209163456_invest_notifications_destinataire.sql")), "dédoublonnage par index : migration appliquée le 09/12/2026, réutilisée");
  assert.ok(!existsSync(join(racine, "supabase/migrations/20261203120000_invest_notifications_destinataire.sql")), "ancien numéro : fichier renommé");
  const j = lire("src/Renovation/journalMaj.js");
  assert.match(j, /Passerelles Invest ↔ Rénovation : l'Invest suit les travaux d'un bien transmis \(désactivé par défaut\)/);
  assert.match(j, /interrupteur « Passerelles Invest »/);
});

await test("19. passé : premier passage, opération transmise déjà avancée, interrupteur rouvert = mémorisé SANS notification ; seuls les événements suivants notifient", () => {
  const base = {
    operations: [{ ...OP }], chantiers: [CH("c1", "en_cours")], phasages: [], lignesCycleVie: { c1: [signe("c1")] },
    biens: [{ id: "b-1", conseiller_profero: "Conseiller Un" }, { id: "b-2", conseiller_profero: "Conseiller Un" }], clients: [], utilisateurs: UTIL,
    position: "tous", reglageModifieLe: "2026-12-01T08:00:00Z",
  };
  // a) tout premier passage : aucune mémoire → rien envoyé, deux événements mémorisés
  const p1 = R.planNotificationsTravaux({ ...base, memoire: null });
  assert.equal(p1.reference, true);
  assert.equal(p1.aEnvoyer.length, 0, "pas de rafale au premier passage");
  assert.deepEqual(p1.silencieux.map((x) => x.evenement), ["devis_signe", "travaux_demarres"]);
  const m1 = R.lireMemoireTravaux(R.memoireApresEnvoi({ plan: p1, ecrits: [], reglageModifieLe: base.reglageModifieLe }));
  assert.deepEqual(m1.operations, { "op-1": ["devis_signe", "travaux_demarres"] });
  // b) passage suivant, rien de neuf → rien ; puis fin des travaux → UNE notification
  assert.equal(R.planNotificationsTravaux({ ...base, memoire: m1 }).aEnvoyer.length, 0);
  const p2 = R.planNotificationsTravaux({ ...base, chantiers: [CH("c1", "termine")], memoire: m1 });
  assert.equal(p2.reference, false);
  assert.deepEqual(p2.aEnvoyer.map((x) => x.evenement), ["travaux_termines"]);
  const m2 = R.lireMemoireTravaux(R.memoireApresEnvoi({ plan: p2, ecrits: [p2.aEnvoyer[0].cle], reglageModifieLe: base.reglageModifieLe }));
  assert.deepEqual(m2.operations["op-1"], ["devis_signe", "travaux_demarres", "travaux_termines"]);
  assert.equal(R.planNotificationsTravaux({ ...base, chantiers: [CH("c1", "termine")], memoire: m2 }).aEnvoyer.length, 0, "une seule fois");
  // c) envoi raté (ni écrit ni 23505) : non mémorisé, retenté au passage suivant
  const m2rate = R.lireMemoireTravaux(R.memoireApresEnvoi({ plan: p2, ecrits: [], reglageModifieLe: base.reglageModifieLe }));
  assert.deepEqual(R.planNotificationsTravaux({ ...base, chantiers: [CH("c1", "termine")], memoire: m2rate }).aEnvoyer.map((x) => x.evenement), ["travaux_termines"]);
  // d) opération transmise plus tard, déjà avancée → mémorisée sans notification ; l'autre opération suit son cours
  const OP2 = { ...OP, id: "op-2", nom: "Opération Fictive Deux", invest_bien_id: "b-2" };
  const avecOp2 = { ...base, operations: [{ ...OP }, OP2], chantiers: [CH("c1", "en_cours"), CH("d1", "termine", { operation_id: "op-2" })] };
  const p3 = R.planNotificationsTravaux({ ...avecOp2, memoire: m1 });
  assert.equal(p3.reference, false);
  assert.equal(p3.aEnvoyer.length, 0, "pas de rafale pour une opération déjà avancée");
  assert.deepEqual(p3.silencieux.map((x) => [x.operation.id, x.evenement, x.raison]), [["op-2", "travaux_demarres", "opération découverte déjà avancée"], ["op-2", "travaux_termines", "opération découverte déjà avancée"]]);
  // e) opération transmise SANS événement : mémorisée vide, son premier événement notifie
  const p4 = R.planNotificationsTravaux({ ...avecOp2, chantiers: [CH("c1", "en_cours"), CH("d1", "a_l_etude", { operation_id: "op-2" })], memoire: m1 });
  const m4 = R.lireMemoireTravaux(R.memoireApresEnvoi({ plan: p4, ecrits: [], reglageModifieLe: base.reglageModifieLe }));
  assert.deepEqual(m4.operations["op-2"], []);
  assert.deepEqual(R.planNotificationsTravaux({ ...avecOp2, chantiers: [CH("c1", "en_cours"), CH("d1", "en_cours", { operation_id: "op-2" })], memoire: m4 }).aEnvoyer.map((x) => [x.operation.id, x.evenement]), [["op-2", "travaux_demarres"]]);
  // f) interrupteur coupé puis rouvert (modifie_le du réglage changé) : passage de référence, pas de rafale
  const p5 = R.planNotificationsTravaux({ ...base, chantiers: [CH("c1", "termine")], memoire: m1, reglageModifieLe: "2026-12-05T09:00:00Z" });
  assert.equal(p5.reference, true);
  assert.equal(p5.aEnvoyer.length, 0, "réouverture : la fin atteinte pendant la coupure est mémorisée sans notification");
  const m5 = R.lireMemoireTravaux(R.memoireApresEnvoi({ plan: p5, ecrits: [], reglageModifieLe: "2026-12-05T09:00:00Z" }));
  assert.equal(m5.modifieLe, "2026-12-05T09:00:00Z");
  assert.equal(R.planNotificationsTravaux({ ...base, chantiers: [CH("c1", "termine")], memoire: m5, reglageModifieLe: "2026-12-05T09:00:00Z" }).reference, false);
  // g) coupé : rien, et la mémoire n'est pas touchée
  const pc = R.planNotificationsTravaux({ ...base, position: "coupe", memoire: m1 });
  assert.deepEqual([pc.aEnvoyer.length, pc.silencieux.length, Object.keys(pc.vus).length], [0, 0, 0]);
  // h) sans destinataire : ni envoyé ni mémorisé (retenté quand le conseiller est renseigné)
  const sans = R.planNotificationsTravaux({ ...base, biens: [{ id: "b-1" }], chantiers: [CH("c1", "termine")], memoire: m1 });
  assert.equal(sans.sansDestinataire.length, 1);
  assert.ok(!sans.vus["op-1"].includes("travaux_termines"));
  // i) déjà dans la cloche (action_id) mais absent de la mémoire : mémorisé, pas renvoyé
  const dj = R.planNotificationsTravaux({ ...base, chantiers: [CH("c1", "termine")], memoire: m1, dejaEnvoyees: [R.cleEvenementTravaux("op-1", "travaux_termines")] });
  assert.equal(dj.aEnvoyer.length, 0);
  assert.ok(dj.vus["op-1"].includes("travaux_termines"));
  // j) opération qui n'est plus transmise : oubliée de la mémoire
  assert.deepEqual(Object.keys(R.memoireApresEnvoi({ plan: R.planNotificationsTravaux({ ...base, operations: [], memoire: m1 }) }).operations), []);
  // k) mémoire illisible = aucune mémoire (passage de référence, donc silencieux)
  assert.equal(R.lireMemoireTravaux("n'importe quoi"), null);
  assert.equal(R.lireMemoireTravaux([1]), null);
});
await test("20. tâche planifiée : conflit 23505 sur l'index unique = déjà notifiée (mémorisée, pas une erreur)", () => {
  const job = sansCommentaires(lire("api/_cron/cron-passerelles-travaux.js"));
  assert.match(job, /if \(error && error\.code === "23505"\) \{ ligne\.deja_notifiee = true; error = null; \}/);
  assert.match(job, /ligne\.ecrite = !error;/);
  assert.match(job, /else ecrits\.push\(x\.cle\);/);
  assert.ok(job.indexOf('error.code === "23505"') < job.indexOf("ecrits.push"), "23505 traité avant la mémorisation");
  assert.match(job, /if \(error && colonneAbsente\(error\)\)/, "repli sans les colonnes de la migration conservé");
  assert.match(job, /memoire, dejaEnvoyees:/);
  assert.match(job, /reglageModifieLe: interrupteur\.modifieLe/);
});

console.log(`${n} tests passés`);
