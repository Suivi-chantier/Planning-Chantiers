// Vérification de l'état du plan et des versions de la division de bâtiments (tâche 9) :
// opérations d'édition, différence entre états, versions (annuler / rétablir / jalons /
// comparaison / conflits), comparées aux réponses du vrai Profero Plan.
//
//   node scripts/verif-division-etat.mjs
//
// Familles (exemple issu des tests, données fictives : plans de test synthétiques) :
//   - références de la tâche 1 (`tests/division/references/`) : opérations des parcours de
//     l'application (enfilade, plateau) et des cas du moteur de règles (plan iMapper G1) ;
//   - cas de la tâche 9 (`tests/division/etat/cas-etat-versions.json`) : chaque opération et ses
//     refus, différences entre états, scénarios de versions rejoués sur une base SQLite par
//     Profero Plan (étapes une à une, puis historique complet) ;
//   - contrôles propres : annuler puis rétablir redonne l'état EXACT (égalité stricte), et
//     aucune action ne modifie une version déjà enregistrée (ajout seul), sur les scénarios et
//     sur une longue suite d'actions déterministe.
// Nombres : tolérance 1e-6 (références arrondies à 9 décimales) ; tout le reste à l'identique.
// Tout écart fait échouer le script.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  appliquerOperations, comparerVersions, differenceEtats, etatsIdentiques, peutAnnuler, peutRetablir, preparerAnnulation,
  preparerEdition, preparerImport, preparerJalon, preparerRetablissement, versionCourante, numeroEtat, historique,
} from "../src/Division/etat/etat.mjs";
import { etatDepuisImport, importerDxf } from "../src/Division/import/importDxf.mjs";
import {
  comparerVersionsPlan, enregistrerVersionImport, executerActionPlan, lireHistoriquePlan,
} from "../src/Division/donnees/editionPlanDonnees.js";

console.log("verif-division-etat (exemple issu des tests, données fictives)");
const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dossier = path.join(racine, "tests/division");
const TOL = 1e-6;
const lireJson = (rel) => JSON.parse(fs.readFileSync(path.join(dossier, rel), "utf8"));

const familles = new Map();
const ecarts = [];
function compter(famille, ok, nom, detail = []) {
  if (!familles.has(famille)) familles.set(famille, { ok: 0, total: 0 });
  const f = familles.get(famille);
  f.total += 1;
  if (ok) f.ok += 1;
  else ecarts.push(`[${famille}] ${nom}\n      ${detail.slice(0, 8).join("\n      ")}${detail.length > 8 ? `\n      … ${detail.length - 8} autre(s) écart(s)` : ""}`);
}

function differences(attendu, obtenu, chemin = "$", out = []) {
  if (out.length > 50) return out;
  if (typeof attendu === "number" && typeof obtenu === "number") {
    if (!(Math.abs(attendu - obtenu) <= TOL)) out.push(`${chemin} : attendu ${attendu}, obtenu ${obtenu}`);
    return out;
  }
  if (attendu === null || obtenu === null || typeof attendu !== "object" || typeof obtenu !== "object") {
    if (attendu !== obtenu) out.push(`${chemin} : attendu ${JSON.stringify(attendu)?.slice(0, 120)}, obtenu ${JSON.stringify(obtenu)?.slice(0, 120)}`);
    return out;
  }
  if (Array.isArray(attendu) !== Array.isArray(obtenu)) {
    out.push(`${chemin} : attendu ${Array.isArray(attendu) ? "une liste" : "un objet"}`);
    return out;
  }
  if (Array.isArray(attendu)) {
    if (attendu.length !== obtenu.length) out.push(`${chemin} : ${attendu.length} éléments attendus, ${obtenu.length} obtenus`);
    for (let i = 0; i < Math.min(attendu.length, obtenu.length); i++) differences(attendu[i], obtenu[i], `${chemin}[${i}]`, out);
    return out;
  }
  const ka = Object.keys(attendu).sort(), ko = Object.keys(obtenu).sort();
  for (const k of ka) if (!(k in obtenu)) out.push(`${chemin}.${k} : clé absente`);
  for (const k of ko) if (!(k in attendu)) out.push(`${chemin}.${k} : clé en trop (${JSON.stringify(obtenu[k])?.slice(0, 80)})`);
  for (const k of ka) if (k in obtenu) differences(attendu[k], obtenu[k], `${chemin}.${k}`, out);
  return out;
}
const normaliser = (x) => JSON.parse(JSON.stringify(x));
function comparer(famille, nom, attendu, obtenu) {
  const d = differences(attendu, normaliser(obtenu));
  compter(famille, d.length === 0, nom, d);
}

