#!/usr/bin/env node
// scripts/quotidien-nettoyage-liste.mjs — Quotidien immobilier : liste des éléments DÉJÀ enregistrés (Légifrance,
// Judilibre) que le filtre thématique rejette aujourd'hui. Sert à écrire / revérifier la liste d'identifiants du
// nettoyage sql/20261214_quotidien_nettoyage_legifrance.sql.
//
// Pourquoi une liste d'identifiants et pas une condition SQL : le filtre vit dans le module pur
// src/Invest/quotidien/quotidienCollecte.mjs (expressions régulières JavaScript, titres sans accents). Le retraduire
// en SQL ferait deux filtres qui peuvent diverger ; ici c'est LE MÊME code qui décide, et la suppression ne touche
// que des lignes nommées une à une, vérifiées avant d'être supprimées.
//
// Service-public.fr (14/12/2026) : même méthode pour sql/20261214_quotidien_nettoyage_service_public.sql. La base ne
// garde pas le thème affiché sur la carte (badge) : le filtre est appliqué au titre seul (catégorie vide) ; le contrôle
// verif-quotidien-collecte vérifie que la liste est la même avec les badges de l'échantillon réel du 14/12/2026.
//
// Aucun accès réseau ni base : l'entrée est un export JSON (lecture seule) de la base :
//   select json_agg(json_build_object('id',id,'source_id',source_id,'cle',cle,'titre',titre,'resume',resume))
//   from public.invest_quotidien_elements where source_id in ('legifrance','judilibre','service_public');
// Usage : node scripts/quotidien-nettoyage-liste.mjs export.json
// Sortie : le tableau gardés / écartés, puis la liste d'identifiants au format SQL.
import { readFileSync } from "node:fs";
import * as Q from "../src/Invest/quotidien/quotidienCollecte.mjs";

/** Nature du texte telle que la collecte l'a rangée dans le résumé (« Nature : DECRET »). */
export const natureDuResume = (resume) => (String(resume ?? "").match(/^Nature : (.+)$/) || [])[1] || "";

export const SOURCES_NETTOYEES = ["legifrance", "judilibre", "service_public"];
/** Partage les lignes exportées en { gardes, ecartes } avec le filtre de la source (module pur). */
export function partager(lignes) {
  const gardes = [], ecartes = [];
  for (const l of lignes) {
    const source = Q.sourceParId(l.source_id);
    if (!source || !SOURCES_NETTOYEES.includes(source.id)) continue;
    const it = { titre: Q.nettoyerTexte(l.titre, Q.LONGUEURS.titre), resume: Q.nettoyerTexte(l.resume, Q.LONGUEURS.resume),
      categorie: source.id === "legifrance" ? natureDuResume(l.resume) : "" };
    const raison = source.id === "legifrance" ? Q.estDansLeThemeJo({ titre: it.titre, nature: it.categorie }).raison
      : source.id === "service_public" ? Q.estDansLeThemeServicePublic({ titre: it.titre }).raison : "theme";
    (Q.passeFiltre(source, it) ? gardes : ecartes).push({ ...l, raison });
  }
  return { gardes, ecartes };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const f = process.argv[2];
  if (!f) { console.error("Usage : node scripts/quotidien-nettoyage-liste.mjs export.json"); process.exit(2); }
  const { gardes, ecartes } = partager(JSON.parse(readFileSync(f, "utf8")));
  console.log(`GARDÉS (${gardes.length}) :`);
  for (const g of gardes) console.log(`  [${g.source_id}] ${g.titre}`);
  console.log(`\nÉCARTÉS (${ecartes.length}) :`);
  for (const e of ecartes) console.log(`  [${e.source_id}] (${e.raison}) ${e.titre}`);
  console.log(`\n-- ${ecartes.length} identifiant(s) pour le nettoyage :`);
  console.log(ecartes.map((e) => (e.cle ? `  ('${e.id}'::uuid, '${e.cle}')` : `  ('${e.id}'::uuid)`)).sort().join(",\n"));
}
