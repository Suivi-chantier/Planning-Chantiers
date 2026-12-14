// src/Invest/urbanismeDossierIA.mjs — « Dossier pour l'IA » d'une fiche urbanisme.
//
// Pourquoi : Camille produit les pièces du dépôt (notice, façades, insertion…)
// avec l'aide d'une IA (Claude, parfois ChatGPT). Lui coller des bouts de fiche
// à la main fait perdre des cotes et en fait inventer. Ce module assemble, à
// partir de la fiche, UN document complet que l'IA peut lire seul :
//   1. des instructions prêtes à l'emploi (rôle, règles, livrables) ;
//   2. la liste des pièces à produire pour CE dossier, avec les données à
//      utiliser pour chacune — et ce que l'IA ne peut pas produire ;
//   3. toutes les données de la fiche, en texte (lisible par l'IA, pas en
//      image) ;
//   4. les manques, écrits en clair : l'IA doit les poser en question, jamais
//      les deviner (invariant « une impossibilité reste visible ») ;
//   5. la liste des images jointes (photos, plans, visuels, schéma), chacune
//      avec une légende qui dit ce qu'elle montre et ses mesures.
//
// Module PUR : aucune base, aucune horloge, aucun effet de bord. Les données
// déjà calculées par le store (complétude, pièces) arrivent en paramètre. Il
// renvoie une liste de blocs ; deux rendus la lisent : le PDF
// (urbanismeDossierIAPdf.js) et le texte à copier (`dossierIATexte`).

const txt = (v) => String(v ?? "").trim();
const ou = (v, defaut = "non renseigné") => txt(v) || defaut;

/* ============ Pièces du dépôt ============ */

// Numérotation du formulaire : DP1…DP8 pour une déclaration préalable, PCMI
// pour un permis de maison individuelle, PC pour les autres permis. Quand
// l'autorisation n'est pas tranchée, on raisonne en DP et on le dit.
export function prefixeDepot(d) {
  const a = txt(d?.nature?.autorisation);
  if (a === "PC") return d?.nature?.pc_maison_individuelle ? "PCMI" : "PC";
  return "DP";
}

const NATURES_FACADE = ["menuiseries", "ouverture", "velux", "ravalement", "extension"];

// `ia` : ce que l'IA peut faire. false = à récupérer ailleurs, l'IA ne le
// produit pas (une carte, une photo réelle) — on le dit plutôt que de la
// laisser fabriquer une fausse pièce.
const PIECES_DEPOT = [
  { n:1, id:"situation", titre:"Plan de situation",
    quand:() => true, ia:false,
    consigne:"À récupérer sur Géoportail ou cadastre.gouv.fr à partir de l'adresse et des références cadastrales, avec l'échelle et le nord. L'IA ne doit pas le dessiner." },
  { n:2, id:"masse", titre:"Plan de masse",
    quand:(s) => s.has("extension") || s.has("division") || s.has("destination") || s.has("stationnement") || s.has("cloture"),
    ia:true,
    consigne:"Partir de l'extrait cadastral. Représenter la construction, les accès, le stationnement et les éléments modifiés, cotés, avec le nord et l'échelle." },
  { n:3, id:"coupe", titre:"Plan en coupe du terrain et de la construction",
    quand:(s) => s.has("extension"), ia:true,
    consigne:"Coupe cotée montrant le profil du terrain et la construction existante et projetée." },
  { n:4, id:"notice", titre:"Notice descriptive",
    quand:() => true, ia:true,
    consigne:"Rédiger en deux parties : « État initial » (terrain, construction, façades, matériaux et couleurs relevés) puis « Projet » (ce qui change, matériaux, couleurs, menuiseries ligne par ligne, comblements). Phrases simples, vocabulaire de mairie, aucune donnée inventée." },
  { n:5, id:"facades", titre:"Plans des façades et des toitures, état existant et état projeté",
    quand:(s) => NATURES_FACADE.some(x => s.has(x)) || s.has("cloture"), ia:true,
    consigne:"Une élévation par façade concernée, existant puis projeté, à l'échelle 1/100 (1 cm = 1 m). Largeur de façade, hauteur à l'égout et au faîtage, et chaque menuiserie placée par sa distance à l'angle gauche et sa hauteur d'allège, avec ses cotes et son numéro. Indiquer matériaux et couleurs. Produire chaque élévation en SVG." },
  { n:6, id:"insertion", titre:"Document graphique d'insertion",
    quand:(s) => NATURES_FACADE.some(x => s.has(x)) || s.has("cloture") || s.has("stationnement"), ia:true,
    consigne:"Montrer le projet dans son environnement à partir de la photo de la façade principale : décrire précisément les retouches à faire (menuiseries remplacées, couleurs) ou produire un montage si l'outil le permet. Ne jamais modifier ce qui ne change pas." },
  { n:7, id:"photo_proche", titre:"Photographie de l'environnement proche",
    quand:() => true, ia:false,
    consigne:"Photo réelle prise sur place (les photos de façades jointes peuvent servir). L'IA ne doit pas en générer." },
  { n:8, id:"photo_lointain", titre:"Photographie de l'environnement lointain",
    quand:() => true, ia:false,
    consigne:"Photo réelle prise sur place, montrant le bien dans la rue. L'IA ne doit pas en générer." },
];

