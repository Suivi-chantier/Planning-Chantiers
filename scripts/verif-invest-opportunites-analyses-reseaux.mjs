#!/usr/bin/env node
// Vérifie la tâche 9 du projet « Opportunités — réseaux sociaux » : analyses par réseau
// (diffusions, demandes reçues, intéressés, conversions, demandes par diffusion) dans le
// tableau de bord des opportunités, et rapprochement d'une demande qui garde son canal.
// Module pur tableauBordOpportunites.mjs (mêmes fonctions que le tableau de bord). Aucune
// base réelle, aucune migration.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
//   node scripts/verif-invest-opportunites-analyses-reseaux.mjs
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { ligneOpportunite } from "../src/Invest/opportunites/listeOpportunites.mjs";
import { CANAUX_INTERET } from "../src/Invest/opportunites/interets.mjs";
import { CANAUX_DEMANDE, DATE_SUIVI_PROVENANCE, TEXTE_SUIVI_PROVENANCE } from "../src/Invest/opportunites/canalLien.mjs";
import { saisieDepuisDemande } from "../src/Invest/opportunites/demandePublique.mjs";
import {
  analyser, calculerTableauBord, texteCellule, texteIndicateur, ORDRE_CANAUX_ANALYSE, ORDRE_INDICATEURS, ETAPES_ENTONNOIR, PERIODES,
} from "../src/Invest/opportunites/tableauBordOpportunites.mjs";
import { rapprocherDemande } from "../src/Invest/opportunites/demandesSupabase.js";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const cas = [];
const test = (nom, f) => cas.push([nom, f]);

// ─── Jeu fictif ────────────────────────────────────────────────────────────
const AUJ = "2026-12-20";
const ver = { validee_le: "2026-11-01T10:00:00Z", valide_jusquau: null, donnees: { format: 1, resultat: { investissement: { lignes: [{ cle: "honoraires", valeur: 4000, nature: "reel" }] } } } };
const O = (id, o = {}) => ligneOpportunite({ id, reference: `OPP-FICTIF-${id}`, strategie: "locatif", statut: "en_commercialisation", consultant_id: null, created_at: "2026-11-20T08:00:00Z", updated_at: "2026-11-20T08:00:00Z", ...o }, { bien: { ville: "Villefictive" }, version: ver });
const lignes = [O("fictif-1"), O("fictif-2")];
const Dif = (id, canal, jour, opp = "fictif-1") => ({ id, opportunite_id: opp, canal, diffuse_le: `${jour}T12:00:00.000Z` });
const diffusions = [
  Dif("d1", "linkedin", "2026-12-12"), Dif("d2", "linkedin", "2026-12-15"), Dif("d3", "facebook", "2026-12-13"),
  Dif("d4", "whatsapp", "2026-12-14", "fictif-2"), Dif("d5", "groupe", "2026-12-14"), Dif("d6", "salon", "2026-10-02"),
];
const Dem = (id, canal, jour, statut = "nouvelle", opp = "fictif-1") => ({ id, opportunite_id: opp, ...(canal === undefined ? {} : { canal }), statut, created_at: `${jour}T09:00:00Z`, interet_id: null });
const demandes = [
  Dem("q1", "page", "2026-12-10", "rapprochee"), Dem("q2", "page", "2026-12-08", "ignoree"), // avant le suivi : comptées en Page / direct
  Dem("q3", "linkedin", "2026-12-12"), Dem("q4", "linkedin", "2026-12-16"), Dem("q5", "linkedin", "2026-12-18", "rapprochee"),
  Dem("q6", "instagram", "2026-12-17"), Dem("q7", "page", "2026-12-15"), Dem("q8", null, "2026-12-15"), Dem("q9", "inconnu", "2026-12-15"),
  Dem("q10", "email", "2026-12-19", "nouvelle", "fictif-2"), Dem("q11", "whatsapp", "2026-08-01"),
];
const I = (id, canal, statut, jour, extra = {}) => ({ id, opportunite_id: "fictif-1", canal, statut_commercial: statut, date_interet: jour, diffusion_id: null, ...extra });
const interets = [
  I("i1", "page", "perdu", "2026-12-10"), I("i2", "linkedin", "converti", "2026-12-18", { diffusion_id: "d1" }), I("i3", "linkedin", "qualifie", "2026-12-16"),
  I("i4", "instagram", "converti", "2026-12-17"), I("i5", "groupe", "rendez_vous", "2026-12-14"), I("i6", "salon", "converti", "2026-10-03"),
];
const src = { lignes, interets, supports: [], diffusions, demandes, aujourdhui: AUJ };
const reseau = (periode = "tout", extra = {}) => analyser({ ...src, ...extra, periode, dimension: "canal" });
const L = (a, cle) => a.lignes.find((l) => l.cle === cle);
const col = (a, cle) => a.colonnes.find((c) => c.cle === cle);
const somme = (a, c) => a.lignes.reduce((s, l) => s + (typeof l[c] === "number" ? l[c] : 0), 0);

