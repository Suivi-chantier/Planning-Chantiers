// Lecture d'un fichier DXF texte (ASCII) : du contenu brut aux entités de l'espace objet et
// aux définitions de blocs (module pur). Réécriture du chargement d'ezdxf 1.4.5 utilisé par
// Profero Plan (lecture des lignes, conversion des valeurs selon le code de groupe, découpage
// en sections, en-tête), avec les mêmes messages d'erreur pour les fichiers illisibles.
//
// Les coordonnées sont rendues telles qu'écrites dans le fichier (unités du dessin, repère
// propre à l'entité pour ARC, CIRCLE, LWPOLYLINE, TEXT, INSERT) : la mise en mètres et les
// changements de repère sont faits ensuite, comme dans Profero Plan.
//
// Non pris en charge (limites connues) : DXF binaire, fichiers DWG (refusés plus haut).

/** Erreur de lecture : `message` reprend le texte d'ezdxf (cité dans le rapport d'import). */
export class ErreurDxf extends Error {
  constructor(message) {
    super(message);
    this.name = "ErreurDxf";
  }
}

const POINTS = new Set([10, 11, 12, 13, 14, 15, 16, 17, 18, 110, 111, 112, 210, 211, 212, 213, 1010, 1011, 1012, 1013]);
const plage = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);
const ENTIERS = new Set([
  ...plage(60, 80), ...plage(170, 180), ...plage(270, 290), ...plage(370, 390), ...plage(400, 410),
  ...plage(1060, 1071), ...plage(90, 100), ...plage(420, 430), ...plage(440, 460), 1071, ...plage(160, 170),
  ...plage(290, 300),
]);
const REELS = new Set([...plage(10, 60), ...plage(110, 150), ...plage(210, 240), ...plage(460, 470), ...plage(1010, 1060)]);

const RE_ENTIER = /^\s*[+-]?\d+(?:_\d+)*\s*$/;
const RE_REEL = /^\s*[+-]?(?:(?:\d+(?:_\d+)*)?\.?\d+(?:_\d+)*(?:[eE][+-]?\d+(?:_\d+)*)?|\d+(?:_\d+)*\.(?:[eE][+-]?\d+)?|inf(?:inity)?|nan)\s*$/i;

/** int() de Python sur une chaîne (null si invalide). */
export function entierPython(s) {
  if (!RE_ENTIER.test(s)) return null;
  return Number(s.replace(/_/g, "").trim());
}
/** float() de Python sur une chaîne (null si invalide). */
export function reelPython(s) {
  if (!RE_REEL.test(s)) return null;
  const t = s.replace(/_/g, "").trim().toLowerCase();
  if (/^[+-]?inf(inity)?$/.test(t)) return t.startsWith("-") ? -Infinity : Infinity;
  if (/^[+-]?nan$/.test(t)) return NaN;
  return Number(t);
}

// ── décodage du contenu ─────────────────────────────────────────────────────────────────
const CODAGES = {
  874: "windows-874", 932: "shift_jis", 936: "gbk", 949: "euc-kr", 950: "big5",
  1250: "windows-1250", 1251: "windows-1251", 1252: "windows-1252", 1253: "windows-1253",
  1254: "windows-1254", 1255: "windows-1255", 1256: "windows-1256", 1257: "windows-1257", 1258: "windows-1258",
};

function decoder(octets, codage, ignorer = false) {
  let d;
  try {
    d = new TextDecoder(codage, { fatal: false });
  } catch {
    d = new TextDecoder("windows-1252");
  }
  const t = d.decode(octets);
  return ignorer ? t.replace(/�/g, "") : t;
}

/** Lignes d'un texte comme readline() de Python en mode texte (fins de ligne universelles). */
function lignes(texte) {
  const out = [];
  const re = /\r\n|\r|\n/g;
  let debut = 0, m;
  while ((m = re.exec(texte))) {
    out.push(texte.slice(debut, m.index) + "\n");
    debut = m.index + m[0].length;
  }
  if (debut < texte.length) out.push(texte.slice(debut));
  return out;
}

