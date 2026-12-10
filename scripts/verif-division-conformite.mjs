#!/usr/bin/env node
// Bilan final de conformité du projet « Division de bâtiments » (tâche 18).
//
//   node scripts/verif-division-conformite.mjs            (contrôle)
//   node scripts/verif-division-conformite.mjs --ecrire   (et réécrit le tableau de tests/division/CONFORMITE.md)
//
// Lance TOUS les contrôles scripts/verif-division-*.mjs (sauf celui-ci), lit leur
// bilan et produit le tableau « famille / nombre de cas / identiques / écarts
// connus et bornés / écarts non expliqués ». Rouge dès qu'il reste un écart non
// expliqué : un contrôle en échec, ou un bilan illisible (format inconnu).
// Le texte autour du tableau dans CONFORMITE.md (raisons des écarts connus, ce
// que les références ne couvrent pas) est écrit à la main ; seul le bloc entre
// les marqueurs <!-- tableau:debut --> et <!-- tableau:fin --> est réécrit.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CE_SCRIPT = "verif-division-conformite.mjs";
const MD = path.join(racine, "tests/division/CONFORMITE.md");

// Familles connues : libellé, nature (« ref » = comparé aux réponses du vrai Profero Plan ;
// « ecran » = écran, contrôlé sur les références et sur le code ; « structure » = fichiers, base, accès).
const FAMILLES = {
  "verif-division-references": ["Réponses de référence (fichiers, empreintes des DXF)", "structure"],
  "verif-division-geometrie": ["Géométrie (comparée à Shapely / GEOS)", "ref"],
  "verif-division-import": ["Import DXF (unités, classement, reconstruction iMapper)", "ref"],
  "verif-division-regles": ["Contraintes, gammes, moteur de règles, règles PRO", "ref"],
  "verif-division-releve": ["Relevé technique (fiches A–F, équipements, bilan, métrés)", "ref"],
  "verif-division-etat": ["État du plan et versions (annuler, rétablir, jalons)", "ref"],
  "verif-division-niveaux": ["Niveaux, validation de la géométrie, sortie paramétrique", "ref"],
  "verif-division-generateur": ["Générateur de découpes mode A", "ref"],
  "verif-division-redecoupage": ["Redécoupage mode B (opérations, gabarits, révisions)", "ref"],
  "verif-division-usages": ["Usages (saisie, statuts, affectations)", "ref"],
  "verif-division-exports": ["Exports de données (JSON, préparation 3D)", "ref"],
  "verif-division-contraintes": ["Écran Contraintes (étapes rejouées contre Profero Plan)", "ref"],
  "verif-division-ecran-import": ["Écran d'import et affichage du plan", "ecran"],
  "verif-division-ecran-releve": ["Écran du relevé technique", "ecran"],
  "verif-division-ecran-decoupes": ["Écran Découpes mode A", "ecran"],
  "verif-division-ecran-mode-b": ["Écran Découpes mode B", "ecran"],
  "verif-division-assistant": ["Assistant IA (outils, confirmations, plafond de coût, journal)", "ecran"],
  "verif-division-page": ["Espace Profero Plan (portail, accès par rôle, études, niveaux)", "structure"],
  "verif-division-tables": ["Tables de la base (protection, accès)", "structure"],
};