// Hors numérotation : les plans de niveaux, demandés dès qu'on touche à la
// distribution intérieure (division, changement de destination).
const PIECE_PLANS_NIVEAUX = {
  id:"niveaux", titre:"Plans des niveaux, état existant et état projeté (hors numérotation du formulaire)",
  ia:true,
  consigne:"Un plan par niveau, coté, à partir des plans relevés joints : existant, puis projeté avec les futurs logements, leur typologie et leur surface.",
};

export function piecesAProduire(d) {
  const s = new Set(d?.nature?.natures || []);
  const pre = prefixeDepot(d);
  const liste = PIECES_DEPOT.filter(p => p.quand(s)).map(p => ({
    code:`${pre}${p.n}`, id:p.id, titre:p.titre, ia:p.ia, consigne:p.consigne,
  }));
  if (s.has("division") || s.has("destination")) {
    liste.push({ code:"—", ...PIECE_PLANS_NIVEAUX });
  }
  return liste;
}

/* ============ Instructions pour l'IA ============ */

export function instructionsIA(d, pieces) {
  const pre = prefixeDepot(d);
  const nomDemande = pre === "DP" ? "déclaration préalable" : "permis de construire";
  const tranche = txt(d?.nature?.autorisation) === "À trancher";
  return [
    `Tu es dessinateur et assistant au montage de dossiers d'urbanisme en France. Tu prépares les pièces d'une ${nomDemande}`
      + (tranche ? " (le type d'autorisation n'est pas encore tranché : raisonne en déclaration préalable et signale ce qui changerait pour un permis)" : "")
      + " à partir de ce dossier, rempli sur place par l'équipe Profero.",
    "Règles à respecter strictement :",
    "1. N'invente jamais une mesure, une couleur, un matériau ou une référence. Utilise uniquement les données de ce document.",
    "2. Si une donnée manque (voir la section « Ce qui manque »), arrête-toi sur la pièce concernée et pose la question, au lieu de supposer.",
    "3. Garde la numérotation des menuiseries de ce dossier (n°1, n°2…) dans toutes les pièces : c'est elle qui relie le tableau, le schéma et les photos.",
    "4. Unités : façades en mètres, menuiseries en centimètres. Les élévations à l'échelle 1/100.",
    "5. Les pièces marquées « à récupérer » ne doivent pas être produites par toi : rappelle-les simplement dans ta liste finale.",
    "Déroulé attendu :",
    "a) Commence par un récapitulatif en 5 lignes du projet et la liste des questions bloquantes.",
    "b) Produis ensuite les pièces une par une, dans l'ordre de la liste, en attendant ma validation entre deux pièces.",
    "c) Pour les plans et élévations, fournis un SVG autonome, coté, avec un cartouche (adresse, pièce, échelle).",
    `Pièces à produire pour ce dossier : ${pieces.map(p => p.code === "—" ? p.titre : `${p.code} ${p.titre}`).join(" ; ")}.`,
  ];
}

/* ============ Contenu du dossier ============ */