/** Étiquettes brutes (code, valeur) : ascii_tags_loader d'ezdxf (commentaires 999 ignorés). */
function* etiquettesBrutes(texte) {
  const ls = lignes(texte);
  let ligne = 1;
  for (let i = 0; i < ls.length; i += 2) {
    const code = entierPython(ls[i]);
    if (code === null) throw new ErreurDxf(`Invalid group code "${ls[i]}" at line ${ligne}.`);
    if (i + 1 >= ls.length) return;
    const valeur = ls[i + 1].replace(/\n+$/, "");
    if (code !== 999) yield [code, valeur];
    ligne += 2;
    if (code === 0 && valeur === "EOF") return;
  }
}

/** Est-ce un DXF texte ? (is_dxf_stream d'ezdxf) */
function estDxf(texte) {
  try {
    for (const [code, valeur] of etiquettesBrutes(texte)) {
      if (code === 0 && valeur === "SECTION") return true;
      if (code > 999) return false;
    }
  } catch (e) {
    if (!(e instanceof ErreurDxf)) throw e;
  }
  return false;
}

/** Version et codage annoncés dans l'en-tête (dxf_file_info d'ezdxf). */
function infosFichier(texte) {
  let version = "AC1009", page = "ANSI_1252";
  try {
    const it = etiquettesBrutes(texte);
    const t1 = it.next().value, t2 = it.next().value;
    if (t1 && t1[0] === 0 && t1[1] === "SECTION" && t2 && t2[0] === 2 && t2[1] === "HEADER") {
      let nom = null;
      for (const [code, valeur] of it) {
        if (code === 0 && valeur === "ENDSEC") break;
        if (code === 9) { nom = valeur; continue; }
        if (nom === "$ACADVER") version = valeur;
        else if (nom === "$DWGCODEPAGE") page = valeur;
        nom = null;
      }
    }
  } catch (e) {
    if (!(e instanceof ErreurDxf)) throw e;
  }
  let codage = "windows-1252";
  for (const [num, c] of Object.entries(CODAGES)) if (page.endsWith(num)) { codage = c; break; }
  if (version >= "AC1021") codage = "utf-8";
  return { version, codage };
}

// ── conversion des valeurs (tag_compiler d'ezdxf) ───────────────────────────────────────
function* etiquettes(texte) {
  const it = etiquettesBrutes(texte);
  let ligne = 0, retour = null;
  const suivante = () => {
    const r = it.next();
    if (r.done) return null;
    ligne += 2;
    return r.value;
  };
  const message = (t) => `Invalid tag (code=${t[0]}, value="${t[1]}") near line: ${ligne}.`;
  for (;;) {
    let x;
    if (retour) { x = retour; retour = null; } else { x = suivante(); if (!x) return; }
    const code = x[0];
    if (POINTS.has(code)) {
      const y = suivante();
      if (!y) return;
      if (y[0] !== code + 10) throw new ErreurDxf(`Missing required y coordinate near line: ${ligne}.`);
      const z = suivante();
      if (!z) return;
      let pt;
      if (z[0] === code + 20) pt = [reelPython(x[1]), reelPython(y[1]), reelPython(z[1])];
      else { pt = [reelPython(x[1]), reelPython(y[1])]; retour = z; }
      if (pt.some((v) => v === null)) throw new ErreurDxf(`Invalid floating point values near line: ${ligne}.`);
      yield [code, pt];
    } else if (code === 0) {
      yield [0, x[1].trim()];
    } else if (REELS.has(code)) {
      const v = reelPython(x[1]);
      if (v === null) throw new ErreurDxf(message(x));
      yield [code, v];
    } else if (ENTIERS.has(code)) {
      let v = entierPython(x[1]);
      if (v === null) {
        const f = reelPython(x[1]);
        if (f === null || !Number.isFinite(f)) throw new ErreurDxf(message(x));
        v = Math.trunc(f);
      }
      yield [code, v];
    } else yield [code, x[1]];
  }
}