/** Gel profond : toute modification d'une version enregistrée lèverait une erreur (modules ESM = mode strict). */
function geler(x) {
  if (x && typeof x === "object" && !Object.isFrozen(x)) {
    Object.freeze(x);
    for (const v of Object.values(x)) geler(v);
  }
  return x;
}
/** Sérialisation canonique (clés triées) : égalité EXACTE de deux états. */
function canonique(x) {
  if (Array.isArray(x)) return `[${x.map(canonique).join(",")}]`;
  if (x && typeof x === "object") return `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${canonique(x[k])}`).join(",")}}`;
  return JSON.stringify(x);
}
const compteur = () => { let n = 0; return () => `ctr-${String(++n).padStart(4, "0")}`; };
const erreurEdit = (e) => ({ type: "EditError", ...e });

// ── États de départ (réponses de référence de la tâche 1) ────────────────────
const refImapper = lireJson("references/imapper_like_cm.json");
const refAppart = lireJson("references/appartement_12x9_mm.json");
const BASES = {
  imapper_G1: geler(etatDepuisImport(refImapper.import_par_plan.G1.import)),
  appartement: geler(etatDepuisImport(refAppart.import)),
};
const cas = lireJson("etat/cas-etat-versions.json");
const NIV = cas.niveau_id;

/** État écrit en différence de l'état de départ (comme le générateur Python). */
function delta(st, st0) {
  const objets = {};
  for (const k of Object.keys(st.objects).sort()) if (canonique(st.objects[k]) !== canonique(st0.objects[k])) objets[k] = st.objects[k];
  return { contraintes: st.constraints, objets_modifies: objets };
}
/** Comparaison d'un delta attendu : les objets non cités doivent être identiques au départ. */
function comparerEtat(famille, nom, attendu, st, st0) {
  const d = [];
  const ko = Object.keys(st.objects).sort(), k0 = Object.keys(st0.objects).sort();
  if (canonique(ko) !== canonique(k0)) d.push("objets ajoutés ou retirés");
  for (const k of ko) {
    if (k in attendu.objets_modifies) differences(attendu.objets_modifies[k], normaliser(st.objects[k]), `$.objects.${k}`, d);
    else if (canonique(st.objects[k]) !== canonique(st0.objects[k])) d.push(`$.objects.${k} : modifié, attendu inchangé`);
  }
  differences(attendu.contraintes, normaliser(st.constraints), "$.constraints", d);
  compter(famille, d.length === 0, nom, d);
}
function etatDepuisDelta(base, dl) {
  const st = JSON.parse(JSON.stringify(base));
  st.constraints = JSON.parse(JSON.stringify(dl.contraintes));
  for (const [k, o] of Object.entries(dl.objets_modifies)) st.objects[k] = JSON.parse(JSON.stringify(o));
  for (const [k, o] of Object.entries(dl.objets_ajoutes || {})) st.objects[k] = JSON.parse(JSON.stringify(o));
  for (const k of dl.objets_retires || []) delete st.objects[k];
  return st;
}

// ── 1. Références de la tâche 1 (couverture partielle des opérations) ────────
{
  const F = "Références tâche 1 : opérations";
  for (const fichier of ["enfilade_m.json", "plateau_m.json"]) {
    const ref = lireJson(`references/${fichier}`);
    const st0 = geler(etatDepuisImport(ref.import));
    const pa = ref.parcours_application;
    const r = appliquerOperations(st0, pa.operations, NIV, { nouvelId: compteur() });
    if (!r.ok) { compter(F, false, `${fichier} parcours`, [JSON.stringify(r.erreur)]); continue; }
    comparer(F, `${fichier} : contraintes créées`, pa.contraintes_creees, r.creees);
    comparer(F, `${fichier} : différence v1 → v2`, pa.difference_v1_v2, differenceEtats(st0, r.etat));
    comparer(F, `${fichier} : état v2`, pa.etat_v2, r.etat);
  }
  const st0 = BASES.imapper_G1;
  for (const c of refImapper.moteur_regles_plan_G1) {
    const r = appliquerOperations(st0, c.operations, NIV, { nouvelId: compteur() });
    if (c.erreur_operations) { comparer(F, `G1 ${c.nom} : erreur`, c.erreur_operations, r.ok ? r : erreurEdit(r.erreur)); continue; }
    if (!r.ok) { compter(F, false, `G1 ${c.nom}`, [JSON.stringify(r.erreur)]); continue; }
    const modifies = Object.fromEntries(Object.keys(r.etat.objects).sort()
      .filter((k) => canonique(r.etat.objects[k]) !== canonique(st0.objects[k])).map((k) => [k, r.etat.objects[k]]));
    comparer(F, `G1 ${c.nom}`, { creees: c.contraintes_creees, contraintes: c.contraintes_apres, objets: c.objets_modifies },
      { creees: r.creees, contraintes: r.etat.constraints, objets: modifies });
  }
}

// ── 2. Opérations (cas de la tâche 9) ────────────────────────────────────────
{
  const F = "Opérations";
  for (const c of cas.operations) {
    const st0 = BASES[c.base];
    const ids = compteur();
    const prep = appliquerOperations(st0, c.preparation, NIV, { nouvelId: ids });
    if (!prep.ok) { compter(F, false, c.nom, [`préparation refusée : ${JSON.stringify(prep.erreur)}`]); continue; }
    const st1 = geler(prep.etat);
    const avant = canonique(st1);
    const r = appliquerOperations(st1, c.operations, NIV, { nouvelId: ids });
    const d = differences(c.preparation_creees, prep.creees, "$.preparation_creees");
    if (canonique(st1) !== avant) d.push("l'état d'entrée a été modifié");
    if (c.erreur) {
      differences(c.erreur, normaliser(r.ok ? { ok: true } : erreurEdit(r.erreur)), "$.erreur", d);
      compter(F, d.length === 0, c.nom, d);
      continue;
    }
    if (!r.ok) { compter(F, false, c.nom, [`refusé : ${JSON.stringify(r.erreur)}`]); continue; }
    differences(c.resultat.contraintes_creees, r.creees, "$.creees", d);
    differences(c.resultat.difference, normaliser(differenceEtats(st1, r.etat)), "$.difference", d);
    if (d.length) { compter(F, false, c.nom, d); continue; }
    comparerEtat(F, c.nom, c.resultat.etat, r.etat, st0);
  }
}

// ── 3. Différences entre états ───────────────────────────────────────────────
{
  const F = "Différences";
  for (const c of cas.differences) {
    const base = c.base ? BASES[c.base] : null;
    const a = base ? etatDepuisDelta(base, c.a) : { objects: {}, constraints: {} };
    const b = base ? etatDepuisDelta(base, c.b) : { objects: {}, constraints: {} };
    comparer(F, `${c.nom} (a → b)`, c.difference, differenceEtats(a, b));
    comparer(F, `${c.nom} (b → a)`, c.difference_inverse, differenceEtats(b, a));
  }
}

// ── 4. Versions (scénarios rejoués par Profero Plan sur une base SQLite) ──────
const metaPython = (v) => ({
  version: v.version, version_parent: v.version_parent, origine: v.origine, version_etat: v.version_etat,
  etat_parent: v.etat_parent, pile_retablir: v.pile_retablir, libelle: v.libelle, resume_changements: v.resume_changements,
  operations: v.operations,
});
const sha = (rel) => crypto.createHash("sha256").update(fs.readFileSync(path.join(dossier, rel))).digest("hex");

/** Version d'import, comme plans.import_source (état importé par le moteur JS). */
function versionImport(versions, base, mapping = null) {
  const { fichier, groupe_plan: groupe } = cas.bases[base];
  let etat = BASES[base];
  let n = etat ? Object.keys(etat.objects).length : 0;
  if (mapping) {
    const r = importerDxf(fs.readFileSync(path.join(dossier, "fixtures", fichier)), { correspondance: mapping, groupePlan: groupe });
    if (!r.ok) throw new Error(`import ${fichier} : ${r.erreur.message}`);
    // arrondi à 9 décimales, comme les états de départ lus dans les références
    etat = JSON.parse(JSON.stringify(etatDepuisImport(r.import), (k, v) => (typeof v === "number" ? Math.round(v * 1e9) / 1e9 || 0 : v)));
    n = r.import.elements.length;
  }
  return preparerImport(versions, { etat, importId: null, resume: { imported_elements: n, source_sha256: sha(`fixtures/${fichier}`), plan_group: groupe } });
}

const scenariosFinaux = [];
{
  const F = "Versions : étapes";
  const FH = "Versions : historique complet";
  const FA = "Ajout seul";
  for (const sc of cas.versions) {
    const st0 = BASES[sc.base];
    const versions = [];
    const ids = compteur();
    const ajouter = (ligne) => {
      const cur = versionCourante(versions);
      const ok = ligne.version === (cur ? cur.version : 0) + 1 && !versions.some((v) => v.version === ligne.version);
      if (!ok) compter(FA, false, `${sc.nom} : numéro ${ligne.version}`, ["numéro déjà pris ou non consécutif"]);
      versions.push(geler(ligne));
    };
    ajouter(versionImport(versions, sc.base).ligne);
    let empreinte = canonique(versions);
    for (const [i, e] of sc.etapes.entries()) {
      const nom = `${sc.nom} — étape ${i + 1} (${e.action}${e.version_base !== null ? ` sur v${e.version_base}` : ""})`;
      let r;
      try {
        if (e.action === "operations") r = preparerEdition(versions, e.version_base, e.operations, { niveauId: NIV, nouvelId: ids });
        else if (e.action === "undo") r = preparerAnnulation(versions, e.version_base);
        else if (e.action === "redo") r = preparerRetablissement(versions, e.version_base);
        else if (e.action === "checkpoint") r = preparerJalon(versions, e.version_base, e.label);
        else if (e.action === "import") r = versionImport(versions, sc.base, e.mapping);
        else if (e.action === "diff") {
          const d = comparerVersions(versions, e.a, e.b);
          comparer(F, nom, e.erreur ? { erreur: e.erreur } : { resultat: e.resultat }, d.ok ? { resultat: d.difference } : { erreur: d.erreur });
          compter(FA, canonique(versions) === empreinte, `${nom} : aucune version modifiée`, ["une version enregistrée a changé"]);
          continue;
        }
      } catch (ex) {
        compter(F, false, nom, [`plantage : ${ex.stack?.split("\n").slice(0, 3).join(" | ")}`]);
        continue;
      }
      compter(FA, canonique(versions) === empreinte, `${nom} : aucune version modifiée`, ["une version enregistrée a changé"]);
      if (e.erreur) {
        comparer(F, nom, e.erreur, r.ok ? { ok: true, version: r.ligne.version } : r.erreur);
        continue;
      }
      if (!r.ok) { compter(F, false, nom, [`refusé : ${JSON.stringify(r.erreur)}`]); continue; }
      ajouter(r.ligne);
      empreinte = canonique(versions);
      const obtenu = { version: metaPython(r.ligne), peut_annuler: peutAnnuler(versions), peut_retablir: peutRetablir(versions) };
      if (e.creees) obtenu.creees = r.creees;
      const attendu = { version: e.version, peut_annuler: e.peut_annuler, peut_retablir: e.peut_retablir };
      if (e.creees) attendu.creees = e.creees;
      const d = differences(attendu, normaliser(obtenu));
      if (d.length) { compter(F, false, nom, d); continue; }
      comparerEtat(F, nom, e.etat, r.ligne.etat, st0);
    }
    // historique complet : chaque version (métadonnées + contenu), y compris les premières
    if (sc.historique.length !== versions.length) compter(FH, false, `${sc.nom} : nombre de versions`, [`${sc.historique.length} attendues, ${versions.length} obtenues`]);
    for (const h of sc.historique) {
      const v = versions.find((x) => x.version === h.version);
      if (!v) { compter(FH, false, `${sc.nom} v${h.version}`, ["version absente"]); continue; }
      const { etat, ...meta } = h;
      const d = differences(meta, normaliser(metaPython(v)));
      if (d.length) { compter(FH, false, `${sc.nom} v${h.version}`, d); continue; }
      comparerEtat(FH, `${sc.nom} v${h.version}`, etat, v.etat, st0);
    }
    scenariosFinaux.push({ nom: sc.nom, versions });
  }
}

// ── 5. Annuler puis rétablir redonne l'état exact ────────────────────────────
{
  const F = "Annuler / rétablir exact";
  // (a) toute version qui recopie un état (UNDO, REDO, CHECKPOINT) est identique, octet pour octet,
  //     à la version canonique recopiée.
  for (const { nom, versions } of scenariosFinaux) {
    for (const v of versions) {
      if (v.origine === "USER_EDIT" || v.origine === "IMPORT") continue;
      const src = versions.find((x) => x.version === numeroEtat(v));
      compter(F, !!src && canonique(src.etat) === canonique(v.etat) && etatsIdentiques(src.etat, v.etat),
        `${nom} v${v.version} (${v.origine}) = état v${numeroEtat(v)}`, ["contenu différent de la version recopiée"]);
    }
    // (b) depuis la dernière version : annuler puis rétablir → état exact de départ
    const cur = versionCourante(versions);
    const u = preparerAnnulation(versions, cur.version);
    if (!u.ok) continue;
    const apresU = [...versions, u.ligne];
    const r = preparerRetablissement(apresU, u.ligne.version);
    compter(F, r.ok && canonique(r.ligne.etat) === canonique(cur.etat) && r.ligne.version_etat === numeroEtat(cur)
      && canonique(r.ligne.pile_retablir) === canonique(cur.pile_retablir),
      `${nom} : annuler puis rétablir depuis v${cur.version}`, [JSON.stringify(r.erreur || r.ligne?.version_etat)]);
  }

  // (c) longue suite déterministe d'éditions / annulations / rétablissements / jalons sur le plan
  //     iMapper G1 : après chaque annulation l'état est exactement celui d'avant l'action annulée,
  //     après chaque rétablissement exactement celui d'avant l'annulation ; aucune version modifiée.
  let graine = 20261209;
  const hasard = () => ((graine = (graine * 1103515245 + 12345) % 2147483648) / 2147483648);
  const st0 = BASES.imapper_G1;
  const murs = Object.keys(st0.objects).filter((k) => st0.objects[k].classification_source === "PARALLEL_LINES").sort();
  const pieces = Object.keys(st0.objects).filter((k) => st0.objects[k].element_type === "ROOM").sort();
  const versions = [geler(preparerImport([], { etat: st0, resume: {} }).ligne)];
  const empreintes = [canonique(versions[0])]; // empreinte de chaque version à son enregistrement
  const intactes = () => versions.every((v, i) => canonique(v) === empreintes[i]);
  const pile = []; // états des actions annulables, pour contrôle indépendant
  const retablir = [];
  let nb = 0, ecart = null;
  const parOrigine = {};
  const ids = compteur();
  for (let pas = 0; pas < 400 && !ecart; pas++) {
    const cur = versionCourante(versions);
    const x = hasard();
    let r;
    if (x < 0.45) {
      const m = murs[Math.floor(hasard() * murs.length)];
      const choix = [
        [{ op: "set_comment", stable_id: m, comment: `note ${pas}` }],
        [{ op: "set_wall_structure", wall_stable_id: m, status: ["BEARING", "NON_BEARING", "UNKNOWN"][pas % 3] }],
        [{ op: "set_locked", stable_id: m, locked: hasard() < 0.5 }],
        [{ op: "add_constraint", type: "SOIL_STACK", geometry: { type: "Point", coordinates: [pas % 7, pas % 5] } }],
        [{ op: "add_constraint", type: "CEILING_HEIGHT", target_stable_id: pieces[pas % pieces.length], values: { height_m: 2.5 } }],
      ][Math.floor(hasard() * 5)];
      r = preparerEdition(versions, cur.version, choix, { niveauId: NIV, nouvelId: ids });
      if (r.ok) { pile.push(cur.etat); retablir.length = 0; }
    } else if (x < 0.75) {
      r = preparerAnnulation(versions, cur.version);
      if (r.ok !== pile.length > 0) ecart = `pas ${pas} : annulation ${r.ok ? "acceptée" : "refusée"} avec ${pile.length} action(s) annulable(s)`;
      if (r.ok && !ecart) {
        const attendu = pile.pop();
        retablir.push(cur.etat);
        if (canonique(r.ligne.etat) !== canonique(attendu)) ecart = `pas ${pas} : l'annulation ne redonne pas l'état exact`;
      }
    } else if (x < 0.95) {
      r = preparerRetablissement(versions, cur.version);
      if (r.ok !== retablir.length > 0) ecart = `pas ${pas} : rétablissement ${r.ok ? "accepté" : "refusé"} avec ${retablir.length} état(s) à rétablir`;
      if (r.ok && !ecart) {
        const attendu = retablir.pop();
        pile.push(cur.etat);
        if (canonique(r.ligne.etat) !== canonique(attendu)) ecart = `pas ${pas} : le rétablissement ne redonne pas l'état exact`;
      }
    } else {
      r = preparerJalon(versions, cur.version, `Jalon ${pas}`);
      if (r.ok && canonique(r.ligne.etat) !== canonique(cur.etat)) ecart = `pas ${pas} : le jalon change le contenu`;
    }
    if (!ecart && pas % 20 === 0 && !intactes()) ecart = `pas ${pas} : une version enregistrée a été modifiée`;
    if (r?.ok && !ecart) {
      if (r.ligne.version !== cur.version + 1) ecart = `pas ${pas} : numéro de version ${r.ligne.version} au lieu de ${cur.version + 1}`;
      versions.push(geler(r.ligne));
      empreintes.push(canonique(r.ligne));
      nb++;
      parOrigine[r.ligne.origine] = (parOrigine[r.ligne.origine] || 0) + 1;
    }
    if (!ecart && peutAnnuler(versions) !== pile.length > 0) ecart = `pas ${pas} : « peut annuler » incohérent`;
    if (!ecart && peutRetablir(versions) !== retablir.length > 0) ecart = `pas ${pas} : « peut rétablir » incohérent`;
    // conflit : une action sur une version périmée est refusée sans rien écrire
    if (!ecart && versions.length > 2 && pas % 25 === 0) {
      const c = preparerEdition(versions, versions.length - 1, [{ op: "set_comment", stable_id: murs[0], comment: "x" }], { niveauId: NIV, nouvelId: ids });
      if (c.ok || c.erreur.code !== "VERSION_CONFLICT") ecart = `pas ${pas} : édition sur version périmée acceptée`;
    }
  }
  if (!ecart && !intactes()) ecart = "fin : une version enregistrée a été modifiée";
  const detail = Object.entries(parOrigine).map(([o, n]) => `${n} ${o}`).join(", ");
  console.log(`  suite déterministe d'actions : ${nb} versions créées (${detail})`);
  compter(F, !ecart && nb > 100 && parOrigine.UNDO > 20 && parOrigine.REDO > 20, `suite déterministe de 400 actions (${nb} versions : ${detail})`, [ecart || "trop peu d'actions acceptées"]);
  compter("Ajout seul", !ecart, "suite déterministe : aucune version modifiée, numéros consécutifs", [ecart || ""]);
  // historique lisible : cohérent avec peutAnnuler / peutRetablir
  const h = historique(versions);
  compter(F, h[0].courante && h.slice(1).every((x) => !x.courante && !x.peut_annuler && !x.peut_retablir),
    "historique : actions proposées seulement sur la dernière version", []);
}


