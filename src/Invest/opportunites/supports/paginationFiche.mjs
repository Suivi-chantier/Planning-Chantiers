// src/Invest/opportunites/supports/paginationFiche.mjs — mise en page A4 de la
// fiche commerciale (tâche 3f réseaux, demande de Matthieu du 10/12/2026).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord, aucun
// accès au navigateur. Il reçoit des hauteurs de blocs MESURÉES (en pixels, à
// 794 px de large, par `mesureFiche.js` côté navigateur) et renvoie le plan des
// pages. Façade front : `paginationFiche.js`. Le rendu HTML
// (`ficheCommerciale.mjs`) suit ce plan tel quel : l'aperçu, l'impression et le
// PDF montrent donc les mêmes pages.
//
// Règle retenue (une seule, appliquée dans cet ordre) :
//   1. Le contenu tient sur une page A4 tel quel → 1 page, comme avant.
//   2. Sinon, mise en page « resserrée » (photo principale moins haute, galerie
//      et photos plus compactes, espacements réduits), puis au besoin une
//      réduction d'échelle par pas de 1 %, jamais sous PLANCHER_ECHELLE (85 %)
//      pour rester lisible.
//   3. Sinon, autant de pages A4 que nécessaire : on garde la mise en page la
//      moins resserrée qui donne le plus petit nombre de pages (le même
//      resserrage avec le même plancher sert à éviter une dernière page presque
//      vide). Coupures uniquement ENTRE des blocs : un bloc (section avec son
//      titre, tableau, liste de points, galerie, carte) n'est jamais coupé, donc
//      un titre de section n'est jamais seul en bas de page. Une rangée à deux
//      colonnes peut se poursuivre sur la page suivante, colonne par colonne.
//   4. Un bloc plus haut qu'une page entière est placé seul sur sa page et
//      réduit juste assez pour y tenir ; c'est signalé (avertissement).
//
// Format des mesures (une par mise en page, `normal` et `serre`) :
//   { rangs: [{ cle, chrome, colonnes: [[{ cle, h }]] }], pied, enteteSuite }
//   - rang      : bande horizontale de la fiche (photo, indicateurs, colonnes…) ;
//   - chrome    : hauteur propre de la rangée hors blocs (marges, espacements) ;
//   - colonnes  : une ou deux colonnes de blocs, dans l'ordre d'affichage ;
//   - pied      : hauteur du pied (mentions, coordonnées, « Page n / N »),
//                 présent sur CHAQUE page ;
//   - enteteSuite : hauteur du petit en-tête des pages 2 et suivantes.
//   `parFacteur` (facultatif) : { "0.89": mesure, … } — la mise en page resserrée
//   MESURÉE À LA LARGEUR OÙ ELLE SERA AFFICHÉE pour chaque facteur essayé. Une page
//   réduite à 89 % est composée sur 794 / 0,89 = 892 px puis réduite : ses colonnes
//   sont plus larges, la carte (largeur 100 %, proportions fixes) plus haute, les
//   textes passent autrement à la ligne. Les hauteurs mesurées à 794 px ne valent
//   donc pas pour elle (tâche 3i réseaux : sur la vraie fiche OPP-2026-0003 v2, la
//   colonne de droite grandissait de 24 px et l'encadré « Recevoir le dossier
//   complet » était rogné en bas). Sans cette mesure, `serre` sert pour tous les facteurs.
//
// Plan renvoyé :
//   { mode: "normal" | "serre", facteur, nbPages, pages: [{ facteur, rangs: [{ cle, colonnes: [[cleBloc]] }] }],
//     tropHauts: [{ cle, libelle, facteur }], avertissements: [texte], resume: texte }

export const HAUTEUR_PAGE_FICHE = 1118; // 297 mm à 794 px de large, moins l'arrondi (évite une page blanche à l'impression)
export const MARGE_SECURITE = 6; // px gardés libres en bas de chaque page (arrondis du navigateur)
export const PLANCHER_ECHELLE = 0.85; // jamais en dessous : lisibilité
export const PAS_ECHELLE = 0.01;

