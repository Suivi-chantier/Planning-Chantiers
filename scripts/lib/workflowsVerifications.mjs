// Lecture des workflows GitHub (.github/workflows/*.yml) pour le projet
// « regroupement des vérifications ». Node pur, aucune dépendance.
//
// Utilisé par :
//   - scripts/generer-inventaire-verifications.mjs (produit l'inventaire JSON)
//   - scripts/verif-regroupement-verifications.mjs (filet : aucune commande perdue)
//
// Contient un analyseur YAML minimal, suffisant pour le sous-ensemble utilisé
// par les workflows du dépôt : mappings, listes, scalaires (simples ou entre
// guillemets), blocs `|` / `>`, listes et mappings en ligne simples.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// ---------------------------------------------------------------------------
// Analyseur YAML minimal
// ---------------------------------------------------------------------------

const RE_CLE = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s"'#\-\[\]{}][^:#]*?|-[^\s:#][^:#]*?):(?:\s|$)/;

function indentDe(ligne) {
  return ligne.match(/^ */)[0].length;
}

function estElementListe(texte) {
  return texte === "-" || texte.startsWith("- ");
}

function sansCommentaire(texte) {
  let simple = false;
  let double = false;
  for (let k = 0; k < texte.length; k++) {
    const c = texte[k];
    if (c === "'" && !double) simple = !simple;
    else if (c === '"' && !simple && texte[k - 1] !== "\\") double = !double;
    else if (c === "#" && !simple && !double && (k === 0 || /\s/.test(texte[k - 1]))) {
      return texte.slice(0, k).trimEnd();
    }
  }
  return texte.trimEnd();
}