// ── 6. Couche de données (client Supabase factice, en mémoire) ───────────────
// Colonnes rangées comme Postgres jsonb (clés par longueur puis par octets : l'ordre d'écriture est
// perdu) ; planDonnees.js rétablit l'ordre des contraintes (_ordre_cles).
const jsonb = (x) => {
  const r = (v) => (Array.isArray(v) ? v.map(r) : v && typeof v === "object"
    ? Object.fromEntries(Object.keys(v).sort((a, b) => Buffer.byteLength(a) - Buffer.byteLength(b) || Buffer.compare(Buffer.from(a), Buffer.from(b))).map((k) => [k, r(v[k])])) : v);
  return x === undefined ? null : r(JSON.parse(JSON.stringify(x)));
};
const colonnesJsonb = (l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, jsonb(v)]));
const etatStocke = (l) => { const { _ordre_cles: _o, ...e } = l.etat; return e; }; // contenu de la colonne, sans l'ordre enregistré

// Lire les versions → calcul pur → insérer : numéro unique (verrou optimiste), ajout seul.
{
  const F = "Couche de données";
  const lignes = [];
  let concurrent = null; // insertion « d'un autre utilisateur » juste avant la nôtre
  const client = {
    from(table) {
      const q = { filtres: [], tri: null, lim: null, cols: "", ligne: null };
      const executer = () => {
        if (table !== "division_versions_plan") return { data: null, error: { message: `table ${table}` } };
        if (q.ligne) {
          if (concurrent) { lignes.push(geler({ ...concurrent, version: q.ligne.version })); concurrent = null; }
          if (lignes.some((l) => l.niveau_id === q.ligne.niveau_id && l.version === q.ligne.version)) {
            return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } };
          }
          const l = geler(colonnesJsonb({ ...q.ligne, id: `id-${lignes.length + 1}` }));
          lignes.push(l);
          return { data: { ...l, etat: undefined, operations: undefined }, error: null };
        }
        let r = lignes.filter((l) => q.filtres.every(([c, v]) => l[c] === v));
        if (q.tri) r = [...r].sort((a, b) => (a[q.tri[0]] - b[q.tri[0]]) * (q.tri[1] ? 1 : -1));
        if (q.lim !== null) r = r.slice(0, q.lim);
        const avecEtat = /\betat\b/.test(q.cols.replace(/version_etat|etat_parent/g, ""));
        r = r.map((l) => (avecEtat ? JSON.parse(JSON.stringify(l)) : { ...l, etat: undefined, operations: undefined }));
        return { data: q.unique ? r[0] ?? null : r, error: null };
      };
      Object.assign(q, {
        select(c) { if (!q.ligne) q.cols = c; return q; },
        eq(c, v) { q.filtres.push([c, v]); return q; },
        order(c, o) { q.tri = [c, o?.ascending !== false]; return q; },
        limit(n) { q.lim = n; return q; },
        insert(l) { q.ligne = l; return q; },
        maybeSingle() { q.unique = true; return Promise.resolve(executer()); },
        single() { q.unique = true; return Promise.resolve(executer()); },
        then(ok, ko) { return Promise.resolve(executer()).then(ok, ko); },
      });
      return q;
    },
  };
  const base = { etudeId: "etude-1", niveauId: NIV };
  const st0 = BASES.imapper_G1;
  const murs = Object.keys(st0.objects).filter((k) => st0.objects[k].classification_source === "PARALLEL_LINES").sort();
  const ids = compteur();
  const imp = await enregistrerVersionImport(client, { ...base, etat: st0, importId: null, resume: { imported_elements: 29 } });
  compter(F, imp.erreur === null && imp.version.version === 1 && imp.version.version_etat === 1 && imp.version.etat_parent === null, "import : version 1", [JSON.stringify(imp)]);
  const e1 = await executerActionPlan(client, { ...base, versionBase: 1, action: "edition", nouvelId: ids,
    operations: [{ op: "set_wall_structure", wall_stable_id: murs[0], status: "BEARING" }] });
  compter(F, e1.erreur === null && e1.version.version === 2 && e1.creees[0] === "ctr-0001" && e1.peutAnnuler && !e1.peutRetablir
    && e1.etat.constraints["ctr-0001"].values.status === "BEARING", "édition : version 2, contrainte créée", [JSON.stringify({ ...e1, etat: undefined })]);
  const refus = await executerActionPlan(client, { ...base, versionBase: 2, action: "edition", nouvelId: ids,
    operations: [{ op: "set_locked", stable_id: murs[1], locked: true }, { op: "delete_constraint", stable_id: "inexistante" }] });
  compter(F, refus.version === null && !refus.conflit && refus.code === "NOT_FOUND" && /Opération 2/.test(refus.erreur) && lignes.length === 2,
    "édition refusée : rien n'est écrit, code et message de Profero Plan", [JSON.stringify(refus)]);
  const perime = await executerActionPlan(client, { ...base, versionBase: 1, action: "annuler" });
  compter(F, perime.conflit === true && perime.code === "VERSION_CONFLICT" && /rechargez/i.test(perime.erreur) && lignes.length === 2,
    "version périmée : conflit, rien d'écrit", [JSON.stringify(perime)]);
  concurrent = { ...lignes[1], id: "autre", origine: "USER_EDIT" };
  const course = await executerActionPlan(client, { ...base, versionBase: 2, action: "jalon", libelle: "J" });
  compter(F, course.conflit === true && course.code === "VERSION_CONFLICT" && lignes.length === 3 && lignes[2].id === "autre",
    "insertion concurrente (même numéro) : conflit, la version de l'autre est gardée", [JSON.stringify(course)]);
  const u = await executerActionPlan(client, { ...base, versionBase: 3, action: "annuler" });
  compter(F, u.erreur === null && u.version.version === 4 && u.version.origine === "UNDO" && canonique(u.etat) === canonique(etatStocke(lignes[0]))
    && u.peutRetablir, "annuler : état exact de la version 1", [JSON.stringify({ ...u, etat: undefined })]);
  const r = await executerActionPlan(client, { ...base, versionBase: 4, action: "retablir" });
  compter(F, r.erreur === null && r.version.version === 5 && canonique(r.etat) === canonique(etatStocke(lignes[2])) && !r.peutRetablir,
    "rétablir : état exact d'avant l'annulation", [JSON.stringify({ ...r, etat: undefined })]);
  const j = await executerActionPlan(client, { ...base, versionBase: 5, action: "jalon", libelle: "Avant découpe" });
  compter(F, j.erreur === null && j.version.libelle === "Avant découpe" && j.version.origine === "CHECKPOINT", "jalon nommé", [JSON.stringify({ ...j, etat: undefined })]);
  const rien = await executerActionPlan(client, { ...base, versionBase: 6, action: "retablir" });
  compter(F, rien.code === "NOTHING_TO_REDO" && rien.erreur === "Aucune action à rétablir." && lignes.length === 6, "rien à rétablir", [JSON.stringify(rien)]);
  const d = await comparerVersionsPlan(client, NIV, 1, 6);
  compter(F, d.erreur === null && d.difference.constraints.added.length === 1 && d.difference.objects.changed.length === 0, "comparer v1 et v6", [JSON.stringify(d)]);
  const d404 = await comparerVersionsPlan(client, NIV, 1, 99);
  compter(F, d404.code === "NOT_FOUND" && d404.erreur === "Version de plan introuvable.", "comparer avec une version inexistante", [JSON.stringify(d404)]);
  const h = await lireHistoriquePlan(client, NIV);
  compter(F, h.erreur === null && h.historique.length === 6 && h.historique[0].version === 6 && h.historique[0].peut_annuler
    && h.historique.slice(1).every((x) => !x.peut_annuler && !x.peut_retablir), "historique : dernière version en tête, actions sur elle seule", [JSON.stringify(h.historique)]);
  compter(F, lignes.every(Object.isFrozen), "aucune ligne enregistrée modifiée (ajout seul)", []);
}

// ── Bilan ────────────────────────────────────────────────────────────────────
let total = 0, reussis = 0;
for (const [nom, f] of familles) {
  total += f.total;
  reussis += f.ok;
  console.log(`  ${f.ok === f.total ? "ok " : "KO "} ${nom.padEnd(36)} ${f.ok} / ${f.total}`);
}
if (ecarts.length) {
  console.error(`\n${ecarts.length} écart(s) :\n  ${ecarts.slice(0, 40).join("\n  ")}`);
  process.exit(1);
}
console.log(`verif-division-etat : OK (${reussis} / ${total} contrôles)`);