export const LIBELLES_BLOCS = Object.freeze({
  hero: "Photo principale et titre", kpis: "Indicateurs", tete: "En-tête", acc: "Accroche", tuiles: "Indicateurs",
  projet: "Le projet", points: "Points forts", risques: "Risques identifiés", galerie: "Photos", localisation: "Localisation",
  financement: "Financement et investissement", logements: "Les logements", bande: "Photos", cta: "Recevoir le dossier complet",
});
export const libelleBloc = (cle) => LIBELLES_BLOCS[cle] || String(cle);

const nombre = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
const somme = (blocs) => blocs.reduce((s, b) => s + b.h, 0);
const pourcent = (f) => `${Math.round(f * 100)} %`;
const arrondi = (f) => Math.round(f * 1000) / 1000;

/** Mesure propre : nombres positifs, blocs nommés ; une rangée sans bloc est ignorée. */
export function normaliserMesure(m) {
  if (!m || typeof m !== "object" || !Array.isArray(m.rangs)) return null;
  const rangs = m.rangs.map((r) => ({
    cle: String(r?.cle ?? ""),
    chrome: nombre(r?.chrome),
    colonnes: (Array.isArray(r?.colonnes) ? r.colonnes : []).map((c) => (Array.isArray(c) ? c : [])
      .filter((b) => b && b.cle != null).map((b) => ({ cle: String(b.cle), h: nombre(b.h) }))),
  })).filter((r) => r.cle && r.colonnes.some((c) => c.length));
  return { rangs, pied: nombre(m.pied), enteteSuite: nombre(m.enteteSuite) };
}

/**
 * Découpe en pages pour une mesure et un facteur d'échelle donnés.
 * Toujours fini : chaque tour place au moins un bloc ou ferme une page non vide.
 */
export function paginer(mesure, { facteur = 1, hauteurPage = HAUTEUR_PAGE_FICHE } = {}) {
  const m = normaliserMesure(mesure);
  if (!m) return { pages: [], tropHauts: [] };
  const cap = (hauteurPage - MARGE_SECURITE) / facteur; // place disponible, en pixels non réduits
  const dispo = (n) => cap - m.pied - (n > 0 ? m.enteteSuite : 0);
  const pages = [];
  const tropHauts = [];
  let page = { facteur, rangs: [] };
  let occupe = 0;
  const fermer = () => { pages.push(page); page = { facteur, rangs: [] }; occupe = 0; };

  for (const rang of m.rangs) {
    let reste = rang.colonnes.map((c) => [...c]);
    while (reste.some((c) => c.length)) {
      const libre = dispo(pages.length) - occupe;
      const toute = rang.chrome + Math.max(...reste.map(somme));
      if (toute <= libre) { // la rangée (ou ce qu'il en reste) tient entière
        page.rangs.push({ cle: rang.cle, colonnes: reste.map((c) => c.map((b) => b.cle)) });
        occupe += toute;
        break;
      }
      // Sinon : on prend, colonne par colonne, les blocs entiers qui tiennent.
      const pris = reste.map((c) => {
        const out = []; let s = 0;
        for (const b of c) { if (rang.chrome + s + b.h <= libre) { out.push(b); s += b.h; } else break; }
        return out;
      });
      if (pris.some((p) => p.length)) {
        page.rangs.push({ cle: rang.cle, colonnes: pris.map((p) => p.map((b) => b.cle)) });
        occupe += rang.chrome + Math.max(...pris.map(somme));
        reste = reste.map((c, i) => c.slice(pris[i].length));
        fermer();
        continue;
      }
      if (page.rangs.length) { fermer(); continue; } // page entamée : on passe à la suivante
      // Page vide et rien ne tient : bloc plus haut qu'une page → seul, réduit juste assez.
      const i = reste.findIndex((c) => c.length);
      const b = reste[i][0];
      const besoin = rang.chrome + b.h + m.pied + (pages.length > 0 ? m.enteteSuite : 0);
      const f = arrondi(Math.min(facteur, (hauteurPage - MARGE_SECURITE) / besoin));
      page.facteur = f;
      page.rangs.push({ cle: rang.cle, colonnes: reste.map((c, j) => (j === i ? [b.cle] : [])) });
      tropHauts.push({ cle: b.cle, libelle: libelleBloc(b.cle), facteur: f });
      reste = reste.map((c, j) => (j === i ? c.slice(1) : c));
      fermer();
    }
  }
  if (page.rangs.length || !pages.length) pages.push(page);
  return { pages, tropHauts };
}