// params :
//   reference, statut           — en-tête
//   naturesLabels               — libellés des natures cochées
//   comp                        — urbaCompletude(d)
//   exigences                   — urbaExigences(d)
//   vuesFacade                  — [{ id, label }] (URBA_VUES_FACADE)
//   mesuresFacade               — [{ id, label }] (URBA_MESURES_FACADE)
//   piecesPhotosParVue          — { principale:"photo_facade_principale", … }
export function contenuDossierIA(d, params = {}) {
  const {
    reference = "", statut = "", naturesLabels = [], comp = { manquants:[], pieces:[] },
    exigences = [], vuesFacade = [], mesuresFacade = [], piecesPhotosParVue = {},
  } = params;
  const B = [];
  const id = d?.identification || {};
  const bien = d?.bien || {};
  const fa = d?.facade || {};
  const pieces = piecesAProduire(d);
  const adresse = [bien.adresse, [bien.code_postal, bien.commune].filter(txt).join(" ")].filter(txt).join(", ");

  B.push({ t:"h1", s:"Dossier urbanisme pour l'IA — " + (adresse || "adresse non renseignée") });
  B.push({ t:"p", s:`Référence ${ou(reference || id.reference)} · statut : ${ou(statut)} · Profero.` });
  B.push({ t:"p", s:"Mode d'emploi : joindre ce PDF dans Claude ou ChatGPT et écrire « Suis les instructions de la première page ». Toutes les données sont en texte ; les photos et plans sont en fin de document." });

  B.push({ t:"h2", s:"1. Instructions pour l'IA" });
  for (const ligne of instructionsIA(d, pieces)) B.push({ t:"p", s:ligne });

  B.push({ t:"h2", s:"2. Pièces à produire" });
  B.push({ t:"table", head:["Pièce", "Qui la produit", "Consigne"],
    rows:pieces.map(p => [p.code === "—" ? p.titre : `${p.code} — ${p.titre}`, p.ia ? "IA, à vérifier par Camille" : "À récupérer (pas l'IA)", p.consigne]) });

  B.push({ t:"h2", s:"3. Ce qui manque dans la fiche" });
  const manques = [
    ...(comp.manquants || []).map(m => m.label),
    ...(comp.pieces || []).map(p => "Pièce non fournie : " + p.label),
  ];
  if (manques.length) {
    B.push({ t:"p", s:"Ces informations ne sont pas dans la fiche. L'IA doit les demander, jamais les supposer :" });
    B.push({ t:"ul", items:manques });
  } else {
    B.push({ t:"p", s:"Aucun manque signalé par l'application : toutes les informations obligatoires sont remplies." });
  }

  B.push({ t:"h2", s:"4. Le projet" });
  B.push({ t:"kv", rows:[
    ["Nature des travaux", naturesLabels.length ? naturesLabels.join(", ") : "non renseignée"],
    ["Précision « Autre »", txt(d?.nature?.autre_precision)],
    ["Autorisation", ou(d?.nature?.autorisation)],
    ["Date maximum de dépôt", ou(id.date_max_depot)],
    ["Démarrage des travaux prévu", ou(id.date_travaux)],
    ["Informations complémentaires", ou(d?.complement)],
  ].filter(([, v]) => txt(v)) });

  B.push({ t:"h2", s:"5. Le bien" });
  const cad = (bien.cadastre || []).filter(p => txt(p?.section) || txt(p?.numero))
    .map(p => `section ${ou(p.section, "?")} n°${ou(p.numero, "?")}` + (txt(p.surface) ? ` (${p.surface} m²)` : "")).join(" ; ");
  B.push({ t:"kv", rows:[
    ["Adresse", ou(adresse)],
    ["Références cadastrales", ou(cad)],
    ["Zone PLU", ou(bien.zone_plu)],
    ["Périmètre ABF (Architecte des Bâtiments de France)", ou(bien.abf)],
    ["Copropriété", ou(bien.copro)],
    ["Occupation", ou(bien.occupation)],
    ["Servitudes", ou(bien.servitudes, "aucune signalée")],
    ["Façade non visible depuis la rue", bien.facade_non_visible ? "Oui" : "Non"],
  ] });

  B.push({ t:"h2", s:"6. Demandeur" });
  const dem = d?.demandeur || {};
  if ((dem.type || "societe") === "societe") {
    const so = dem.societe || {};
    B.push({ t:"kv", rows:[
      ["Société", ou(so.denomination)], ["Forme", ou(so.forme)], ["SIRET", ou(so.siret)],
      ["Siège", ou(so.adresse_siege)], ["Représentant", `${ou(so.representant)} (${ou(so.qualite, "qualité non renseignée")})`],
    ] });
  } else {
    const fu = dem.futur || {};
    B.push({ t:"kv", rows:[
      ["Demandeur (société à créer)", ou(fu.nom)], ["Adresse", ou(fu.adresse)],
    ] });
  }

  const vues = fa.vues || {};
  if (vuesFacade.length) {
    B.push({ t:"h2", s:"7. Mesures des façades (relevé sur place, en mètres)" });
    B.push({ t:"table", head:["Façade", ...mesuresFacade.map(m => m.label)],
      rows:vuesFacade.map(v => {
        const x = vues[v.id] || {};
        if (x.sans_objet) return [v.label, `Sans objet — ${ou(x.motif, "raison non donnée")}`, ...mesuresFacade.slice(1).map(() => "")];
        return [v.label, ...mesuresFacade.map(m => ou(x[m.id], "NON RELEVÉ"))];
      }) });
  }

  const lignes = (fa.lignes || []).map((l, i) => ({ l, n:i + 1 }))
    .filter(({ l }) => txt(l?.facade) || txt(l?.largeur) || txt(l?.ouv_largeur) || txt(l?.projete));
  B.push({ t:"h2", s:"8. Menuiseries, ligne par ligne (cotes en centimètres)" });
  if (lignes.length) {
    B.push({ t:"p", s:"Allège = du sol fini au bas de l'ouverture. Distance à l'angle = de l'angle gauche de la façade, vue de face, au bord gauche de l'ouverture." });
    for (const { l, n } of lignes) {
      const ouv = txt(l.ouv_largeur) || txt(l.ouv_hauteur) ? `${ou(l.ouv_largeur, "?")} × ${ou(l.ouv_hauteur, "?")}` : "NON RELEVÉ";
      const neuve = txt(l.largeur) || txt(l.hauteur) ? `${ou(l.largeur, "?")} × ${ou(l.hauteur, "?")}` : "NON RELEVÉ";
      B.push({ t:"kv", titre:`Menuiserie n°${n}`, rows:[
        ["Façade / niveau / pièce", `${ou(l.facade)} / ${ou(l.niveau)} / ${ou(l.piece)}`],
        ["Existant → projeté", `${ou(l.existant)} → ${ou(l.projete)}`],
        ["Ouverture existante L × H", ouv],
        ["Menuiserie neuve L × H", neuve],
        ["Ce qui comble la différence", ou(l.comblement, "sans objet")],
        ["Allège / distance à l'angle", `${ou(l.allege, "NON RELEVÉ")} / ${ou(l.distance_angle, "NON RELEVÉ")}`],
        ["Matériau / couleur", `${ou(l.materiau)} / ${ou(l.couleur)}`],
        ["Type d'ouverture", ou(l.type_ouverture)],
        ["Modèle / référence", ou(l.modele)],
        ["Visuel du modèle", (l.visuels || []).length ? `${l.visuels.length} fichier(s), en fin de document` : "NON FOURNI"],
      ] });
    }
    B.push({ t:"kv", titre:"Pour toutes les menuiseries", rows:[
      ["Vitrage", ou(fa.vitrage)], ["Petits bois", ou(fa.petits_bois)], ["Volets", ou(fa.volets)],
      ["Fenêtres de toit (précisions)", ou(fa.velux_precisions, "sans objet")],
      ["Cotes de positionnement (création d'ouverture)", ou(fa.cotes_positionnement, "sans objet")],
    ] });
  } else {
    B.push({ t:"p", s:"Aucune menuiserie renseignée dans la fiche." });
  }

  const bats = (d?.surfaces?.batiments || []).filter(b => txt(b?.emprise_existant) || txt(b?.plancher_existant));
  if (bats.length) {
    B.push({ t:"h2", s:"9. Surfaces (m²)" });
    B.push({ t:"table", head:["Bâtiment", "Emprise existante", "Emprise créée", "Plancher existant", "Plancher créé"],
      rows:bats.map(b => [ou(b.nom), ou(b.emprise_existant), ou(b.emprise_cree, "0"), ou(b.plancher_existant), ou(b.plancher_cree, "0")]) });
  }
  const dv = d?.division || {};
  if ((d?.nature?.natures || []).includes("division")) {
    B.push({ t:"h2", s:"10. Division" });
    B.push({ t:"kv", rows:[["Logements avant / après", `${ou(dv.nb_avant)} / ${ou(dv.nb_apres)}`], ["Exploitation", ou(dv.exploitation)], ["Accès", ou(dv.acces)]] });
    const logs = (dv.logements || []).filter(g => txt(g?.niveau) || txt(g?.typologie));
    if (logs.length) B.push({ t:"table", head:["N°", "Niveau", "Typologie", "Surface habitable", "Surface de plancher"],
      rows:logs.map(g => [ou(g.numero, "—"), ou(g.niveau), ou(g.typologie), ou(g.surface_habitable), ou(g.surface_plancher)]) });
  }

  // Images, dans l'ordre utile au dessinateur : schéma, photos de face,
  // plans, visuels, puis le reste. La légende porte les mesures : une photo
  // seule ne dit pas sa taille.
  B.push({ t:"saut" });
  B.push({ t:"h2", s:"Annexes — images du dossier" });
  B.push({ t:"image", ref:{ type:"schema" }, legende:"Schéma d'emplacement des menuiseries, généré par l'application depuis le tableau (numéros identiques)." });
  const exi = new Map(exigences.map(p => [p.id, p]));
  const dejaVus = new Set();
  const ajouterFichiers = (piece, legende) => {
    if (!piece) return;
    dejaVus.add(piece.id);
    for (const f of (piece.fichiers || [])) {
      if (f?.path) B.push({ t:"image", ref:{ type:"fichier", path:f.path, nom:f.nom, typeMime:f.type }, legende });
    }
  };
  for (const v of vuesFacade) {
    const x = vues[v.id] || {};
    const m = (k) => txt(x[k]) ? `${x[k]} m` : "non relevée";
    const mes = x.sans_objet ? "sans objet"
      : `largeur ${m("largeur")}, égout ${m("hauteur_egout")}, faîtage ${m("hauteur_faitage")}`;
    ajouterFichiers(exi.get(piecesPhotosParVue[v.id]), `Photo de face — ${v.label} (${mes}).`);
  }
  ajouterFichiers(exi.get("plans_niveaux"), "Plan de niveau relevé sur place (coté, avec futures découpes).");
  for (const { l, n } of lignes) {
    for (const f of (l.visuels || [])) {
      if (f?.path) B.push({ t:"image", ref:{ type:"fichier", path:f.path, nom:f.nom, typeMime:f.type },
        legende:`Visuel de la menuiserie n°${n} — ${ou(l.modele, "référence non renseignée")} (${ou(l.largeur, "?")} × ${ou(l.hauteur, "?")} cm).` });
    }
  }
  for (const p of exigences) {
    if (!dejaVus.has(p.id) && (p.fichiers || []).length) ajouterFichiers(p, p.label + ".");
  }
  return B;
}