// ── structure : sections et entités ─────────────────────────────────────────────────────
function decouperSections(etqs) {
  const sections = new Map();
  let section = null; // liste de groupes (chaque groupe commence par un code 0)
  let groupe = null, eof = false;
  const fermerGroupe = () => {
    if (!groupe) return;
    const g = groupe;
    groupe = null;
    const t = g[0];
    if (t[1] === "SECTION") {
      if (section && section.length && section[0][0][1] === "SECTION") throw new ErreurDxf("DXFStructureError: missing ENDSEC tag.");
      section = [g];
    } else if (t[1] === "ENDSEC") {
      if (!section || !section.length || section[0][0][1] !== "SECTION") throw new ErreurDxf("DXFStructureError: found ENDSEC tag without previous SECTION tag.");
      const tete = section[0];
      if (tete.length < 2 || tete[1][0] !== 2) throw new ErreurDxf("DXFStructureError: missing required section NAME tag (2, name) at start of section.");
      sections.set(tete[1][1], section);
      section = [];
    } else if (t[1] === "EOF") {
      eof = true;
    } else {
      if (!section) section = [];
      section.push(g);
    }
  };
  for (const t of etqs) {
    if (t[0] === 0) {
      fermerGroupe();
      groupe = [t];
    } else if (groupe) groupe.push(t);
  }
  fermerGroupe();
  if (section && section.length && section[0][0][1] === "SECTION") throw new ErreurDxf("DXFStructureError: missing ENDSEC tag.");
  if (!eof) throw new ErreurDxf("DXFStructureError: missing EOF tag.");
  return sections;
}

function lireEntete(section) {
  const vars = {};
  if (!section) return vars;
  const tags = section[0].slice(2);
  let nom = null;
  for (const [code, valeur] of tags) {
    if (code === 9) { nom = valeur; vars[nom] = undefined; continue; }
    if (nom !== null && vars[nom] === undefined) vars[nom] = valeur;
  }
  return vars;
}

const vec = (p) => (p ? [p[0], p[1], p.length > 2 ? p[2] : 0] : null);