// ─── 1. Colonnes et ordre ──────────────────────────────────────────────────
test("1. analyse « Réseau / canal » : colonnes diffusions, demandes, demandes par diffusion, intéressés, convertis ; ordre fixe LinkedIn → autre", () => {
  const a = reseau();
  assert.equal(a.libelle, "Réseau / canal");
  for (const c of ["diffusions", "demandes", "tauxDemandes", "interesses", "convertis", "tauxConversion"]) assert.ok(col(a, c), c);
  assert.deepEqual(ORDRE_CANAUX_ANALYSE, ["linkedin", "facebook", "instagram", "whatsapp", "email", "page", "groupe", "salon", "autre"]);
  assert.deepEqual(a.lignes.map((l) => l.cle), ORDRE_CANAUX_ANALYSE, "toujours les 9 canaux, dans cet ordre");
  assert.deepEqual([...ORDRE_CANAUX_ANALYSE].sort(), [...CANAUX_INTERET].sort(), "aucun canal oublié ni inventé");
  assert.equal(L(a, "page").libelle, "Page / direct");
  assert.equal(L(a, "linkedin").libelle, "LinkedIn");
  assert.ok(a.lignes.every((l, i) => l.rang === i), "rang = ordre d'affichage (tri initial de l'écran)");
});

// ─── 2. Comptes par canal ──────────────────────────────────────────────────
test("2. comptes par canal sur toute la période (diffusions, demandes, intéressés, convertis)", () => {
  const a = reseau();
  const li = L(a, "linkedin");
  assert.equal(li.diffusions, 2); assert.equal(li.demandes, 3); assert.equal(li.interesses, 2); assert.equal(li.convertis, 1);
  assert.equal(li.tauxDemandes, 1.5); assert.equal(texteCellule(li, col(a, "tauxDemandes")), "1,5");
  assert.equal(L(a, "facebook").demandes, 0, "diffusé sans demande : vrai zéro");
  assert.equal(L(a, "facebook").tauxDemandes, 0, "1 diffusion, 0 demande : taux 0 (calculable)");
  assert.equal(L(a, "instagram").demandes, 1); assert.equal(L(a, "instagram").convertis, 1);
  assert.equal(L(a, "email").demandes, 1); assert.equal(L(a, "whatsapp").demandes, 1);
});

// ─── 3. Même chiffre = même service ────────────────────────────────────────
test("3. la somme par canal retrouve exactement les totaux du tableau de bord, pour chaque période", () => {
  for (const periode of Object.keys(PERIODES)) {
    const tb = calculerTableauBord({ ...src, periode });
    const a = reseau(periode);
    for (const [c, i] of [["diffusions", "diffusions"], ["demandes", "demandes"], ["interesses", "interesses"], ["convertis", "nouveauxClients"], ["qualifies", "qualifies"], ["rendezVous", "rendezVous"], ["reservations", "reservations"]]) {
      assert.equal(typeof tb.indicateurs[i].valeur, "number", `${i} / ${periode}`);
      assert.equal(somme(a, c), tb.indicateurs[i].valeur, `${c} / ${periode}`);
    }
  }
  assert.equal(calculerTableauBord({ ...src, periode: "tout" }).indicateurs.demandes.valeur, demandes.length, "toutes les demandes sont comptées, aucune perdue");
  assert.equal(calculerTableauBord({ ...src, periode: "tout" }).indicateurs.demandes.detail, "dont 1 ignorée");
  assert.ok(ORDRE_INDICATEURS.includes("demandes"));
});

test("4. période : les demandes sont filtrées par leur date de réception, comme le reste", () => {
  const a = reseau("30j");
  assert.equal(L(a, "whatsapp").demandes, 0, "demande d'août hors des 30 jours");
  assert.equal(L(a, "salon").diffusions, 0, "diffusion d'octobre hors des 30 jours");
  assert.equal(calculerTableauBord({ ...src, periode: "30j" }).indicateurs.demandes.valeur, 10);
});

