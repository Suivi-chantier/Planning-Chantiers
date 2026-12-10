#!/usr/bin/env node
// Vérifie la tâche P2c du projet « Opportunités — réseaux sociaux » (décision de
// Matthieu du 10/12/2026) :
//   1. aperçu de lien : quand l'image d'aperçu est un visuel de projection (photo
//      principale `projection: true`, ou image paysage dont le fond est cette
//      photo), la description (meta description, og:description,
//      twitter:description) commence par « Visuel de projection non contractuel · » ;
//      sinon elle est inchangée ; mention jamais tronquée ; longueur ≤ 200 ;
//      échappement HTML conservé ; route serveur exécutée pour de vrai ;
//   2. majuscules des villes composées (« Sablé-sur-Sarthe ») à l'affichage, sur
//      tous les rendus publiés ; secteur libre inchangé ; rien n'est réécrit ;
//   3. modules purs, façade, journal, workflow.
// Données : exemple issu des tests, données fictives (aucune donnée réelle).
// Base et stockage simulés en mémoire. Aucune dépendance.
//   node scripts/verif-invest-opportunites-apercu-projection.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { balisesOpenGraph, textesApercu, reponsePublique } from "../src/Invest/opportunites/pagePublique.mjs";
import {
  PREFIXE_APERCU_PROJECTION, LONGUEUR_DESCRIPTION_APERCU, apercuMontreProjection, descriptionApercu,
} from "../src/Invest/opportunites/apercuProjection.mjs";
import { MENTION_PROJECTION } from "../src/Invest/opportunites/natureVisuel.mjs";
import { majusculesCommune, lieuPublic, partiesLieu, villeOuSecteur } from "../src/Invest/opportunites/supports/lieuPublic.mjs";
import { construireHtmlFicheCommerciale } from "../src/Invest/opportunites/supports/ficheCommerciale.mjs";
import { construireHtmlImageDiffusion, FORMATS_IMAGE } from "../src/Invest/opportunites/supports/imageDiffusion.mjs";
import { construireTextePublication } from "../src/Invest/opportunites/supports/textePublication.mjs";
import { cheminSupport } from "../src/Invest/opportunites/supports/fichiersSupports.mjs";
import { MENTION_PREVISIONNELLE } from "../src/Invest/ficheClientInvestisseur.mjs";
import { creerLimiteur } from "../api/_lib/limiteDebit.js";

const require = createRequire(import.meta.url);
const { creerHandler } = require("../api/opportunite-publique.js");
const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/.*$/gm, "");

const cas = [];
const test = (nom, f) => cas.push([nom, f]);

const PREFIXE = "Visuel de projection non contractuel · ";
const meta = (html, attr, nom) => {
  const m = new RegExp(`<meta ${attr}="${nom}" content="([^"]*)">`).exec(html);
  return m ? m[1] : null;
};
const descriptions = (html) => [meta(html, "name", "description"), meta(html, "property", "og:description"), meta(html, "name", "twitter:description")];

// ─── Données fictives ────────────────────────────────────────────────────────
const ACCROCHE = "Deux T2 rénovés près de la gare";
const rep = (photos, patch = {}) => ({ titre: "Immeuble de rapport", accroche: ACCROCHE, ville: "Exempleville", secteur: "Centre", photos, ...patch });
const REELLE = { url: "https://signe.example/reelle.jpg", principale: true };
const RENDU = { url: "https://signe.example/rendu.jpg", principale: true, projection: true };
const PAYSAGE = "https://app.exemple.test/api/opportunite-publique?jeton=x&image=apercu";

// ─── 1. Décision ─────────────────────────────────────────────────────────────
test("1. préfixe exact, tiré de la mention incrustée (une seule source)", () => {
  assert.equal(PREFIXE_APERCU_PROJECTION, PREFIXE);
  assert.equal(MENTION_PROJECTION, "Visuel de projection, non contractuel");
  const src = sansCommentaires(lire("src/Invest/opportunites/apercuProjection.mjs"));
  assert.equal(/Visuel de projection/.test(src), false, "texte de la mention non dupliqué dans le code");
  assert.match(src, /MENTION_PROJECTION/);
});

