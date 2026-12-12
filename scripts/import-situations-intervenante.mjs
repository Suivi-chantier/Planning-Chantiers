#!/usr/bin/env node
// Import des situations du classeur de l'intervenante (31/10/26, 15/11/26,
// 30/11/26) et des bases « base intervenante » de Briollay au 30/11/26 —
// projet « Tableau d'avancement des situations », tâche 5
// (docs/projets/tableau-avancement-situations.md).
//
// Ce script NE SE CONNECTE À AUCUNE BASE. Il lit les feuilles du classeur et un
// export JSON de la base (lecture seule), construit les insertions avec le
// module pur src/Renovation/importSituationExcel.mjs et écrit un fichier SQL :
//
//   - par défaut, mode SIMULATION : un bloc DO qui insère tout, relit (nombre
//     de situations, lignes, valeurs, totaux, bases) puis LÈVE UNE EXCEPTION
//     portant la relecture : la transaction est annulée, rien n'est écrit ;
//   - --appliquer : les mêmes insertions dans begin … commit. Import RÉEL =
//     reprise de données : tâche 5b, seulement après l'accord de François.
//
// Étapes :
//   1. Feuilles du classeur, au choix :
//        --classeur <fichier.xlsx> --feuille "<nom>"   (répétables, lus avec exceljs)
//        --feuilles-json <feuilles.json>               ([{ classeur, feuille, lignes: [[{ valeur, formule }|null, …], …] }])
//   2. Requête d'export (lecture seule) à exécuter sur la base :
//        node scripts/import-situations-intervenante.mjs --requete <feuilles…>
//      puis enregistrer son résultat (objet { devis, chantiers, operations, factures }) dans export.json.
//   3. Construction :
//        node scripts/import-situations-intervenante.mjs <feuilles…> --export export.json --sortie ./import [--appliquer]
//      → <sortie>/import-situations-simulation.sql (ou -appliquer.sql) et <sortie>/rapport-import-situations.json.
//      --lignes-de AAAA-MM-JJ (simulation seulement) : n'insère que les lignes de cette
//      situation (les autres gardent leur en-tête) — charge allégée pour un essai.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import {
  construireSituationImport, basesIntervenante, chainerSituations, chargeImport, sqlImport, caseDepuisExceljs,
} from "../src/Renovation/importSituationExcel.mjs";
import { rattacherDevis } from "../src/Renovation/situationAvancementDonnees.mjs";

/** UUID déterministe (format v5, SHA-1) : rejouer l'import donne les mêmes identifiants. */
export function uuidDepuis(texte) {
  const h = createHash("sha1").update(`profero-situations:${texte}`).digest();
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString("hex");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}

/** Affaires (« #NN ») et montants (colonne C) cités par les feuilles : bornent l'export des devis. */
export function affairesEtMontants(feuilles) {
  const affaires = new Set();
  const montants = new Set();
  feuilles.forEach((f) => (f.lignes || []).forEach((r) => {
    const a = r?.[0]?.valeur ?? r?.[0];
    const c = r?.[2]?.valeur ?? r?.[2];
    const m = /^#\s*(\d+)/.exec(String(a ?? "").trim());
    if (m) affaires.add(Number(m[1]));
    if (typeof c === "number" && Number.isFinite(c) && c > 0) montants.add(Math.round(c * 100) / 100);
  }));
  return { affaires: [...affaires].sort((a, b) => a - b), montants: [...montants].sort((a, b) => a - b) };
}