// ─── 5. Taux sans diffusion ────────────────────────────────────────────────
test("5. demandes par diffusion : « — » sans diffusion déclarée, jamais un taux inventé", () => {
  const a = reseau();
  const ig = L(a, "instagram"); // 1 demande, 0 diffusion
  assert.equal(ig.diffusions, 0); assert.equal(ig.tauxDemandes, null); assert.equal(texteCellule(ig, col(a, "tauxDemandes")), "—");
  const em = L(a, "email");
  assert.equal(em.tauxDemandes, null); assert.equal(texteCellule(em, col(a, "tauxDemandes")), "—");
  const page = L(a, "page"); // la page n'est pas un canal de diffusion
  assert.equal(texteCellule(page, col(a, "diffusions")), "non disponible");
  assert.equal(texteCellule(page, col(a, "tauxDemandes")), "—");
  const vide = analyser({ ...src, diffusions: [], periode: "tout", dimension: "canal" });
  assert.ok(vide.lignes.every((l) => l.tauxDemandes === null), "aucune diffusion : aucun taux");
});

// ─── 6. Canaux sans lien dédié ─────────────────────────────────────────────
test("6. groupe, salon, autre : pas de lien dédié → demandes « non disponible » (jamais un faux zéro)", () => {
  const a = reseau();
  for (const c of ["groupe", "salon", "autre"]) {
    assert.equal(CANAUX_DEMANDE.includes(c), false);
    assert.equal(L(a, c).demandes, null, c); assert.equal(texteCellule(L(a, c), col(a, "demandes")), "non disponible", c);
  }
  assert.equal(L(a, "groupe").diffusions, 1); assert.equal(texteCellule(L(a, "groupe"), col(a, "tauxDemandes")), "non disponible");
});

// ─── 7. Conversions ────────────────────────────────────────────────────────
test("7. conversions : la définition existante du tableau de bord (statut « Converti »), aucune autre ; jamais « non suivi » puisqu'elle existe", () => {
  assert.deepEqual(ETAPES_ENTONNOIR.convertis, ["converti"]);
  const a = reseau();
  for (const l of a.lignes) assert.equal(l.convertis, interets.filter((i) => i.canal === l.cle && i.statut_commercial === "converti").length, l.cle);
  assert.equal(L(a, "salon").convertis, 1, "un intérêt d'un canal hors réseau reste compté");
  assert.equal(a.lignes.some((l) => Object.values(l).includes("non suivi")), false);
  assert.ok(a.notes.some((n) => n.includes("« Convertis » : intéressés au statut « Converti », comme « Nouveaux clients »")));
  const sans = reseau("tout", { interets: null });
  assert.equal(texteCellule(L(sans, "linkedin"), col(sans, "convertis")), "—", "intérêts non lus : « — », pas 0");
});

// ─── 8. Anciennes demandes et note de suivi ─────────────────────────────────
test("8. anciennes demandes (« page », sans canal, canal inconnu) comptées en « Page / direct »", () => {
  const a = reseau();
  assert.equal(L(a, "page").demandes, 5, "q1, q2 (avant le suivi), q7, q8 (sans canal), q9 (inconnu)");
  const sansColonne = reseau("tout", { demandes: demandes.map(({ canal, ...r }) => r) });
  assert.equal(L(sansColonne, "page").demandes, demandes.length, "colonne absente : tout en Page / direct, total inchangé");
  assert.equal(somme(sansColonne, "demandes"), demandes.length);
});

test("9. note discrète « provenance suivie depuis le 11/12/2026 » quand la période commence avant ; absente sinon", () => {
  assert.equal(DATE_SUIVI_PROVENANCE, "2026-12-11"); assert.equal(TEXTE_SUIVI_PROVENANCE, "Provenance suivie depuis le 11/12/2026");
  const tout = reseau("tout");
  const note = tout.notes.find((n) => n.startsWith(TEXTE_SUIVI_PROVENANCE));
  assert.ok(note); assert.ok(note.includes("(3 sur la période)"), "q1, q2 et q11 sont antérieures"); assert.ok(note.includes("Page / direct"));
  const avant = analyser({ ...src, aujourdhui: "2026-12-12", periode: "30j", dimension: "canal" });
  assert.ok(avant.notes.some((n) => n.startsWith(TEXTE_SUIVI_PROVENANCE)));
  const apres = analyser({ ...src, aujourdhui: "2027-02-20", periode: "30j", dimension: "canal" });
  assert.equal(apres.notes.some((n) => n.startsWith(TEXTE_SUIVI_PROVENANCE)), false, "période entièrement suivie : pas de note");
  assert.equal(analyser({ ...src, periode: "tout", dimension: "consultant" }).notes.some((n) => n.startsWith(TEXTE_SUIVI_PROVENANCE)), false);
});