test("2. préfixe seulement quand l'image d'aperçu est un rendu", () => {
  assert.equal(apercuMontreProjection(rep([RENDU, { url: "https://signe.example/b.jpg", principale: false }])), true, "photo principale = rendu");
  assert.equal(apercuMontreProjection(rep([REELLE, { url: "https://signe.example/r.jpg", principale: false, projection: true }])), false, "rendu non principal : non");
  assert.equal(apercuMontreProjection(rep([REELLE])), false, "photo réelle : non");
  assert.equal(apercuMontreProjection(rep([])), false, "aucune image : non");
  assert.equal(apercuMontreProjection(rep([RENDU]), { paysage: true }), true, "image paysage au fond rendu : oui");
  assert.equal(apercuMontreProjection(rep([REELLE]), { paysage: true }), false, "image paysage au fond réel : non");
  assert.equal(apercuMontreProjection(rep([{ ...RENDU, url: "" }])), false, "rendu sans lien : pas d'image dans l'aperçu");
  assert.equal(apercuMontreProjection(null), false);
});

test("3. balises : description, og:description et twitter:description préfixées (rendu) ou inchangées (réelle)", () => {
  for (const [r, opts, attendu] of [
    [rep([RENDU]), {}, PREFIXE + ACCROCHE],
    [rep([RENDU]), { urlApercu: PAYSAGE }, PREFIXE + ACCROCHE],
    [rep([REELLE]), {}, ACCROCHE],
    [rep([REELLE]), { urlApercu: PAYSAGE }, ACCROCHE],
    [rep([]), {}, ACCROCHE],
  ]) {
    const h = balisesOpenGraph(r, { urlPage: "https://app.exemple.test/o/x", ...opts });
    assert.deepEqual(descriptions(h), [attendu, attendu, attendu]);
  }
  // Sans accroche : texte par défaut, préfixé lui aussi.
  const h = balisesOpenGraph(rep([RENDU], { accroche: "" }));
  assert.equal(meta(h, "property", "og:description"), `${PREFIXE}Opportunité d&#39;investissement immobilier — Profero Invest.`);
  // Le titre ne change pas.
  assert.equal(textesApercu(rep([RENDU]), { projection: true }).titre, textesApercu(rep([REELLE])).titre);
});

test("4. longueur : ≤ 200 caractères ; l'accroche est raccourcie, la mention jamais", () => {
  const longue = "A".repeat(400);
  assert.equal(LONGUEUR_DESCRIPTION_APERCU, 200);
  const d = descriptionApercu(longue, { projection: true });
  assert.equal(d.length, 200);
  assert.ok(d.startsWith(PREFIXE));
  assert.equal(d.slice(PREFIXE.length), "A".repeat(200 - PREFIXE.length));
  assert.equal(descriptionApercu(longue).length, 200, "sans rendu : même limite qu'avant");
  assert.equal(descriptionApercu(longue), "A".repeat(200));
  // Limite très courte : la mention reste entière.
  assert.ok(descriptionApercu("x", { projection: true, max: 5 }).startsWith(PREFIXE.trim()));
  const h = balisesOpenGraph(rep([RENDU], { accroche: "B".repeat(400) }));
  for (const v of descriptions(h)) { assert.ok(v.startsWith(PREFIXE)); assert.ok(v.length <= 200); }
});

test("5. échappement HTML conservé (préfixe + accroche piégée)", () => {
  const h = balisesOpenGraph(rep([RENDU], { accroche: `<script>alert("x")</script> & 'y'` }));
  assert.equal(/<script>/.test(h), false);
  for (const v of descriptions(h)) assert.equal(v, `${PREFIXE}&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;`);
});