/** Attributs d'une entité à partir de ses étiquettes (dernière valeur de chaque code). */
function entite(groupe) {
  const type = groupe[0][1];
  const tags = [];
  let dansApp = false;
  for (let i = 1; i < groupe.length; i++) {
    const [code, v] = groupe[i];
    if (code === 101 || code >= 1000) break; // objet incorporé ou données étendues
    if (code === 102) { dansApp = typeof v === "string" && v.startsWith("{"); continue; }
    if (dansApp) continue;
    tags.push([code, v]);
  }
  const der = new Map();
  for (const [code, v] of tags) der.set(code, v);
  const e = { type, handle: groupe.poignee ?? (der.has(5) ? String(der.get(5)) : null), layer: der.has(8) ? String(der.get(8)) : "0", espacePapier: der.get(67) === 1, tags, der };
  const ext = vec(der.get(210));
  e.extrusion = ext || [0, 0, 1];
  const num = (c, d) => (der.has(c) ? der.get(c) : d);
  switch (type) {
    case "LINE":
      e.start = vec(num(10, [0, 0, 0])); e.end = vec(num(11, [0, 0, 0])); break;
    case "POINT":
      e.location = vec(num(10, [0, 0, 0])); break;
    case "CIRCLE": case "ARC":
      e.center = vec(num(10, [0, 0, 0])); e.radius = num(40, 1);
      if (type === "ARC") { e.start_angle = num(50, 0); e.end_angle = num(51, 360); }
      break;
    case "LWPOLYLINE": {
      e.closed = (num(70, 0) & 1) === 1;
      e.const_width = der.has(43) ? der.get(43) : null;
      e.elevation = num(38, 0);
      e.points = [];
      for (const [code, v] of tags) {
        if (code === 10) e.points.push([v[0], v[1], 0, 0, 0]);
        else if (e.points.length && (code === 40 || code === 41 || code === 42)) e.points[e.points.length - 1][code - 38] = v;
      }
      break;
    }
    case "POLYLINE":
      e.flags = num(70, 0); e.vertices = []; break;
    case "VERTEX":
      e.location = vec(num(10, [0, 0, 0])); e.bulge = num(42, 0); e.flags = num(70, 0); break;
    case "TEXT":
      e.text = String(num(1, "")); e.insert = vec(num(10, [0, 0, 0])); e.height = num(40, 2.5);
      e.rotation = der.has(50) ? der.get(50) : null; e.align_point = der.has(11) ? vec(der.get(11)) : null;
      e.width = num(41, 1); e.oblique = num(51, 0);
      break;
    case "MTEXT": {
      let t = "";
      for (const [code, v] of tags) if (code === 3) t += v;
      if (der.has(1)) t += der.get(1);
      e.text = t.replace(/\r\n|\n/g, "\\P");
      e.insert = vec(num(10, [0, 0, 0])); e.char_height = num(40, 2.5);
      e.rotation = der.has(50) ? der.get(50) : null; e.text_direction = der.has(11) ? vec(der.get(11)) : null;
      break;
    }
    case "INSERT":
      e.name = String(num(2, "")); e.insert = vec(num(10, [0, 0, 0]));
      e.xscale = num(41, 1); e.yscale = num(42, 1); e.zscale = num(43, 1); e.rotation = num(50, 0);
      e.attributs = num(66, 0) === 1;
      break;
    case "DIMENSION":
      e.dimtype = num(70, 0); e.text = der.has(1) ? der.get(1) : null;
      e.defpoint = vec(num(10, [0, 0, 0])); e.defpoint2 = vec(num(13, [0, 0, 0])); e.defpoint3 = vec(num(14, [0, 0, 0]));
      e.defpoint4 = vec(num(15, [0, 0, 0])); e.angle = der.has(50) ? der.get(50) : null;
      break;
    default:
  }
  return e;
}

/** Entités d'une liste de groupes, avec rattachement VERTEX → POLYLINE et ATTRIB → INSERT. */
function entites(groupes) {
  const out = [];
  let parent = null;
  for (const g of groupes) {
    const e = entite(g);
    if (parent) {
      if (e.type === "SEQEND") { parent = null; continue; }
      if (parent.type === "POLYLINE" && e.type === "VERTEX") { parent.vertices.push(e); continue; }
      if (parent.type === "INSERT" && e.type === "ATTRIB") continue;
      parent = null;
    }
    if (e.type === "POLYLINE" || (e.type === "INSERT" && e.attributs)) parent = e;
    if (e.type === "SEQEND" || e.type === "VERTEX" || e.type === "ATTRIB") continue;
    out.push(e);
  }
  return out;
}

function lireBlocs(section) {
  const blocs = new Map();
  if (!section) return blocs;
  let courant = null;
  for (const g of section.slice(1)) {
    const t = g[0][1];
    if (t === "BLOCK") {
      const b = entite(g);
      courant = { nom: String(b.der.get(2) ?? ""), base: vec(b.der.get(10) ?? [0, 0, 0]), groupes: [] };
    } else if (t === "ENDBLK") {
      if (courant) blocs.set(courant.nom.toUpperCase(), { nom: courant.nom, base: courant.base, entites: entites(courant.groupes) });
      courant = null;
    } else if (courant) courant.groupes.push(g);
  }
  return blocs;
}