/** Bilan d'un contrôle → { cas, identiques, connus, echecs, unite } ou null (format inconnu). */
export function lireBilan(sortie) {
  const t = sortie.replace(/\r/g, "");
  let m;
  if ((m = /Total : (\d+) \/ (\d+) identiques, (\d+) écarts connus et bornés, (\d+) écarts non expliqués/.exec(t)))
    return { identiques: +m[1], cas: +m[2], connus: +m[3], echecs: +m[4], unite: "fichiers et contrôles" };
  if ((m = /(\d+)\/(\d+) vérifications reproduites à l'identique, (\d+) écarts connus et bornés, (\d+) échecs/.exec(t)))
    return { identiques: +m[1], cas: +m[2], connus: +m[3], echecs: +m[4], unite: "vérifications" };
  if ((m = /Total : (\d+) \/ (\d+) cas identiques/.exec(t))) return { identiques: +m[1], cas: +m[2], connus: 0, echecs: +m[2] - +m[1], unite: "cas" };
  if ((m = /(\d+)\/(\d+) cas reproduits à l'identique/.exec(t))) return { identiques: +m[1], cas: +m[2], connus: 0, echecs: +m[2] - +m[1], unite: "cas" };
  if ((m = /OK \((\d+) \/ (\d+) contrôles\)/.exec(t))) return { identiques: +m[1], cas: +m[2], connus: 0, echecs: +m[2] - +m[1], unite: "contrôles" };
  if ((m = /(\d+)\/(\d+) contrôles réussis/.exec(t))) return { identiques: +m[1], cas: +m[2], connus: 0, echecs: +m[2] - +m[1], unite: "contrôles" };
  const lignes = [...t.matchAll(/^\s*(OK|KO|ÉCHEC)\s+.*?: (\d+) \/ (\d+) cas reproduits/gm)];
  if (lignes.length) {
    const id = lignes.reduce((s, x) => s + +x[2], 0), n = lignes.reduce((s, x) => s + +x[3], 0);
    return { identiques: id, cas: n, connus: 0, echecs: n - id, unite: "cas" };
  }
  if ((m = /OK \((\d+) contrôles\)/.exec(t)) || (m = /^(\d+) contrôles réussis/m.exec(t)))
    return { identiques: +m[1], cas: +m[1], connus: 0, echecs: 0, unite: "contrôles" };
  return null;
}

function lancer(fichier) {
  return new Promise((ok) => {
    const t0 = Date.now();
    const p = spawn(process.execPath, [path.join("scripts", fichier)], { cwd: racine, env: { ...process.env, NODE_NO_WARNINGS: "1" } });
    let sortie = "";
    p.stdout.on("data", (d) => { sortie += d; });
    p.stderr.on("data", (d) => { sortie += d; });
    p.on("close", (code) => ok({ fichier, code, sortie, duree: (Date.now() - t0) / 1000 }));
  });
}

async function toutLancer(fichiers, parallele) {
  const resultats = [];
  const file = [...fichiers];
  await Promise.all(Array.from({ length: parallele }, async () => {
    while (file.length) {
      const f = file.shift();
      const r = await lancer(f);
      console.log(`   ${r.code === 0 ? "terminé" : "EN ÉCHEC"} ${f} (${r.duree.toFixed(0)} s)`);
      resultats.push(r);
    }
  }));
  return resultats;
}

const NATURE = { ref: "Comparées au vrai Profero Plan", ecran: "Écrans (références rejouées à travers l'écran, et code)", structure: "Fichiers, base et accès (pas de réponse de Profero Plan)" };

function tableau(lignes) {
  const nf = (x) => x.toLocaleString("fr-FR").replace(/ | /g, " ");
  const out = [];
  let tot = { cas: 0, identiques: 0, connus: 0, echecs: 0 };
  for (const nature of ["ref", "ecran", "structure", "autre"]) {
    const ls = lignes.filter((l) => l.nature === nature);
    if (!ls.length) continue;
    out.push(`\n**${NATURE[nature] || "Autres contrôles"}**\n`);
    out.push("| Famille de références | Contrôle | Nombre de cas | Identiques | Écarts connus et bornés | Écarts non expliqués |");
    out.push("|---|---|---:|---:|---:|---:|");
    for (const l of ls) {
      out.push(`| ${l.libelle} | \`${l.fichier.replace(/\.mjs$/, "")}\` | ${nf(l.cas)} ${l.unite} | ${nf(l.identiques)} | ${nf(l.connus)} | ${l.echecs ? `**${nf(l.echecs)}**` : "0"} |`);
      tot = { cas: tot.cas + l.cas, identiques: tot.identiques + l.identiques, connus: tot.connus + l.connus, echecs: tot.echecs + l.echecs };
    }
  }
  out.push(`\n**Total : ${nf(tot.cas)} cas et contrôles, ${nf(tot.identiques)} identiques, ${nf(tot.connus)} écarts connus et bornés, écarts non expliqués : ${nf(tot.echecs)}.**`);
  return { texte: out.join("\n"), tot };
}

const ecrire = process.argv.includes("--ecrire");
const fichiers = fs.readdirSync(path.join(racine, "scripts")).filter((f) => /^verif-division-.+\.mjs$/.test(f) && f !== CE_SCRIPT).sort();
console.log(`verif-division-conformite : ${fichiers.length} contrôles lancés`);
const resultats = await toutLancer(fichiers, Math.max(2, Math.min(6, os.cpus().length)));
const lignes = fichiers.map((f) => {
  const r = resultats.find((x) => x.fichier === f);
  const nom = f.replace(/\.mjs$/, "");
  const [libelle, nature] = FAMILLES[nom] || [`Contrôle ${nom.replace("verif-division-", "")}`, "autre"];
  const b = lireBilan(r.sortie);
  if (!b) return { fichier: f, libelle: `${libelle} — bilan illisible`, nature, cas: 0, identiques: 0, connus: 0, echecs: 1, unite: "contrôles", code: r.code };
  // Un contrôle en échec compte au moins un écart non expliqué, même si son bilan affiché semble complet.
  return { fichier: f, libelle, nature, ...b, echecs: r.code === 0 ? b.echecs : Math.max(1, b.echecs), code: r.code };
});
const { texte, tot } = tableau(lignes);
console.log(texte);
for (const l of lignes.filter((x) => x.echecs)) {
  const r = resultats.find((x) => x.fichier === l.fichier);
  console.log(`\n── ${l.fichier} (code ${r.code}) ──\n${r.sortie.split("\n").filter((x) => !/^ok\b/.test(x)).slice(-25).join("\n")}`);
}
if (ecrire) {
  const md = fs.readFileSync(MD, "utf8");
  const [a, b] = ["<!-- tableau:debut -->", "<!-- tableau:fin -->"];
  if (!md.includes(a) || !md.includes(b)) { console.error(`Marqueurs ${a} / ${b} absents de ${MD}`); process.exit(1); }
  fs.writeFileSync(MD, `${md.slice(0, md.indexOf(a) + a.length)}\n${texte}\n\n${md.slice(md.indexOf(b))}`);
  console.log(`\nTableau réécrit dans tests/division/CONFORMITE.md`);
}
// Le tableau écrit doit rester cohérent avec les contrôles présents : chaque contrôle y figure.
const MD_TEXTE = fs.readFileSync(MD, "utf8");
const absents = fichiers.filter((f) => !MD_TEXTE.includes(`\`${f.replace(/\.mjs$/, "")}\``));
if (absents.length) console.log(`\nAttention : contrôles absents du tableau de CONFORMITE.md (relancer avec --ecrire) : ${absents.join(", ")}`);
console.log(`\nÉcarts non expliqués : ${tot.echecs}`);
process.exit(tot.echecs ? 1 : 0);
