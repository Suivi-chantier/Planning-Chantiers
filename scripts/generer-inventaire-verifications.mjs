#!/usr/bin/env node
// Génère l'inventaire des vérifications lancées sur chaque demande de fusion.
//
//   node scripts/generer-inventaire-verifications.mjs
//
// Lit tous les .github/workflows/*.yml déclenchés sur pull_request et écrit
// docs/projets/regroupement-verifications-inventaire.json : pour chaque
// commande de vérification (node scripts/..., node --test ..., git diff ...),
// la commande exacte, l'étape, la série d'origine et la préparation dont elle
// a besoin (aucune / pglite / npm ci / build / autres installations).
//
// Cet inventaire est la référence du filet de sécurité
// scripts/verif-regroupement-verifications.mjs : une commande inventoriée ne
// doit jamais disparaître des workflows.
//
// Node pur, aucune dépendance, aucun accès réseau.

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  seriesPullRequest,
  categoriePreparation,
  classerPreparation,
  NOM_CONTROLE_EXIGE,
} from "./lib/workflowsVerifications.mjs";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
export const CHEMIN_INVENTAIRE = "docs/projets/regroupement-verifications-inventaire.json";

function compter(liste, cle) {
  const res = {};
  for (const x of liste) res[cle(x)] = (res[cle(x)] ?? 0) + 1;
  return Object.fromEntries(Object.entries(res).sort(([a], [b]) => a.localeCompare(b)));
}

function poids(categorie) {
  return categorie === "aucune" ? 0 : categorie.split(" + ").length;
}

const series = seriesPullRequest(RACINE);

// Commandes uniques, avec chacun de leurs lancements.
const parCommande = new Map();
for (const s of series) {
  for (const c of s.commandes) {
    if (!parCommande.has(c.commande)) parCommande.set(c.commande, []);
    parCommande.get(c.commande).push({
      serie: s.fichier,
      etape: c.etape,
      travail: c.travail,
      condition: c.condition,
      preparation_de_la_serie: s.preparation,
      preparation_avant: c.preparation_avant,
      preparation_avant_resumee: categoriePreparation(
        new Set(c.preparation_avant.map(classerPreparation)),
      ),
    });
  }
}
const commandes = [...parCommande.entries()]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([commande, lancements]) => ({
    commande,
    genre: /^node (?:--[\w=-]+ )*scripts\/verif-/.test(commande)
      ? "script verif-*"
      : /^node (?:--[\w=-]+ )*scripts\//.test(commande)
        ? "autre script"
        : /^node (?:--[\w=-]+ )*--test\b/.test(commande)
          ? "tests node --test"
          : "autre commande",
    // Préparation la plus légère avec laquelle la commande tourne aujourd'hui
    // quelque part (étapes de préparation placées avant elle dans sa série).
    preparation_minimale: lancements
      .map((l) => l.preparation_avant_resumee)
      .sort((a, b) => poids(a) - poids(b) || a.localeCompare(b))[0],
    lancements,
  }));

const anomalies = [];
for (const s of series) {
  for (const t of s.travaux) {
    if (t.nom_du_controle !== NOM_CONTROLE_EXIGE) {
      anomalies.push(`${s.fichier} : travail « ${t.id} » publié sous le nom « ${t.nom_du_controle} » (non bloquant pour main)`);
    }
  }
  if (!s.filtre_chemins) anomalies.push(`${s.fichier} : aucun filtre de chemins (lancée sur toute demande de fusion)`);
  for (const c of s.commandes) {
    if (c.condition) anomalies.push(`${s.fichier} : « ${c.commande} » ne tourne que sous condition (${c.condition})`);
  }
}

const scriptsVerif = new Set(
  commandes
    .map((c) => c.commande.match(/scripts\/(verif-[\w.-]+\.mjs)/)?.[1])
    .filter(Boolean),
);

const inventaire = {
  description:
    "Inventaire des vérifications lancées sur les demandes de fusion (workflows déclenchés sur pull_request). " +
    "Généré par scripts/generer-inventaire-verifications.mjs ; ne pas modifier à la main. " +
    "Référence du filet scripts/verif-regroupement-verifications.mjs : chaque commande listée doit rester lancée par au moins un workflow.",
  resume: {
    series_pull_request: series.length,
    commandes_uniques: commandes.length,
    lancements: commandes.reduce((n, c) => n + c.lancements.length, 0),
    scripts_verif_uniques: scriptsVerif.size,
    commandes_par_genre: compter(commandes, (c) => c.genre),
    commandes_par_preparation_minimale: compter(commandes, (c) => c.preparation_minimale),
    series_par_preparation: compter(series, (s) => s.preparation),
    series_sans_filtre_de_chemins: series.filter((s) => !s.filtre_chemins).map((s) => s.fichier),
    anomalies,
  },
  commandes,
  series: series.map((s) => ({
    fichier: s.fichier,
    nom: s.nom,
    travaux: s.travaux.map((t) => t.nom_du_controle),
    filtre_chemins: s.filtre_chemins,
    preparation: s.preparation,
    preparation_commandes: s.preparation_commandes,
    commandes: s.commandes.map((c) => c.commande),
  })),
};

writeFileSync(join(RACINE, CHEMIN_INVENTAIRE), JSON.stringify(inventaire, null, 2) + "\n");
console.log(`Inventaire écrit : ${CHEMIN_INVENTAIRE}`);
console.log(JSON.stringify(inventaire.resume, null, 2));
