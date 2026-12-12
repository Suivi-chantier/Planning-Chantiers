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
//   2. un de ces workflows a un travail qui ne se publie pas sous le nom
//      « verify » — la protection de main exige ce nom, sinon le travail ne
//      bloquerait pas la fusion ;
//   3. un de ces workflows marque une étape ou un travail
//      « continue-on-error » — un échec ne ferait plus échouer le contrôle.
//
// Une commande lancée plusieurs fois reste valable ; une commande nouvelle
// (absente de l'inventaire) est acceptée.
//
// Node pur, aucune dépendance, aucun accès réseau.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { seriesPullRequest, NOM_CONTROLE_EXIGE } from "./lib/workflowsVerifications.mjs";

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
    lancees.get(c.commande).push(s.fichier);
  }
}
for (const c of inventaire.commandes) {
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
for (const s of series) {
  if (s.travaux.length === 0) erreurs.push(`${s.fichier} : aucun travail défini.`);
  for (const t of s.travaux) {
    if (t.nom_du_controle !== NOM_CONTROLE_EXIGE) {
      erreurs.push(
        `${s.fichier} : le travail « ${t.id} » se publie sous le nom « ${t.nom_du_controle} » au lieu de « ${NOM_CONTROLE_EXIGE} » : il ne bloquerait pas la fusion sur main.`,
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

const nouvelles = [...lancees.keys()].filter((c) => !attendues.includes(c));

if (erreurs.length) {
  console.error(`ÉCHEC — ${erreurs.length} problème(s) :`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(
  `OK — ${attendues.length} commandes inventoriées, toutes encore lancées ` +
    `(${series.length} workflows déclenchés sur pull_request, tous les travaux nommés « ${NOM_CONTROLE_EXIGE} »).`,
);
if (nouvelles.length) console.log(`${nouvelles.length} commande(s) nouvelle(s) hors inventaire (acceptées).`);