// ─── 2. Route serveur exécutée (fausse base) ─────────────────────────────────
const OPP_ID = "11111111-1111-4111-8111-111111111111";
const V = "33333333-3333-4333-8333-333333333333";
const S = "aaaaaaaa-0000-4000-8000-000000000001";
const P1 = `${OPP_ID}/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.jpg`;
const P2 = `${OPP_ID}/cccccccc-cccc-4ccc-8ccc-cccccccccccc.jpg`;
const JETON = "Abcdefgh-ijklmnop_qrstuvwx123456";
const colonne = (photos) => ({
  titre: "Immeuble de rapport", accroche: ACCROCHE, ville: "Sablé-sur-sarthe", secteur: "Sablé-sur-sarthe",
  indicateurs: [{ libelle: "Rendement brut", texte: "7,2 %", nature: "estimé" }], photos,
  mentions: [MENTION_PREVISIONNELLE], coordonnees: { nom: "Équipe", telephone: "", email: "contact@exemple.test" }, validite: { jusquau: "2026-12-31" }, alertes: [],
});
function fausseBase({ photos, avecPaysage }) {
  const lignes = {
    invest_opportunites: [{ id: OPP_ID, page_jeton: JETON, page_active: true, statut: "en_commercialisation", a_actualiser: false, ecarts: [], version_courante_id: V }],
    invest_opportunite_versions: [{ id: V, opportunite_id: OPP_ID, donnees_publiques: colonne(photos), validee_le: "2026-12-10T20:27:00Z", valide_jusquau: "2026-12-31" }],
    invest_opportunite_supports: avecPaysage ? [{ id: S, opportunite_id: OPP_ID, version_id: V, type: "image", variante: "A-paysage", diffusable: true, chemin: cheminSupport(OPP_ID, S, "image"), genere_le: "2026-12-10T20:30:00Z" }] : [],
  };
  const ecritures = [];
  const table = (nom) => {
    const filtres = []; let cols = "";
    const projeter = (l) => Object.fromEntries(cols.split(",").map((c) => c.trim()).map((c) => [c, l[c]]));
    const choisies = () => (lignes[nom] || []).filter((r) => filtres.every(([k, v]) => r[k] === v));
    const q = {
      select(c) { cols = c; return q; }, eq(k, v) { filtres.push([k, v]); return q; }, order() { return q; }, limit() { return q; },
      insert() { ecritures.push(nom); return q; }, update() { ecritures.push(nom); return q; }, delete() { ecritures.push(nom); return q; },
      async maybeSingle() { const l = choisies()[0]; return { data: l ? projeter(l) : null, error: null }; },
      then(ok, ko) { return Promise.resolve({ data: choisies().map(projeter), error: null }).then(ok, ko); },
    };
    return q;
  };
  return {
    ecritures, from: table,
    storage: { from: () => ({ createSignedUrls: async (chemins) => ({ data: chemins.map((path) => ({ path, signedUrl: `https://signe.example/${path}` })), error: null }) }) },
  };
}
async function apercuServeur(photos, avecPaysage) {
  const base = fausseBase({ photos, avecPaysage });
  const h = creerHandler({ configure: true, admin: () => base, limiteur: creerLimiteur({ max: 1000 }), maintenant: () => new Date("2026-12-10T21:00:00Z"), chargerApp: async () => "<!DOCTYPE html><html><head><title>Profero</title></head><body><div id=\"root\"></div></body></html>" });
  const r = { statut: 0, corps: "" };
  await h({ method: "GET", query: { jeton: JETON, format: "html" }, headers: { host: "app.exemple.test", "x-real-ip": "203.0.113.9" } }, {
    setHeader() {}, status(s) { r.statut = s; return this; }, send(c) { r.corps = String(c); return this; }, end() { return this; },
  });
  assert.deepEqual(base.ecritures, [], "lecture seule");
  return r;
}

test("6. route serveur (format=html) : rendu principal → préfixe ; photo réelle principale → inchangé ; avec ou sans image paysage", async () => {
  for (const avecPaysage of [false, true]) {
    const rendu = await apercuServeur([{ chemin: P1, principale: true, projection: true }, { chemin: P2, principale: false }], avecPaysage);
    assert.equal(rendu.statut, 200);
    assert.deepEqual(descriptions(rendu.corps), Array(3).fill(PREFIXE + ACCROCHE), `rendu, paysage=${avecPaysage}`);
    assert.equal(/og:image" content="https:\/\/app\.exemple\.test\/api\/opportunite-publique/.test(rendu.corps), avecPaysage);
    const reelle = await apercuServeur([{ chemin: P1, principale: true }, { chemin: P2, principale: false, projection: true }], avecPaysage);
    assert.deepEqual(descriptions(reelle.corps), Array(3).fill(ACCROCHE), `réelle, paysage=${avecPaysage}`);
    // Ville mise en forme dans le titre de l'aperçu, une seule fois.
    assert.match(rendu.corps, /<meta property="og:title" content="Immeuble de rapport — Sablé-sur-Sarthe">/);
  }
});

