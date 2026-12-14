#!/usr/bin/env node
// Filet de sécurité du projet « regroupement des vérifications ».
//
//   node scripts/verif-regroupement-verifications.mjs
//
// Relit tous les .github/workflows/*.yml déclenchés sur pull_request et
// échoue si :
//   1. une commande de l'inventaire
//      (docs/projets/regroupement-verifications-inventaire.json) n'est plus
//      lancée par AUCUN de ces workflows — une vérification aurait été perdue ;
//      (une commande ne compte que si au moins une de ses étapes tourne sans
//      condition, sous « !cancelled() » / « always() », ou sous la condition
//      déjà inventoriée) ;
//   2. un de ces workflows a un travail qui ne se publie pas sous le nom
//      « verify » — la protection de main exige ce nom, sinon le travail ne
//      bloquerait pas la fusion — SAUF si la même série contient un travail
//      « verify » qui le liste dans ses `needs`, tourne toujours
//      (if: always()) et contrôle le résultat de ses `needs`
//      (toJSON(needs)) ; un travail « verify » qui a des `needs` doit
//      lui-même respecter ces deux dernières règles (sinon un lot en échec le
//      ferait « ignorer », ce que GitHub compte comme un succès) ;
//   3. un de ces workflows marque une étape ou un travail
//      « continue-on-error » — un échec ne ferait plus échouer le contrôle ;
//   4. la série unique .github/workflows/verifications.yml manque, a un
//      filtre de chemins, ou son travail « verify » ne liste pas TOUS les
//      autres travaux de la série dans ses `needs` ;
//   5. une autre série déclenchée sur pull_request apparaît (hors
//      verifications.yml et verify-regroupement-verifications.yml) — règle de
//      CLAUDE.md, Conventions : on ajoute des étapes à la série unique.
//
// Une commande lancée plusieurs fois reste valable ; une commande nouvelle
// (absente de l'inventaire) est acceptée. L'inventaire n'est jamais
// régénéré à partir des workflows regroupés : il reste la référence.
//
// Node pur, aucune dépendance, aucun accès réseau.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  seriesPullRequest,
  NOM_CONTROLE_EXIGE,
  SERIE_UNIQUE,
  estToujours,
  conditionSansEffet,
} from "./lib/workflowsVerifications.mjs";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHEMIN_INVENTAIRE = "docs/projets/regroupement-verifications-inventaire.json";

const erreurs = [];

const cheminInventaire = join(RACINE, CHEMIN_INVENTAIRE);
if (!existsSync(cheminInventaire)) {
  console.error(`ÉCHEC : inventaire introuvable (${CHEMIN_INVENTAIRE}).`);
  process.exit(1);
}
const inventaire = JSON.parse(readFileSync(cheminInventaire, "utf8"));
const attendues = (inventaire.commandes ?? []).map((c) => c.commande);
if (attendues.length === 0) {
  console.error(`ÉCHEC : l'inventaire ${CHEMIN_INVENTAIRE} ne liste aucune commande.`);
  process.exit(1);
}

let series;
try {
  series = seriesPullRequest(RACINE);
} catch (e) {
  console.error(`ÉCHEC : un workflow est illisible — ${e.message}`);
  process.exit(1);
}

// 1. Aucune commande inventoriée perdue.
const lancees = new Map();
for (const s of series) {
  for (const c of s.commandes) {
    if (!lancees.has(c.commande)) lancees.set(c.commande, []);
    lancees.get(c.commande).push({ serie: s.fichier, condition: c.condition });
  }
}
for (const c of inventaire.commandes) {
  const conditionsInventoriees = new Set((c.lancements ?? []).map((l) => l.condition).filter(Boolean));
  const effectives = (lancees.get(c.commande) ?? []).filter(
    (l) => conditionSansEffet(l.condition) || conditionsInventoriees.has(l.condition),
  );
  if (lancees.has(c.commande) && effectives.length === 0) {
    erreurs.push(
      `Vérification affaiblie : « ${c.commande} » n'est plus lancée que sous condition (` +
        lancees.get(c.commande).map((l) => `${l.serie} : ${l.condition}`).join(" ; ") +
        `).`,
    );
    continue;
  }
  if (!lancees.has(c.commande)) {
    const origine = (c.lancements ?? []).map((l) => `${l.serie}, étape « ${l.etape ?? "sans nom"} »`).join(" ; ");
    erreurs.push(
      `Vérification perdue : « ${c.commande} » n'est plus lancée par aucun workflow déclenché sur pull_request` +
        (origine ? ` (inventoriée dans : ${origine}).` : "."),
    );
  }
}