test("10. demandes non lues : « — » partout (tableau de bord et réseaux), jamais 0", () => {
  const a = reseau("tout", { demandes: null });
  for (const c of ["linkedin", "page", "email"]) {
    assert.equal(texteCellule(L(a, c), col(a, "demandes")), "—", c);
    assert.equal(texteCellule(L(a, c), col(a, "tauxDemandes")), "—", c);
  }
  assert.equal(texteIndicateur(calculerTableauBord({ ...src, demandes: null }).indicateurs.demandes), "—");
  assert.equal(L(a, "linkedin").diffusions, 2, "les autres colonnes restent lisibles");
});

// ─── 11. Rapprochement ─────────────────────────────────────────────────────
function fauxSupabase(demandesBase) {
  const tables = { invest_prospects: [], invest_clients: [], invest_opportunite_interets: [], invest_prospect_actions: [], invest_notes: [], invest_opportunite_demandes: demandesBase.map((d) => ({ ...d })) };
  const journal = [];
  let n = 0;
  const from = (t) => {
    const e = { filtres: [], op: "select", ligne: null, patch: null };
    const ok = (r) => e.filtres.every(([c, v]) => r[c] === v);
    const q = {
      select: () => q, order: () => q, in: () => q, eq: (c, v) => { e.filtres.push([c, v]); return q; },
      insert: (l) => { e.op = "insert"; e.ligne = { id: `fictif-n${++n}`, ...l }; journal.push(["insert", t]); return q; },
      update: (p) => { e.op = "update"; e.patch = p; journal.push(["update", t, Object.keys(p)]); return q; },
      delete: () => { journal.push(["delete", t]); return q; },
      maybeSingle: async () => ({ data: tables[t].find(ok) || null }),
      single: async () => { if (e.op === "insert") { tables[t].push(e.ligne); return { data: e.ligne }; } return { data: tables[t].find(ok) }; },
      then: (r, k) => {
        if (e.op === "insert") tables[t].push(e.ligne);
        if (e.op === "update") { const l = tables[t].filter(ok); l.forEach((x) => Object.assign(x, e.patch)); return Promise.resolve({ data: l.map((x) => ({ id: x.id })), error: null }).then(r, k); }
        return Promise.resolve({ error: null }).then(r, k);
      },
    };
    return q;
  };
  return { from, tables, journal };
}
const OPP = { id: "fictif-1", reference: "OPP-FICTIF-1", version_courante_id: "fictif-v1" };
const DEM = (canal) => ({ id: `fictif-dem-${canal}`, opportunite_id: "fictif-1", nom: "Fictif", prenom: "Alice", email: "alice@exemple.fr", telephone: "0600000000", ...(canal === undefined ? {} : { canal }), statut: "nouvelle", created_at: "2026-12-15T09:00:00Z" });

test("11. rapprochement : l'intérêt créé garde le canal de la demande (mêmes identifiants ; « page » reste « page » ; sans canal → « page »)", async () => {
  for (const c of CANAUX_DEMANDE) assert.equal(saisieDepuisDemande(DEM(c)).canal, c, c);
  assert.equal(saisieDepuisDemande(DEM(undefined)).canal, "page");
  assert.equal(saisieDepuisDemande(DEM("tiktok")).canal, "page");
  for (const c of ["linkedin", "instagram", "page", undefined]) {
    const sb = fauxSupabase([DEM(c)]);
    const r = await rapprocherDemande(sb, { opportunite: OPP, demande: DEM(c), choix: null, utilisateur: { id: "fictif-u", nom: "Consultant Fictif" }, auteur: "fictif" });
    assert.equal(r.ok, true, String(c));
    assert.equal(sb.tables.invest_opportunite_interets[0].canal, c || "page", String(c));
    assert.ok(CANAUX_INTERET.includes(sb.tables.invest_opportunite_interets[0].canal), "accepté par la contrainte des intérêts");
    assert.equal(sb.tables.invest_prospects[0].source, "Page opportunité", "source du prospect inchangée");
  }
});