/** Facteurs essayés pour une mise en page resserrée : 100 %, 99 %… jusqu'au plancher. */
export function facteursEssayes(plancher = PLANCHER_ECHELLE, pas = PAS_ECHELLE) {
  const out = [];
  for (let k = 0; ; k += 1) {
    const f = Math.round((1 - k * pas) * 1000) / 1000;
    if (f < plancher - 1e-9) break;
    out.push(f);
  }
  return out;
}

/** Clé d'un facteur dans `parFacteur` : « 0.89 ». */
export const cleFacteur = (f) => (Math.round(Number(f) * 100) / 100).toFixed(2);

/**
 * Plan de la fiche. `mesures` : { normal, serre, parFacteur } (serre et parFacteur facultatifs).
 * Renvoie null si les mesures sont inutilisables (l'appelant garde alors le rendu d'une page).
 */
export function planifierFiche(mesures, { hauteurPage = HAUTEUR_PAGE_FICHE, plancher = PLANCHER_ECHELLE, pas = PAS_ECHELLE } = {}) {
  const normal = normaliserMesure(mesures?.normal);
  if (!normal) return null;
  const serre = normaliserMesure(mesures?.serre);
  const essais = [{ mode: "normal", mesure: normal, facteur: 1 }];
  const parFacteur = mesures?.parFacteur && typeof mesures.parFacteur === "object" ? mesures.parFacteur : {};
  for (const f of facteursEssayes(plancher, pas)) {
    const exacte = f < 1 ? normaliserMesure(parFacteur[cleFacteur(f)]) : null;
    essais.push({ mode: serre ? "serre" : "normal", mesure: exacte || serre || normal, facteur: f });
  }
  let meilleur = null;
  for (const e of essais) {
    const r = paginer(e.mesure, { facteur: e.facteur, hauteurPage });
    // Le moins de pages possible ; à égalité, la mise en page la moins resserrée (première essayée).
    if (!meilleur || r.pages.length < meilleur.r.pages.length) meilleur = { e, r };
    if (meilleur.r.pages.length === 1) break;
  }
  const { e, r } = meilleur;
  const n = r.pages.length;
  const avertissements = r.tropHauts.map((t) => `Le bloc « ${t.libelle} » est plus haut qu'une page A4 : il est placé seul sur sa page et réduit à ${pourcent(t.facteur)}. Raccourcissez le texte pour le rendre plus lisible.`);
  const resserre = e.mode === "serre" || e.facteur < 1;
  const resume = `${n} page${n > 1 ? "s" : ""} A4${resserre ? `, mise en page resserrée${e.facteur < 1 ? ` (${pourcent(e.facteur)})` : ""}` : ""}`;
  return { mode: e.mode, facteur: e.facteur, nbPages: n, pages: r.pages, tropHauts: r.tropHauts, avertissements, resume };
}

/** Plan d'une seule page, sans mesure (rendu par défaut : aperçu avant mesure, tests). */
export function planUnePage(rangs) {
  return {
    mode: "normal", facteur: 1, nbPages: 1, mesure: false, tropHauts: [], avertissements: [], resume: "1 page A4",
    pages: [{ facteur: 1, rangs: rangs.map((r) => ({ cle: r.cle, colonnes: r.colonnes.map((c) => c.map((b) => b.cle)) })) }],
  };
}

/** Clés de blocs d'un plan, dans l'ordre (pour vérifier qu'aucun bloc n'est perdu ni répété). */
export const blocsDuPlan = (plan) => (plan?.pages || []).flatMap((p) => p.rangs.flatMap((r) => r.colonnes.flat()));

/** Le plan couvre-t-il exactement ces blocs (chacun une fois) ? Sinon il est périmé : on ne l'utilise pas. */
export function planCouvre(plan, cles) {
  const a = blocsDuPlan(plan);
  if (a.length !== cles.length || new Set(a).size !== a.length) return false;
  return cles.every((c) => a.includes(c));
}