// ─── 3. Majuscules des villes composées ──────────────────────────────────────
test("7. villes : règle française des noms de communes composés", () => {
  const attendus = [
    ["Sablé-sur-sarthe", "Sablé-sur-Sarthe"], ["sablé-sur-sarthe", "Sablé-sur-Sarthe"], ["le mans", "Le Mans"], ["LA FLÈCHE", "La Flèche"],
    ["les ponts-de-cé", "Les Ponts-de-Cé"], ["saint-barthélemy-d'anjou", "Saint-Barthélemy-d'Anjou"], ["SAINT-BARTHÉLEMY-D’ANJOU", "Saint-Barthélemy-d’Anjou"],
    ["montreuil-sous-bois", "Montreuil-sous-Bois"], ["châteauneuf-sur-loire", "Châteauneuf-sur-Loire"], ["aix-en-provence", "Aix-en-Provence"],
    ["ANGERS", "Angers"], ["", ""], ["   ", ""], [null, ""], [undefined, ""], ["l'hermitage", "L'Hermitage"], ["sainte-foy-lès-lyon", "Sainte-Foy-lès-Lyon"],
    ["pont-à-mousson", "Pont-à-Mousson"], ["villeneuve-d'ascq", "Villeneuve-d'Ascq"], ["  Le   Mans ", "Le Mans"], ["Sablé-sur-Sarthe", "Sablé-sur-Sarthe"],
  ];
  for (const [entree, sortie] of attendus) assert.equal(majusculesCommune(entree), sortie, String(entree));
  for (const [, sortie] of attendus) assert.equal(majusculesCommune(sortie), sortie, `idempotent : ${sortie}`);
});

test("8. lieu public : ville mise en forme, secteur libre gardé tel quel, doublon toujours fusionné", () => {
  assert.equal(lieuPublic("Sablé-sur-sarthe", "Sablé-sur-sarthe"), "Sablé-sur-Sarthe");
  assert.equal(lieuPublic("ANGERS", "centre-ville"), "Angers · centre-ville");
  assert.deepEqual(partiesLieu("les ponts-de-cé", ""), ["Les Ponts-de-Cé"]);
  assert.equal(villeOuSecteur("", "quartier gare"), "quartier gare");
  assert.equal(villeOuSecteur("le mans", "quartier gare"), "Le Mans");
  assert.equal(lieuPublic("", ""), "");
});

test("9. rendus publiés : « Sablé-sur-Sarthe » (fiche, images des 4 formats, texte ; mémorandum : même fonction, contrôle 10) ; donnée d'entrée inchangée", () => {
  const pub = {
    titre: "Immeuble", accroche: "", strategie: "Locatif", ville: "Sablé-sur-sarthe", secteur: "Sablé-sur-sarthe",
    localisation: { ville: "Sablé-sur-sarthe", secteur: "Sablé-sur-sarthe" }, indicateurs: [], financement: [], logements: [], points_forts: [], risques: [],
    photos: [], mentions: [MENTION_PREVISIONNELLE], coordonnees: { nom: "Équipe", telephone: "", email: "contact@exemple.test" }, validite: { jusquau: "2026-12-31" },
  };
  const avant = JSON.stringify(pub);
  const rendus = {
    fiche: construireHtmlFicheCommerciale(pub),
    texte: construireTextePublication(pub, { format: "linkedin" }),
    ...Object.fromEntries(FORMATS_IMAGE.map((f) => [`image-${f.id}`, construireHtmlImageDiffusion(pub, { format: f.id })])),
  };
  for (const [nom, h] of Object.entries(rendus)) {
    assert.ok(typeof h === "string" && h.includes("Sablé-sur-Sarthe"), `${nom} : ville mise en forme`);
    assert.equal(h.includes("Sablé-sur-sarthe"), false, `${nom} : plus de « sarthe » en minuscule`);
  }
  assert.equal(JSON.stringify(pub), avant, "aucune donnée réécrite");
  // Page publique : la réponse serveur garde la donnée figée telle quelle (la mise en forme est faite à l'affichage).
  const r = reponsePublique({ ville: "Sablé-sur-sarthe", secteur: "Sablé-sur-sarthe", photos: [] }, { opportuniteId: OPP_ID });
  assert.equal(r.ville, "Sablé-sur-sarthe");
});