/* ============ Rendu texte (copier-coller dans l'IA) ============ */

export function dossierIATexte(blocs) {
  const out = [];
  for (const b of blocs) {
    if (b.t === "h1") out.push("# " + b.s, "");
    else if (b.t === "h2") out.push("", "## " + b.s, "");
    else if (b.t === "p") out.push(b.s);
    else if (b.t === "ul") out.push(...b.items.map(i => "- " + i));
    else if (b.t === "kv") {
      if (b.titre) out.push("", "### " + b.titre);
      out.push(...b.rows.map(([k, v]) => `- ${k} : ${v}`));
    } else if (b.t === "table") {
      out.push("| " + b.head.join(" | ") + " |", "|" + b.head.map(() => " --- ").join("|") + "|");
      out.push(...b.rows.map(r => "| " + r.map(c => String(c ?? "").replace(/\|/g, "/")).join(" | ") + " |"));
    } else if (b.t === "image") out.push(`- [Image] ${b.legende} (dans le PDF)`);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

/* ============ Texte compatible avec les polices standard du PDF ============ */

// Les polices intégrées de jsPDF (Helvetica) ne couvrent que le jeu
// WinAnsi : accents français, « », ×, €, œ passent ; flèches, exposants et
// émojis non (ils sortiraient en caractères illisibles). On remplace plutôt
// que de laisser un symbole cassé dans un document officiel.
const REMPLACEMENTS = {
  "→":"->", "←":"<-", "↔":"<->", "⇒":"=>", "≥":">=", "≤":"<=", "≠":"!=", "≈":"~",
  "ᵉ":"e", "ʳ":"r", "²":"²", "³":"³", " ":" ", " ":" ", " ":" ",
  "✓":"OK", "✔":"OK", "✗":"X", "✘":"X", "⚠":"(!)", "•":"-",
};
export function texteWinAnsi(s) {
  return String(s ?? "")
    .replace(/[→←↔⇒≥≤≠≈ᵉʳ   ✓✔✗✘⚠•]/g, c => REMPLACEMENTS[c] ?? c)
    // Tout ce qui reste hors Latin-1 et hors des quelques signes WinAnsi est retiré.
    .replace(/[^\u0000-ÿ€œŒ’‘“”–—…]/gu, "");
}

// Nom de fichier propre : ADRESSE_DOSSIER-IA.pdf
export function nomFichierDossierIA(d) {
  const base = txt(d?.bien?.adresse) || txt(d?.identification?.reference) || "dossier";
  return base.normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^\w-]+/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "").slice(0, 60) + "_DOSSIER-IA.pdf";
}