test("12. aucune réécriture : le rapprochement n'insère qu'un intérêt (et son historique), ne modifie que le traitement de la demande ; le tableau de bord ne fait que lire", async () => {
  const sb = fauxSupabase([DEM("facebook")]);
  await rapprocherDemande(sb, { opportunite: OPP, demande: DEM("facebook"), choix: null, utilisateur: { id: "fictif-u" }, auteur: "fictif" });
  assert.equal(sb.journal.some(([op]) => op === "delete"), false);
  const maj = sb.journal.filter(([op]) => op === "update");
  assert.deepEqual(maj, [["update", "invest_opportunite_demandes", ["statut", "interet_id", "traitee_par", "traitee_le"]]], "seul le traitement de la demande change ; son canal est intact");
  assert.equal(sb.tables.invest_opportunite_demandes[0].canal, "facebook");
  const tb = lire("src/Invest/opportunites/tableauBordSupabase.js");
  assert.equal(/\.(insert|update|upsert|delete)\(/.test(tb), false, "lecture seule");
  assert.match(tb, /from\("invest_opportunite_demandes"\)\.select\(COLONNES_DEMANDES\)/);
  assert.match(tb, /COLONNES_DEMANDES = "id,opportunite_id,canal,statut,created_at,interet_id"/, "jamais nom, e-mail, téléphone ni message");
  assert.match(tb, /demandes: q\.error \? null : q\.data/, "lecture en échec → null (« — »)");
  // Aucune migration pour cette tâche : la dernière migration du projet reste celle de la tâche 7.
  assert.ok(existsSync(join(racine, "supabase/migrations/20261210233000_invest_opportunite_demandes_canal.sql")));
});

// ─── 13. Module pur, écran, journal, workflow ──────────────────────────────
test("13. module pur + façade ; écran branché (indicateur « Demandes reçues », ordre des réseaux) ; journal ; workflow", async () => {
  for (const f of ["tableauBordOpportunites", "canalLien"]) {
    const m = lire(`src/Invest/opportunites/${f}.mjs`).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
    assert.equal(/supabase|Date\.now|new Date\(\)|Math\.random|fetch\(|window\.|document\./.test(m), false, `${f}.mjs : module pur`);
    assert.equal(lire(`src/Invest/opportunites/${f}.js`).trim(), `export * from "./${f}.mjs";`);
  }
  const tbx = lire("src/Invest/opportunites/TableauBordOpportunites.jsx");
  assert.ok(tbx.includes('["Prospects et conversion", ["demandes", "interesses"'));
  const an = lire("src/Invest/opportunites/AnalysesOpportunites.jsx");
  assert.ok(an.includes('d === "canal" ? { colonne: "rang", sens: "asc" }'));
  const j = lire("src/Renovation/journalMaj.js");
  const i8 = j.indexOf("écran « Publier »"), i9 = j.indexOf("analyses par réseau — diffusions");
  assert.ok(i8 > 0 && i9 > i8, "après l'entrée de la tâche 8");
  assert.equal(j.slice(i8, i9).split("\n  {\n").length, 2, "juste après");
  const e = j.slice(j.lastIndexOf("\n  {\n", i9), j.indexOf("\n  },\n", i9));
  assert.ok(e.includes('date: "2026-12-11"') && e.includes('type: "nouveaute"'));
  assert.equal(/\.mjs|supabase|policy|canalValide|null/i.test(e), false, "langage métier");
  const { JOURNAL_MAJ } = await import("../src/Renovation/journalMaj.js");
  const ic = JOURNAL_MAJ.findIndex((x) => /contraintes/i.test(x.titre) && x.pages?.some((p) => p.id === "plan_v2"));
  assert.ok(ic >= 0 && JOURNAL_MAJ.slice(0, ic).every((x) => x.date >= JOURNAL_MAJ[ic].date), "règle de verif-division-contraintes respectée");
  const wf = lire(".github/workflows/verify-invest-opportunites-analyses-reseaux.yml");
  assert.ok(wf.includes("node scripts/verif-invest-opportunites-analyses-reseaux.mjs"));
  assert.equal(/^\s*- name: [^'\s]/m.test(wf), false, "noms d'étapes entre guillemets simples");
});

let echecs = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ✔ ${nom}`); } catch (e) { echecs++; console.log(`  ✘ ${nom}\n      ${String(e.message).split("\n")[0]}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} contrôles réussis (exemple issu des tests, données fictives).`);
process.exit(echecs ? 1 : 0);
