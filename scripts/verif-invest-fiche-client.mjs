// scripts/verif-invest-fiche-client.mjs — preuves de la tâche 4c du projet
// « Opportunités investisseurs » : nouvelle présentation de la fiche client
// du Simulateur (charte Profero Invest, carte de la ville).
//
// DONNÉES FICTIVES UNIQUEMENT : biens, montants, noms et adresses ci-dessous
// sont inventés pour le test (seules des villes publiques sont citées).
// Aucun accès à la base.

import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lire = (rel) => readFileSync(path.join(racine, rel), "utf8");

const {
  construireHtmlFicheClientInvestisseur, villeDepuisAdresse, urlCarteVille,
  CHARTE_FICHE, LOGO_FICHE_DEFAUT, MENTION_PREVISIONNELLE, ZOOM_CARTE_VILLE, SEUIL_LOTS_COMPACT,
} = await import("../src/Invest/ficheClientInvestisseur.mjs");

let n = 0;
const ok = (libelle, fn) => { fn(); n++; console.log(`  ✓ ${libelle}`); };
const fr = (v) => Number(v).toLocaleString("fr-FR", { maximumFractionDigits: 0 });
const esc = (s) => String(s).replace(/'/g, "&#39;");

/** Extrait l'encart « Localisation » du HTML. */
const encartLocalisation = (html) => {
  const d = html.indexOf('data-section="localisation"');
  assert.ok(d > 0, "encart Localisation absent");
  const f = html.indexOf("</div>\n </div>", d);
  return html.slice(d, f > d ? f : d + 2000);
};

const lot = (i) => ({ type: i % 2 ? "T2" : "Studio", niveau: `R+${i % 3}`, m2: 25 + i, loyer: 400 + i * 10, gestion: 35 });
const base = {
  title: "Projet fictif", subtitle: "Analyse de rentabilité", client: "Client Fictif",
  address: "3 rue de l'Exemple, 49000, Angers", dateEdition: "01/01/2000",
  logoUrl: "https://exemple.invalid/logos/groupe-profero-symbole.png",
  lots: [lot(0), lot(1), lot(2), lot(3)],
  surface: 110, coutTotal: 251987, totLoyer: 1660, totLoyerAn: 19920, chargesAnnuelles: 3500,
  annuiteS1: 14000, mensualiteS1: 1167, cashflowS1: 196,
  rendementBrutPct: 7.9, rendementNetPct: 6.5, pointEquilibreMois: 10.5, margeSecuritePct: 12.2,
  totalGestionMois: 140, apportS1: 20000, tauxS1: 3.5, dureeS1: 25,
  prixAchat: 187653, prixNegocie: 187653, budgetTravaux: 43219,
  description: "Description fictive.", travaux: "Rafraîchissement fictif.", atouts: "Atouts fictifs.",
  recommandation: "Opportunité à approfondir",
};

// ── 1. Ville depuis l'adresse ────────────────────────────────────────────────
console.log("1. Ville et code postal depuis l'adresse (adresses fictives)");

ok("formats courants avec code postal", () => {
  const attendu = { ville: "Angers", codePostal: "49000" };
  for (const a of [
    "3 rue X, 49000, Angers",
    "3 rue X, 49000 Angers",
    "3 rue X 49000 Angers",
    "3 rue X, 49000 Angers, France",
    "49000 Angers",
    "Angers 49000",
    "3 rue X, Angers, 49000",
    "  3   rue X ,  49000 ,  Angers  ",
    "3 rue X\n49000 Angers",
    "Bât. B, 3 rue X, 49000 Angers Cedex 01",
  ]) assert.deepEqual(villeDepuisAdresse(a), attendu, `« ${a} »`);
  assert.deepEqual(villeDepuisAdresse("12 avenue Y, 44000 Nantes"), { ville: "Nantes", codePostal: "44000" });
  assert.deepEqual(villeDepuisAdresse("5 place Z, 49130 Les Ponts-de-Cé"), { ville: "Les Ponts-de-Cé", codePostal: "49130" });
});

ok("sans code postal : la ville est le dernier élément s'il n'est pas une voie", () => {
  assert.deepEqual(villeDepuisAdresse("Rue Y, Angers"), { ville: "Angers", codePostal: null });
  assert.deepEqual(villeDepuisAdresse("Angers"), { ville: "Angers", codePostal: null });
  assert.deepEqual(villeDepuisAdresse("3 rue X, Angers, France"), { ville: "Angers", codePostal: null });
});

ok("ville introuvable → null (rien n'est deviné)", () => {
  for (const a of ["", "   ", null, undefined, "3 rue X", "Rue Y", "rue de la Gare, 12", "France", ","]) {
    assert.equal(villeDepuisAdresse(a).ville, null, `« ${a} »`);
  }
  // Code postal seul : connu, mais pas de ville.
  assert.deepEqual(villeDepuisAdresse("49000"), { ville: null, codePostal: "49000" });
  assert.deepEqual(villeDepuisAdresse("3 rue X, 49000"), { ville: null, codePostal: "49000" });
});

ok("carte : ville + code postal, zoom ville, jamais de rue", () => {
  const u = urlCarteVille({ ville: "Angers", codePostal: "49000" });
  assert.equal(u, `https://maps.google.com/maps?q=${encodeURIComponent("49000 Angers, France")}&z=${ZOOM_CARTE_VILLE}&output=embed`);
  assert.equal(ZOOM_CARTE_VILLE, 12);
  assert.equal(urlCarteVille({ ville: "Angers", codePostal: null }), `https://maps.google.com/maps?q=${encodeURIComponent("Angers, France")}&z=12&output=embed`);
  assert.equal(urlCarteVille({ ville: null, codePostal: "49000" }), null);
  assert.equal(urlCarteVille(), null);
  assert.doesNotMatch(u, /key=|googleapis/, "aucune clé d'API");
});

// ── 2. Fiche ────────────────────────────────────────────────────────────────
console.log("2. Fiche client (données fictives)");

const html = construireHtmlFicheClientInvestisseur(base);

ok("document complet : logo, polices, charte, mention prévisionnelle, pied de page", () => {
  assert.match(html, /^<!DOCTYPE html>/);
  assert.ok(html.includes(`class="f-logo"><span class="pf-logo-groupe"`) && html.includes(`src="${base.logoUrl}"`), "logo Groupe absent");
  assert.ok(!html.includes("profero-invest-h"), "ancien logo encore présent");
  assert.ok(html.includes("PROFERO") && html.includes("#071426"), "texte du logo, variante claire");
  assert.ok(html.includes("fonts.googleapis.com/css2?family=Barlow+Condensed"), "polices absentes");
  assert.ok(html.includes("family=Inter"));
  for (const c of Object.values(CHARTE_FICHE)) assert.ok(html.includes(c), `couleur ${c} absente`);
  assert.ok(html.includes(esc(MENTION_PREVISIONNELLE)));
  assert.match(MENTION_PREVISIONNELLE, /estimations prévisionnelles établies sur des hypothèses, non garanties/);
  assert.ok(html.includes("Transformer vos ambitions en investissements réussis"));
  assert.ok(html.includes("Document généré le 01/01/2000"));
  assert.match(html, /@page\{size:A4 portrait/);
  assert.match(html, /break-inside:avoid/);
  assert.match(html, /document\.fonts\.ready/);
});

ok("logo par défaut = LOGO_GROUPE_SYMBOLE de constants.js ; _shared.jsx passe une URL absolue", () => {
  const constantes = lire("src/constants.js");
  assert.match(constantes, new RegExp(`LOGO_GROUPE_SYMBOLE = "${LOGO_FICHE_DEFAUT}"`));
  assert.ok(construireHtmlFicheClientInvestisseur({}).includes(`src="${LOGO_FICHE_DEFAUT}"`));
  const shared = lire("src/Invest/_shared.jsx");
  const corps = shared.slice(shared.indexOf("function openFicheClientInvestisseurPDF("));
  assert.match(corps.slice(0, 1200), /window\.location\.origin\}\$\{LOGO_GROUPE_SYMBOLE\}/);
  assert.match(corps.slice(0, 1200), /logoUrl \}\)/);
});