test("10. branchements : page publique, plan des lots, e-mails passent par la même règle", () => {
  const page = lire("src/PagePublique/PageOpportunitePublique.jsx");
  assert.match(page, /import \{ lieuPublic, majusculesCommune \} from "\.\.\/Invest\/opportunites\/supports\/lieuPublic\.js"/);
  assert.equal(/\[rep\.titre(?: \|\| "Opportunité")?, rep\.ville\]/.test(page), false, "plus de ville brute dans titres et objets de message");
  assert.match(lire("src/Invest/opportunites/supports/planLots.mjs"), /lieuPublic\(/);
  assert.match(lire("src/Invest/opportunites/emailsDemande.mjs"), /lieuPublic\(/);
  for (const f of ["imageDiffusion", "ficheCommerciale", "memorandum"]) {
    const s = sansCommentaires(lire(`src/Invest/opportunites/supports/${f}.mjs`));
    assert.match(s, /villeOuSecteur\(/, f);
    assert.equal(/\|\| pub\??\.secteur;|\|\| m\.secteur \|\|/.test(s), false, `${f} : plus de ville brute`);
  }
});

// ─── 4. Pureté, façade, journal, workflow ────────────────────────────────────
test("11. modules purs, façades, journal, workflow", () => {
  for (const f of ["src/Invest/opportunites/apercuProjection.mjs", "src/Invest/opportunites/supports/lieuPublic.mjs"]) {
    const s = sansCommentaires(lire(f));
    assert.equal(/supabase|Date\.now|new Date|Math\.random|window\.|document\.|fetch\(|process\.env|import\.meta/.test(s), false, f);
  }
  assert.deepEqual(sansCommentaires(lire("src/Invest/opportunites/apercuProjection.mjs")).match(/^import .*$/gm), ['import { MENTION_PROJECTION } from "./natureVisuel.mjs";']);
  assert.equal(lire("src/Invest/opportunites/apercuProjection.js").trim(), 'export * from "./apercuProjection.mjs";');
  assert.equal(lire("src/Invest/opportunites/supports/lieuPublic.js").trim(), 'export * from "./lieuPublic.mjs";');
  const j = lire("src/Renovation/journalMaj.js");
  const iB = j.indexOf("un visuel de projection peut devenir la photo principale"), iC = j.indexOf("la mention « non contractuel » écrite dans l'aperçu du lien");
  assert.ok(iB > 0 && iC > iB && j.indexOf('titre: "', iB + 1) === j.lastIndexOf('titre: "', iC), "entrée P2c juste après l'entrée P2b");
  const e = j.slice(j.lastIndexOf("\n  {\n", iC), j.indexOf("\n  },\n", iC));
  assert.ok(e.includes('date: "2026-12-10"') && e.includes('type: "amelioration"') && e.includes("Visuel de projection non contractuel ·") && e.includes("Sablé-sur-Sarthe"));
  assert.equal(/\.mjs|supabase|policy|og:|meta/i.test(e), false, "langage métier");
  const w = lire(".github/workflows/verify-invest-opportunites-apercu-projection.yml");
  assert.ok(w.includes("node scripts/verif-invest-opportunites-apercu-projection.mjs"));
  assert.match(w, /- name: '[^']+'/);
});

let ko = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ✔ ${nom}`); } catch (e) { ko++; console.log(`  ✘ ${nom}\n      ${String(e.message).split("\n")[0]}`); }
}
console.log(`\n${cas.length - ko}/${cas.length} contrôles réussis (exemple issu des tests, données fictives).`);
process.exit(ko ? 1 : 0);