// 2. Chaque travail doit se publier sous le nom exigé par main.
// 3. Aucun échec ne doit être ignoré.
// Un travail « verify » final est valable s'il tourne toujours et lit le
// résultat de tous ses needs.
const finalValable = (t) => estToujours(t.condition) && t.controle_needs;
for (const s of series) {
  if (s.travaux.length === 0) erreurs.push(`${s.fichier} : aucun travail défini.`);
  const finaux = s.travaux.filter((t) => t.nom_du_controle === NOM_CONTROLE_EXIGE && t.needs.length > 0);
  for (const f of finaux) {
    if (!estToujours(f.condition)) {
      erreurs.push(
        `${s.fichier} : le travail « ${f.id} » (verify) dépend d'autres travaux mais ne tourne pas toujours (if: always() manquant) : un lot en échec le ferait ignorer, et GitHub laisserait passer la fusion.`,
      );
    }
    if (!f.controle_needs) {
      erreurs.push(
        `${s.fichier} : le travail « ${f.id} » (verify) ne contrôle pas le résultat de ses needs (étape avec env: … \${{ toJSON(needs) }} attendue) : il serait vert même si un lot échoue.`,
      );
    }
    for (const n of f.needs) {
      if (!s.travaux.some((t) => t.id === n)) erreurs.push(`${s.fichier} : « ${f.id} » dépend d'un travail inexistant « ${n} ».`);
    }
  }
  for (const t of s.travaux) {
    if (
      t.nom_du_controle !== NOM_CONTROLE_EXIGE &&
      !finaux.some((f) => f.needs.includes(t.id) && finalValable(f))
    ) {
      erreurs.push(
        `${s.fichier} : le travail « ${t.id} » se publie sous le nom « ${t.nom_du_controle} » au lieu de « ${NOM_CONTROLE_EXIGE} », et aucun travail « ${NOM_CONTROLE_EXIGE} » de la série ne contrôle son résultat (needs + if: always() + toJSON(needs)) : il ne bloquerait pas la fusion sur main.`,
      );
    }
    if (t.continue_on_error && t.continue_on_error !== "false") {
      erreurs.push(`${s.fichier} : le travail « ${t.id} » ignore ses échecs (continue-on-error).`);
    }
  }
  for (const c of s.commandes) {
    if (c.continue_on_error && c.continue_on_error !== "false") {
      erreurs.push(`${s.fichier} : l'étape « ${c.etape ?? c.commande} » ignore ses échecs (continue-on-error).`);
    }
  }
}

// 4. La série unique : sans filtre de chemins, et son « verify » contrôle
// tous les autres travaux.
const unique = series.find((s) => s.fichier === SERIE_UNIQUE);
if (!unique) {
  erreurs.push(`${SERIE_UNIQUE} : série unique introuvable (ou non déclenchée sur pull_request).`);
} else {
  if (unique.filtre_chemins) {
    erreurs.push(`${SERIE_UNIQUE} : filtre de chemins présent — la série unique doit tourner sur toute demande de fusion.`);
  }
  const finaux = unique.travaux.filter((t) => t.nom_du_controle === NOM_CONTROLE_EXIGE);
  if (finaux.length !== 1) {
    erreurs.push(`${SERIE_UNIQUE} : ${finaux.length} travaux « ${NOM_CONTROLE_EXIGE} » au lieu d'un seul travail final.`);
  } else {
    const f = finaux[0];
    const autres = unique.travaux.filter((t) => t !== f).map((t) => t.id);
    const manquants = autres.filter((id) => !f.needs.includes(id));
    if (manquants.length) {
      erreurs.push(`${SERIE_UNIQUE} : le travail « ${f.id} » ne liste pas dans ses needs : ${manquants.join(", ")}.`);
    }
    if (autres.length === 0) erreurs.push(`${SERIE_UNIQUE} : aucun lot de vérifications avant le travail « ${f.id} ».`);
    if (!finalValable(f)) {
      erreurs.push(`${SERIE_UNIQUE} : le travail « ${f.id} » doit tourner toujours (if: always()) et contrôler le résultat de tous ses needs (toJSON(needs)).`);
    }
  }
}

// 5. Aucune nouvelle série de vérification : tout va dans la série unique.
const SERIES_AUTORISEES = new Set([SERIE_UNIQUE, ".github/workflows/verify-regroupement-verifications.yml"]);
for (const s of series) {
  if (!SERIES_AUTORISEES.has(s.fichier)) {
    erreurs.push(
      `Nouvelle série de vérification « ${s.fichier} » : ajouter ses étapes dans .github/workflows/verifications.yml (lot rapides / base-embarquee / dependances / construction) — règle de CLAUDE.md, Conventions.`,
    );
  }
}

const nouvelles = [...lancees.keys()].filter((c) => !attendues.includes(c));

if (erreurs.length) {
  console.error(`ÉCHEC — ${erreurs.length} problème(s) :`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(
  `OK — ${attendues.length} commandes inventoriées, toutes encore lancées ` +
    `(${series.length} workflows déclenchés sur pull_request ; chaque travail est « ${NOM_CONTROLE_EXIGE} » ou contrôlé par un « ${NOM_CONTROLE_EXIGE} » final ; ${SERIE_UNIQUE} sans filtre de chemins).`,
);
if (nouvelles.length) console.log(`${nouvelles.length} commande(s) nouvelle(s) hors inventaire (acceptées).`);