function deguillemeter(v) {
  const t = v.trim();
  if (t.length >= 2 && t.startsWith('"') && t.endsWith('"')) {
    return t.slice(1, -1).replace(/\\(["\\])/g, "$1").replace(/\\n/g, "\n").replace(/\\t/g, "\t");
  }
  if (t.length >= 2 && t.startsWith("'") && t.endsWith("'")) {
    return t.slice(1, -1).replace(/''/g, "'");
  }
  return t;
}

function decouperEnLigne(interieur) {
  const parts = [];
  let courant = "";
  let simple = false;
  let double = false;
  let profondeur = 0;
  for (const c of interieur) {
    if (c === "'" && !double) simple = !simple;
    else if (c === '"' && !simple) double = !double;
    else if (!simple && !double && (c === "[" || c === "{")) profondeur++;
    else if (!simple && !double && (c === "]" || c === "}")) profondeur--;
    if (c === "," && !simple && !double && profondeur === 0) {
      parts.push(courant);
      courant = "";
    } else courant += c;
  }
  if (courant.trim() !== "") parts.push(courant);
  return parts.map((p) => p.trim());
}

export function analyserYaml(source, nomFichier = "<yaml>") {
  const lignes = source.replace(/\r\n?/g, "\n").split("\n");
  let i = 0;

  const ignorable = (l) => /^\s*(#.*)?$/.test(l);
  const erreur = (msg) => {
    throw new Error(`${nomFichier}, ligne ${i + 1} : ${msg}`);
  };

  function suivante() {
    while (i < lignes.length && ignorable(lignes[i])) i++;
    return i < lignes.length ? lignes[i] : null;
  }

  function bloc(indentMin) {
    const l = suivante();
    if (l === null) return null;
    const ind = indentDe(l);
    if (ind < indentMin) return null;
    return estElementListe(l.trim()) ? liste(ind) : mapping(ind);
  }

  function liste(ind) {
    const res = [];
    for (;;) {
      const l = suivante();
      if (l === null || indentDe(l) !== ind || !estElementListe(l.trim())) break;
      const apresTiret = l.slice(ind + 1);
      const contenu = apresTiret.trimStart();
      if (contenu === "" || contenu.startsWith("#")) {
        i++;
        res.push(bloc(ind + 1));
      } else if (RE_CLE.test(contenu)) {
        const col = ind + 1 + (apresTiret.length - contenu.length);
        lignes[i] = " ".repeat(col) + contenu;
        res.push(mapping(col));
      } else {
        i++;
        res.push(valeur(contenu, ind));
      }
    }
    return res;
  }

  function mapping(ind) {
    const res = {};
    for (;;) {
      const l = suivante();
      if (l === null) break;
      const li = indentDe(l);
      if (li < ind) break;
      if (li > ind) erreur("indentation inattendue");
      const texte = l.trim();
      if (estElementListe(texte)) break;
      const m = texte.match(RE_CLE);
      if (!m) erreur(`clé YAML illisible : « ${texte} »`);
      const cle = deguillemeter(m[1]);
      i++;
      res[cle] = valeur(texte.slice(m[0].length), ind);
    }
    return res;
  }

  function valeur(reste, ind) {
    const brut = sansCommentaire(reste.trim());
    if (brut === "") {
      const l = suivante();
      if (l === null) return null;
      const li = indentDe(l);
      if (li > ind || (li === ind && estElementListe(l.trim()))) return bloc(li);
      return null;
    }
    if (/^[|>][+-]?\d*$/.test(brut)) {
      const plie = brut.startsWith(">");
      const contenu = [];
      let indentBloc = null;
      while (i < lignes.length) {
        const l = lignes[i];
        if (/^\s*$/.test(l)) {
          contenu.push("");
          i++;
          continue;
        }
        const li = indentDe(l);
        if (indentBloc === null) {
          if (li <= ind) break;
          indentBloc = li;
        }
        if (li < indentBloc) break;
        contenu.push(l.slice(indentBloc));
        i++;
      }
      while (contenu.length && contenu[contenu.length - 1] === "") contenu.pop();
      return plie ? contenu.join(" ").replace(/\s+/g, " ").trim() : contenu.join("\n");
    }
    if (brut.startsWith("[") && brut.endsWith("]")) {
      return decouperEnLigne(brut.slice(1, -1)).map(deguillemeter);
    }
    if (brut.startsWith("{") && brut.endsWith("}")) {
      const obj = {};
      for (const p of decouperEnLigne(brut.slice(1, -1))) {
        const k = p.indexOf(":");
        if (k === -1) obj[deguillemeter(p)] = null;
        else obj[deguillemeter(p.slice(0, k))] = deguillemeter(p.slice(k + 1));
      }
      return obj;
    }
    // Scalaire simple, éventuellement continué sur les lignes plus indentées.
    let texte = brut;
    if (!/^["']/.test(brut)) {
      for (;;) {
        const l = suivante();
        if (l === null || indentDe(l) <= ind) break;
        texte += " " + sansCommentaire(l.trim());
        i++;
      }
    }
    return deguillemeter(texte);
  }

  const racine = bloc(0);
  if (suivante() !== null) erreur("contenu non lu (indentation incohérente ?)");
  return racine ?? {};
}

// ---------------------------------------------------------------------------
// Lecture des workflows
// ---------------------------------------------------------------------------

export const DOSSIER_WORKFLOWS = ".github/workflows";

/** Le workflow est-il déclenché sur pull_request ? */
export function declencheSurPullRequest(wf) {
  const on = wf.on ?? wf["true"];
  if (!on) return false;
  if (typeof on === "string") return on.trim() === "pull_request";
  if (Array.isArray(on)) return on.map((x) => String(x).trim()).includes("pull_request");
  return Object.prototype.hasOwnProperty.call(on, "pull_request");
}

/** Normalise une commande : espaces multiples réduits, bords retirés. */
export function normaliserCommande(c) {
  return c.replace(/\s+/g, " ").trim();
}

/** Découpe le texte d'un `run:` en lignes de commande (continuations `\` jointes). */
export function lignesDeCommande(run) {
  const res = [];
  let enCours = "";
  for (const brute of String(run ?? "").split("\n")) {
    const l = brute.trim();
    if (enCours === "" && (l === "" || l.startsWith("#"))) continue;
    if (l.endsWith("\\")) {
      enCours += l.slice(0, -1) + " ";
      continue;
    }
    res.push(normaliserCommande(enCours + l));
    enCours = "";
  }
  if (enCours.trim() !== "") res.push(normaliserCommande(enCours));
  return res;
}

/**
 * Classe une ligne de préparation (installation, construction, récupération
 * git). Renvoie null si la ligne est une vérification.
 */
export function classerPreparation(ligne) {
  if (/^npm ci\b/.test(ligne)) return "npm ci";
  if (/^npm run build\b/.test(ligne)) return "build";
  if (/^npm (install|i|add)\b/.test(ligne)) {
    return /@electric-sql\/pglite/.test(ligne) ? "pglite" : "autre installation";
  }
  if (/^git fetch\b/.test(ligne)) return "autre préparation";
  return null;
}

/** Lit et analyse tous les workflows. Renvoie [{ fichier, wf }]. */
export function lireWorkflows(racine) {
  const dossier = join(racine, DOSSIER_WORKFLOWS);
  return readdirSync(dossier)
    .filter((f) => /\.ya?ml$/.test(f))
    .sort()
    .map((fichier) => {
      const chemin = join(dossier, fichier);
      const wf = analyserYaml(readFileSync(chemin, "utf8"), `${DOSSIER_WORKFLOWS}/${fichier}`);
      return { fichier, wf };
    });
}

/**
 * Décrit un workflow : travaux, étapes, commandes de vérification lancées et
 * préparation nécessaire.
 */
export function decrireWorkflow(fichier, wf) {
  const on = wf.on ?? wf["true"];
  const pr = on && typeof on === "object" && !Array.isArray(on) ? on.pull_request : null;
  const travaux = [];
  const commandes = [];
  const preparation = new Set();
  const preparationsDetail = [];

  for (const [idTravail, travail] of Object.entries(wf.jobs ?? {})) {
    const t = travail ?? {};
    const nomControle = t.name != null ? String(t.name) : idTravail;
    const needs = t.needs == null ? [] : (Array.isArray(t.needs) ? t.needs : [t.needs]).map((x) => String(x).trim());
    const etapes = Array.isArray(t.steps) ? t.steps : [];
    travaux.push({
      id: idTravail,
      nom_du_controle: nomControle,
      continue_on_error: t["continue-on-error"] != null ? String(t["continue-on-error"]) : null,
      needs,
      condition: t.if != null ? String(t.if) : null,
      // Le travail lit-il le résultat de ses `needs` (toJSON(needs) passé à une
      // étape qui lance une commande) ? Voir travailFinalControleNeeds.
      controle_needs: etapes.some(
        (e) =>
          e &&
          e.run != null &&
          String(e.run).trim() !== "" &&
          e.if == null &&
          e["continue-on-error"] == null &&
          Object.values(e.env ?? {}).some((v) => /^\$\{\{\s*toJSON\(needs\)\s*\}\}$/.test(String(v).trim())),
      ),
    });
    const avant = [];
    (Array.isArray(t.steps) ? t.steps : []).forEach((etape, index) => {
      if (!etape || etape.run == null) return;
      for (const ligne of lignesDeCommande(etape.run)) {
        const prep = classerPreparation(ligne);
        if (prep) {
          preparation.add(prep);
          if (!preparationsDetail.includes(ligne)) preparationsDetail.push(ligne);
          avant.push(ligne);
          continue;
        }
        commandes.push({
          commande: ligne,
          etape: etape.name != null ? String(etape.name) : null,
          numero_etape: index + 1,
          travail: idTravail,
          condition: etape.if != null ? String(etape.if) : null,
          continue_on_error:
            etape["continue-on-error"] != null ? String(etape["continue-on-error"]) : null,
          preparation_avant: [...avant],
        });
      }
    });
  }

  return {
    fichier: `${DOSSIER_WORKFLOWS}/${fichier}`,
    nom: wf.name != null ? String(wf.name) : null,
    declenchee_sur_pull_request: declencheSurPullRequest(wf),
    filtre_chemins: !!(pr && typeof pr === "object" && (pr.paths || pr["paths-ignore"])),
    travaux,
    preparation: categoriePreparation(preparation),
    preparation_commandes: preparationsDetail,
    commandes,
  };
}

/** Catégorie lisible : aucune / pglite / npm ci / build / combinaisons. */
export function categoriePreparation(ensemble) {
  const ordre = ["npm ci", "pglite", "build", "autre installation", "autre préparation"];
  const presentes = ordre.filter((x) => ensemble.has(x));
  return presentes.length ? presentes.join(" + ") : "aucune";
}

/** Toutes les séries déclenchées sur pull_request, décrites. */
export function seriesPullRequest(racine) {
  return lireWorkflows(racine)
    .map(({ fichier, wf }) => decrireWorkflow(fichier, wf))
    .filter((s) => s.declenchee_sur_pull_request);
}

/** Nom de contrôle exigé par la protection de `main`. */
export const NOM_CONTROLE_EXIGE = "verify";

/** Série unique des vérifications (projet regroupement, tâche 3). */
export const SERIE_UNIQUE = `${DOSSIER_WORKFLOWS}/verifications.yml`;

/** La condition d'un travail est-elle « toujours » (always()) ? */
export function estToujours(condition) {
  return condition != null && /^\s*(\$\{\{\s*)?always\(\)\s*(\}\})?\s*$/.test(String(condition));
}

/**
 * Conditions d'étape qui ne retirent aucune vérification : l'étape tourne
 * sauf si la série entière est annulée (et une série annulée rend le
 * contrôle « verify » rouge).
 */
export function conditionSansEffet(condition) {
  if (condition == null) return true;
  return /^\s*(\$\{\{\s*)?(!\s*cancelled\(\)|always\(\))\s*(\}\})?\s*$/.test(String(condition));
}