// Types qu'ezdxf ne range pas dans sa base d'entités (entitydb.DATABASE_EXCLUDE).
const HORS_BASE = new Set(["SECTION", "ENDSEC", "EOF", "TABLE", "ENDTAB", "CLASS", "ACDSRECORD", "ACDSSCHEMA"]);

/**
 * Poignées des entités, comme ezdxf au chargement (load_and_bind_dxf_content) :
 * sections TABLES, CLASSES, ENTITIES, BLOCKS, OBJECTS dans cet ordre ; une entité
 * sans poignée (DXF R12 sans $HANDLING) reçoit la suivante du générateur amorcé
 * par $HANDSEED (« 1 » à défaut), en sautant les poignées déjà prises ; chaque
 * POLYLINE et INSERT consomme en plus une poignée pour un SEQEND provisoire.
 * La poignée est posée sur le groupe (propriété `poignee`), lue par entite().
 */
function attribuerPoignees(sections, entete) {
  let compteur = 1;
  const graine = entete.$HANDSEED;
  if (typeof graine === "string" && /^[+-]?[0-9a-fA-F]+$/.test(graine.trim())) {
    const v = parseInt(graine.trim(), 16);
    if (v >= 1) compteur = v;
  }
  const prises = new Set();
  const suivante = () => {
    for (;;) {
      const h = compteur.toString(16).toUpperCase();
      compteur += 1;
      if (!prises.has(h)) return h;
    }
  };
  for (const nom of ["TABLES", "CLASSES", "ENTITIES", "BLOCKS", "OBJECTS"]) {
    const section = sections.get(nom);
    if (!section) continue;
    for (const g of section.slice(1)) {
      const type = g[0][1];
      const code = type === "DIMSTYLE" ? 105 : 5;
      let h = null;
      for (let i = 1; i < g.length; i++) if (g[i][0] === code) { h = String(g[i][1]); break; }
      if (HORS_BASE.has(type)) { if (h) prises.add(h); continue; }
      if (!h) h = suivante();
      prises.add(h);
      g.poignee = h;
      if (type === "POLYLINE" || type === "INSERT") prises.add(suivante());
    }
  }
}

/**
 * Lit un DXF texte. `donnees` : octets (Uint8Array / ArrayBuffer) ou texte déjà décodé.
 * Renvoie { version, entete, entites (espace objet, dans l'ordre du fichier), blocs }.
 * Lève ErreurDxf (fichier illisible, structure invalide).
 */
export function lireDxf(donnees) {
  let texte;
  if (typeof donnees === "string") {
    texte = donnees;
    if (!estDxf(texte)) throw new ErreurDxf("File '<fichier temporaire>.dxf' is not a DXF file.");
  } else {
    const octets = donnees instanceof Uint8Array ? donnees : new Uint8Array(donnees);
    const sentinelle = "AutoCAD Binary DXF\r\n\x1a\x00";
    if (octets.length >= 22 && [...sentinelle].every((c, i) => octets[i] === c.charCodeAt(0))) {
      throw new ErreurDxf("DXF binaire non pris en charge : enregistrez le plan en DXF texte (ASCII).");
    }
    // Profero Plan écrit le fichier sous un nom temporaire : le message d'ezdxf le cite.
    if (!estDxf(decoder(octets, "utf-8", true))) throw new ErreurDxf("File '<fichier temporaire>.dxf' is not a DXF file.");
    texte = decoder(octets, infosFichier(decoder(octets, "utf-8", true)).codage);
  }
  const sections = decouperSections(etiquettes(texte));
  const entete = lireEntete(sections.get("HEADER"));
  attribuerPoignees(sections, entete);
  const blocs = lireBlocs(sections.get("BLOCKS"));
  const ents = sections.get("ENTITIES") ? entites(sections.get("ENTITIES").slice(1)) : [];
  return {
    version: typeof entete.$ACADVER === "string" ? entete.$ACADVER : "AC1009",
    entete,
    entites: ents.filter((e) => !e.espacePapier),
    blocs,
  };
}