/** Requête d'export, en lecture seule, des données nécessaires au rapprochement. */
export function requeteExport({ affaires, montants }) {
  const a = affaires.length ? affaires.join(", ") : "null";
  const m = montants.length ? montants.join(", ") : "null";
  return `-- Export en lecture seule pour l'import des situations de l'intervenante (tableau d'avancement, tâche 5).
with cand as (
  select progbat_quote_id, progbat_yard_id from public.progbat_devis
  where progbat_business_id = any (array[${a}]::bigint[]) or round(montant_ht::numeric, 2) = any (array[${m}]::numeric[])
), dv as (
  select * from public.progbat_devis
  where progbat_quote_id in (select progbat_quote_id from cand) or progbat_yard_id in (select progbat_yard_id from cand where progbat_yard_id is not null)
), fa as (
  select distinct chantier_id, progbat_quote_id from public.chantier_factures_client
  where progbat_quote_id in (select progbat_quote_id from dv) and chantier_id is not null
)
select json_build_object(
  'devis', (select json_agg(json_build_array(progbat_quote_id, code, progbat_business_id, progbat_yard_id, montant_ht, statut, nature,
     present_dans_progbat, left(regexp_replace(coalesce(objet, ''), '<[^>]*>', ' ', 'g'), 80)) order by progbat_quote_id) from dv),
  'chantiers', (select json_agg(json_build_array(id, nom, operation_id, statut, archive_le is not null, progbat_yard_id, progbat_business_id) order by id) from public.chantiers),
  'operations', (select json_agg(json_build_array(id, nom) order by id) from public.operations),
  'factures', (select json_agg(json_build_array(chantier_id, progbat_quote_id)) from fa)
) as export;`;
}

/** Export compact (tableaux) → objets attendus par les modules. */
export function lireExport(brut) {
  const obj = Array.isArray(brut) ? (brut[0]?.export ?? brut[0]) : (brut.export ?? brut);
  const e = typeof obj === "string" ? JSON.parse(obj) : obj;
  for (const cle of ["devis", "chantiers", "operations"]) if (!Array.isArray(e?.[cle])) throw new Error(`Export incomplet : « ${cle} » manquant.`);
  const tab = (x, champs) => (Array.isArray(x) ? Object.fromEntries(champs.map((c, i) => [c, x[i]])) : x);
  return {
    devis: e.devis.map((x) => tab(x, ["progbat_quote_id", "code", "progbat_business_id", "progbat_yard_id", "montant_ht", "statut", "nature", "present_dans_progbat", "objet"])),
    chantiers: e.chantiers.map((x) => {
      const c = tab(x, ["id", "nom", "operation_id", "statut", "archive", "progbat_yard_id", "progbat_business_id"]);
      return { ...c, archive_le: c.archive ? "archivé" : null };
    }),
    operations: e.operations.map((x) => tab(x, ["id", "nom"])),
    factures: (e.factures || []).map((x) => tab(x, ["chantier_id", "progbat_quote_id"])),
  };
}

/** Lit des feuilles avec exceljs (dépendance du dépôt, chargée seulement ici). */
async function lireClasseurs(paires) {
  const { default: ExcelJS } = await import("exceljs");
  const parFichier = new Map();
  const res = [];
  for (const { classeur, feuille } of paires) {
    if (!parFichier.has(classeur)) {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.readFile(classeur);
      parFichier.set(classeur, wb);
    }
    const ws = parFichier.get(classeur).getWorksheet(feuille);
    if (!ws) throw new Error(`Feuille « ${feuille} » absente de ${classeur}.`);
    const lignes = [];
    for (let r = 1; r <= ws.rowCount; r += 1) {
      const row = ws.getRow(r);
      const cases = [];
      for (let c = 1; c <= 19; c += 1) {
        const cell = row.getCell(c);
        const v = cell.value;
        cases.push(v == null ? null : caseDepuisExceljs(v, cell.formula || null));
      }
      lignes.push(cases);
    }
    res.push({ classeur: basename(classeur), feuille, lignes });
  }
  return res;
}