ok("couleurs de la fiche identiques à MARQUE (constants.js)", () => {
  const constantes = lire("src/constants.js");
  const marque = constantes.slice(constantes.indexOf("export const MARQUE"), constantes.indexOf("});", constantes.indexOf("export const MARQUE")));
  for (const [cle, val] of Object.entries(CHARTE_FICHE)) {
    assert.match(marque, new RegExp(`${cle}: "${val}"`), `${cle} diffère de MARQUE`);
  }
});

ok("plus aucun émoji", () => {
  assert.doesNotMatch(html, /\p{Extended_Pictographic}/u);
});

ok("aucun prix négocié / prix d'achat ni budget travaux, même transmis", () => {
  assert.ok(!html.includes(fr(187653)), "prix négocié imprimé");
  assert.ok(!html.includes(fr(43219)), "budget travaux imprimé");
  assert.doesNotMatch(html, /Prix d'achat|Prix achat|Budget travaux|Prix négocié/i);
});

ok("toutes les informations de la fiche précédente restent présentes", () => {
  for (const t of [
    "Projet fictif", "Client Fictif", "01/01/2000", "Analyse de rentabilité",
    "Rendement brut", "Rendement net", "Cash-flow S1", "Loyers mensuels",
    "Surface", "Logements", "Coût au m²", "Financement · scénario 1", "Apport", "Mensualité", "annuité",
    "Loyers mensuels par logement", "Projection cumulée sur 8 ans", "Revenus locatifs cumulés", "Cash-flow cumulé",
    "Indicateurs clés", "Loyers bruts annuels", "Charges d", "Annuité S1", "Rentabilité brute", "Rentabilité nette",
    "Cash-flow mensuel S1", "Cash-flow annuel S1", "Point d", "Marge de sécurité",
    "Notre appréciation", "Opportunité à approfondir", "Description fictive.", "Rafraîchissement fictif.", "Atouts fictifs.",
    "Logement 4", "Gestion / mois", fr(251987), fr(1660), "7,90 %", "6,50 %", "+196 €",
  ]) assert.ok(html.includes(t) || html.includes(esc(t)), `« ${t} » absent`);
  assert.match(html, /Coût total de l&#39;opération/);
  // Revenus cumulés en bleu, cash-flow cumulé en or.
  assert.match(html, new RegExp(`<polyline[^>]*stroke="${CHARTE_FICHE.bleu700}"`));
  assert.match(html, new RegExp(`<polyline[^>]*stroke="${CHARTE_FICHE.or500}"`));
  // Barres horizontales HTML (plus de SVG d'histogramme).
  assert.equal((html.match(/<em style="width:/g) || []).length, 4);
});

ok("localisation : ville, code postal et carte de la commune", () => {
  const loc = encartLocalisation(html);
  assert.ok(loc.includes("<b>Angers</b>"));
  assert.ok(loc.includes("49000"));
  assert.ok(loc.includes(`<iframe class="f-carte"`));
  assert.ok(loc.includes(`q=${encodeURIComponent("49000 Angers, France")}&amp;z=12&amp;output=embed`));
  assert.ok(html.includes("Angers (49000)"), "ville absente de l'en-tête");
});

ok("la carte ne contient jamais l'adresse complète (numéro + rue)", () => {
  for (const address of [base.address, "3 rue X 49000 Angers", "12 avenue Y, 44000 Nantes", "Rue Y, Angers"]) {
    const loc = encartLocalisation(construireHtmlFicheClientInvestisseur({ ...base, address }));
    assert.doesNotMatch(loc, /\b(rue|avenue)\b/i, `voie dans la carte (${address})`);
    assert.doesNotMatch(decodeURIComponent(loc.replace(/&amp;/g, "&")), /\b\d{1,4}\s+(rue|avenue)/i);
    assert.doesNotMatch(loc, /Exemple/);
  }
});

ok("ville introuvable → « Localisation non renseignée », aucune carte", () => {
  for (const address of ["", "3 rue X", "49000"]) {
    const h = construireHtmlFicheClientInvestisseur({ ...base, address });
    const loc = encartLocalisation(h);
    assert.ok(loc.includes("Localisation non renseignée"), `« ${address} »`);
    assert.doesNotMatch(h, /<iframe/);
  }
});

ok("aucun logement : « non renseigné », jamais 0 % ni un faux cash-flow", () => {
  const h = construireHtmlFicheClientInvestisseur({
    ...base, lots: [], totLoyer: 0, totLoyerAn: 0, rendementBrutPct: 0, rendementNetPct: -1.4,
    cashflowS1: -1200, pointEquilibreMois: 0, margeSecuritePct: NaN, surface: 0, description: "", travaux: "  ", atouts: undefined,
  });
  assert.ok(h.includes("Aucun logement renseigné"));
  assert.ok(h.includes("Projection impossible : aucun loyer renseigné"));
  assert.doesNotMatch(h, /0,00 %|−1,40 %|−1 200 €|<polyline/);
  assert.ok((h.match(/non renseigné/g) || []).length >= 10);
  assert.equal((h.match(/Non renseigné/g) || []).length, 3, "description, travaux, atouts vides");
  // Surface absente : ni surface ni coût au m².
  assert.doesNotMatch(h, /\b0 m²/);
});

ok("données entièrement vides : la fiche se construit sans faux chiffre", () => {
  const h = construireHtmlFicheClientInvestisseur({});
  assert.match(h, /^<!DOCTYPE html>/);
  assert.doesNotMatch(h, /NaN|undefined|Infinity|null €/);
  assert.doesNotMatch(h, /\b0 €/);
  assert.ok(h.includes("Localisation non renseignée"));
});

ok("logement sans loyer : signalé, et exclu des totaux avec une note", () => {
  const h = construireHtmlFicheClientInvestisseur({ ...base, lots: [lot(0), { ...lot(1), loyer: 0 }] });
  assert.ok(h.includes("loyer non renseigné"));
  assert.match(h, /Loyer non renseigné pour 1 logement/);
});

ok("10 logements : format compact (une page A4), toutes les lignes présentes", () => {
  const lots = Array.from({ length: 10 }, (_, i) => lot(i));
  const h = construireHtmlFicheClientInvestisseur({ ...base, lots });
  assert.ok(lots.length > SEUIL_LOTS_COMPACT);
  assert.match(h, /class="f-tbl compact"/);
  assert.match(h, /class="f-bars compact"/);
  assert.match(h, /class="page dense"/);
  for (let i = 1; i <= 10; i++) assert.ok(h.includes(`Logement ${i}<`) || h.includes(`Logement ${i} `), `Logement ${i}`);
  assert.equal((h.match(/<em style="width:/g) || []).length, 10);
  // 4 logements : format normal.
  assert.doesNotMatch(html, /f-tbl compact|page dense/);
});

ok("textes saisis échappés (aucune injection HTML)", () => {
  const h = construireHtmlFicheClientInvestisseur({ ...base, title: "<script>x</script>", address: "1 rue A, 49000 <b>Angers</b>" });
  assert.ok(!h.includes("<script>x</script>"));
  assert.ok(h.includes("&lt;script&gt;"));
});

ok("Simulateur : plus de texte générique imposé pour la description et les travaux", () => {
  const src = lire("src/Invest/Simulateur.jsx");
  const debut = src.indexOf("openFicheClientInvestisseurPDF({");
  const appel = src.slice(debut, src.indexOf("});", debut));
  assert.doesNotMatch(appel, /analysé par Profero Invest|Travaux à préciser/);
  assert.doesNotMatch(appel, /prixAchat|prixNegocie|budgetTravaux/);
});

const { htmlLogoGroupe, COULEURS_LOGO, HAUTEUR_MIN_COMPLET } = await import("../src/Invest/logoGroupe.mjs");
ok("logo Groupe : deux variantes, trois lignes, compact sous la taille minimale, URL non sûre refusée", () => {
  const f = htmlLogoGroupe({ symboleUrl: "https://x.test/s.png", variante: "fonce", hauteur: 80 });
  for (const t of ["PROFERO", "GROUPE", "Invest &amp; Rénovation", "#ffffff", "#d6a84c", "#b9c2d3", 'src="https://x.test/s.png"']) assert.ok(f.includes(t), t);
  const c = htmlLogoGroupe({ symboleUrl: "https://x.test/s.png", variante: "clair", hauteur: 80 });
  for (const t of ["#071426", "#b8872c", "#667085"]) assert.ok(c.includes(t), t);
  assert.ok(!c.includes("#d6a84c"));
  const petit = htmlLogoGroupe({ variante: "clair", hauteur: HAUTEUR_MIN_COMPLET - 1 });
  assert.ok(!petit.includes("Rénovation") && petit.includes("PROFERO") && petit.includes("GROUPE"), "compact");
  assert.ok(htmlLogoGroupe({ hauteur: 30, compact: false }).includes("Rénovation"), "compact forcé à non");
  assert.ok(htmlLogoGroupe({ symboleUrl: "javascript:alert(1)" }).includes('src="/logos/groupe-profero-symbole.png"'));
  assert.ok(htmlLogoGroupe({ symboleUrl: "data:image/png;base64,AAAA" }).includes("data:image/png;base64,AAAA"));
  assert.equal(Object.keys(COULEURS_LOGO).length, 2);
  assert.ok(existsSync(path.join(racine, "public/logos/groupe-profero-symbole.png")), "symbole présent");
});

console.log(`\n${n} contrôles verts (données fictives).`);