/** Construit l'import complet : situations chaînées, bases Briollay, charge, SQL, rapport. */
export function construireImport({ feuilles, exportBase, mode = "simulation", affairesBase = [61], genererId = uuidDepuis, lignesDe = null }) {
  const rattachements = rattacherDevis({ devis: exportBase.devis, chantiers: exportBase.chantiers, factures: exportBase.factures });
  const situations = feuilles.map((f) => construireSituationImport({
    lignes: f.lignes, feuille: f.feuille, classeur: f.classeur, devis: exportBase.devis, rattachements,
    chantiers: exportBase.chantiers, operations: exportBase.operations, genererId,
  }));
  const chaine = chainerSituations(situations);
  const derniere = chaine.situations[chaine.situations.length - 1];
  const { bases, anomalies: anomaliesBases } = basesIntervenante(derniere, { affaires: affairesBase });
  const charge = chargeImport({ situations: chaine.situations, bases }, { genererId });
  if (lignesDe) {
    // Simulation partielle (charge allégée) : seules les lignes de la situation `lignesDe` sont
    // insérées ; les autres situations n'ont que leur en-tête (chaînage). Jamais en mode appliquer.
    if (mode !== "simulation") throw new Error("--lignes-de n'est permis qu'en simulation.");
    if (!charge.situations.some((s) => s.date === lignesDe)) throw new Error(`--lignes-de ${lignesDe} : situation absente.`);
    charge.situations.forEach((s) => { if (s.date !== lignesDe) s.lignes = []; });
    const garde = new Set(charge.situations.filter((s) => s.date === lignesDe).map((s) => s.id));
    charge.manuelles = charge.manuelles.filter((m) => garde.has(m.s));
  }
  const sql = sqlImport(charge, { mode });
  const rapport = {
    mode,
    situations: chaine.situations.map((s) => ({
      feuille: s.feuille, classeur: s.classeur, date: s.dateSituation, precedente: s.precedente, totaux: s.totaux,
      lignes: s.lignes.length,
      rapprochements: s.lignes.filter((x) => x.rapprochement).map((x) => ({ ligne: x.ligneExcel, bloc: x.bloc, libelle: x.libelle, cle: x.cle,
        regle: x.rapprochement.regle, motif: x.rapprochement.motif, chantier: x.chantierNom })),
      manuelles: s.lignes.filter((x) => x.nature === "manuelle").map((x) => `${x.libelle} (ligne ${x.ligneExcel})`),
      anomalies: s.anomalies,
    })),
    chainage: chaine.anomalies,
    bases, anomaliesBases,
  };
  return { sql, rapport, charge };
}

const estPrincipal = process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop());
if (estPrincipal) {
  const args = process.argv.slice(2);
  const val = (nom) => { const i = args.indexOf(nom); return i >= 0 ? args[i + 1] : undefined; };
  const paires = [];
  args.forEach((a, i) => { if (a === "--classeur") paires.push({ classeur: args[i + 1], feuille: args[args.indexOf("--feuille", i) + 1] }); });
  const feuilles = val("--feuilles-json") ? JSON.parse(readFileSync(val("--feuilles-json"), "utf8")) : await lireClasseurs(paires);
  if (!feuilles.length) { console.error("Aucune feuille : --feuilles-json <fichier> ou --classeur <xlsx> --feuille <nom>."); process.exit(2); }
  if (args.includes("--requete")) {
    process.stdout.write(`${requeteExport(affairesEtMontants(feuilles))}\n`);
  } else {
    if (!val("--export")) { console.error("--export <export.json> obligatoire (voir --requete)."); process.exit(2); }
    const mode = args.includes("--appliquer") ? "appliquer" : "simulation";
    const sortie = val("--sortie") || ".";
    const { sql, rapport } = construireImport({ feuilles, exportBase: lireExport(JSON.parse(readFileSync(val("--export"), "utf8"))), mode, lignesDe: val("--lignes-de") || null });
    mkdirSync(sortie, { recursive: true });
    const fichierSql = join(sortie, `import-situations-${mode}.sql`);
    writeFileSync(fichierSql, sql);
    writeFileSync(join(sortie, "rapport-import-situations.json"), JSON.stringify(rapport, null, 2));
    rapport.situations.forEach((s) => {
      const t = s.totaux;
      const f = (n) => (n == null ? "—" : n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
      console.log(`${s.date} (${s.feuille}) : ${s.lignes} lignes ; marchés classeur ${f(t.marches.classeur)} / repris ${f(t.marches.simule)} ; à provisionner classeur ${f(t.aProvisionner.classeur)} / repris ${f(t.aProvisionner.simule)} (${t.aProvisionner.etat}) ; manuelles : ${s.manuelles.length ? s.manuelles.join(", ") : "aucune"} ; ${s.anomalies.length} points signalés.`);
    });
    console.log(`Bases : ${rapport.bases.map((b) => `${b.libelle_classeur} ${b.avancement}`).join(" ; ")}`);
    console.log(`Mode ${mode} → ${fichierSql} (${sql.length} caractères).`);
  }
}
