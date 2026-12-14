import { supabase } from "../supabase";
import { envoyerEmailApi } from "../emailApi";

// ─────────────────────────────────────────────────────────────────────────────
// URBANISME — référentiel et persistance de la Fiche de Demande Urbanisme (FDU)
//
// Ce fichier ne contient aucun JSX : d'un côté le référentiel métier (nature
// des demandes, grille des pièces, délais d'instruction), de l'autre les
// fonctions pures qui en tirent la complétude et le rétroplanning. La page
// Urbanisme.jsx ne fait que les afficher.
//
// Pourquoi séparer : la règle « une FDU incomplète repart au commercial » et
// les délais d'instruction sont du métier, pas de l'interface. Ils doivent
// pouvoir évoluer (une commune, un délai qui change) sans toucher aux écrans,
// et être lisibles par quelqu'un qui ne lit pas React.
// ─────────────────────────────────────────────────────────────────────────────

export const URBA_TABLE = "invest_urbanisme_dossiers";

/* ============ Bloc 1 — identification ============ */

export const URBA_ENTITES = ["Profero Invest", "Profero Rénovation"];

export const URBA_ORIGINES_CONTRAINTE = [
  "Date compromis",
  "Condition suspensive",
  "Date acte",
  "Démarrage chantier prévu",
  "Autre",
];

/* ============ Cycle de vie ============ */

// `commercial` : le dossier est dans les mains du commercial, pas du pôle
// urbanisme. C'est ce qui permet de compter ce qui traîne côté terrain.
export const URBA_STATUTS = [
  { id:"brouillon",      label:"Brouillon",              tone:"commercial", color:"#94A3B8", aide:"FDU en cours de saisie par le commercial" },
  { id:"transmis",       label:"Transmise",              tone:"urbanisme",  color:"#5b8af5", aide:"Reçue par le pôle urbanisme, en cours de vérification" },
  { id:"attente_pieces", label:"En attente de pièces",   tone:"commercial", color:"#f5a623", aide:"Repartie au commercial : blocs ou pièces manquants" },
  { id:"complet",        label:"Complet",                tone:"urbanisme",  color:"#4caf78", aide:"Dossier complet, prêt à déposer en mairie" },
  { id:"depose",         label:"Déposé",                 tone:"mairie",     color:"#4070e8", aide:"Dépôt effectué, instruction en cours" },
  { id:"pieces_mairie",  label:"Pièces mairie",          tone:"mairie",     color:"#f97316", aide:"Pièces complémentaires demandées : le délai repart à zéro" },
  { id:"accorde",        label:"Accordé",                tone:"mairie",     color:"#4caf78", aide:"Autorisation obtenue, recours des tiers en cours" },
  { id:"refuse",         label:"Refusé",                 tone:"mairie",     color:"#e15a5a", aide:"Refus notifié" },
  { id:"purge",          label:"Purgé",                  tone:"mairie",     color:"#22c55e", aide:"Recours des tiers purgé, chantier démarrable" },
  { id:"abandonne",      label:"Abandonné",              tone:"commercial", color:"#5b6a8a", aide:"Demande abandonnée" },
];

export const urbaStatut = (id) =>
  URBA_STATUTS.find(s => s.id === id) || URBA_STATUTS[0];

// Statuts pour lesquels le dépôt n'est pas encore fait : ce sont eux que
// l'échéance « date maximum de dépôt » concerne.
export const URBA_STATUTS_AVANT_DEPOT = ["brouillon", "transmis", "attente_pieces", "complet"];

export const URBA_AUTORISATIONS = ["DP", "PC", "À trancher"];

/* ============ Bloc 4 — nature de la demande ============ */

// `blocs` : les blocs de détail que cocher cette nature rend obligatoires.
export const URBA_NATURES = [
  { id:"division",      label:"Division de logement(s)",                        blocs:["division", "surfaces"] },
  { id:"menuiseries",   label:"Changement de menuiseries",                      blocs:["facade"] },
  { id:"ouverture",     label:"Création ou modification d'ouverture",           blocs:["facade"], aide:"ex. porte de garage → baie vitrée" },
  { id:"velux",         label:"Création de fenêtre(s) de toit / Velux",         blocs:["facade"] },
  { id:"ravalement",    label:"Ravalement / modification d'aspect extérieur",   blocs:["facade"], aide:"enduit, bardage, couleur" },
  { id:"extension",     label:"Extension / surélévation",                       blocs:["surfaces"] },
  { id:"destination",   label:"Changement de destination",                      blocs:["surfaces"], aide:"ex. local commercial → habitation" },
  { id:"cloture",       label:"Clôture, portail, muret",                        blocs:[] },
  { id:"stationnement", label:"Création / modification de stationnement",       blocs:["stationnement"] },
  { id:"autre",         label:"Autre",                                          blocs:[] },
];

// Natures qui touchent l'aspect extérieur : elles imposent le tableau du
// bloc 6, point n°1 de blocage et rédhibitoire en secteur ABF.
export const URBA_NATURES_FACADE = ["menuiseries", "ouverture", "velux", "ravalement", "extension"];

/* ============ § 3 — grille : quoi fournir selon le type de demande ============ */

// Grille indicative : la commune et le PLU font foi, le pôle urbanisme tranche
// après vérification. Elle sert à deux choses — l'afficher au commercial, et
// déduire quelles pièces sont attendues (voir `urbaExigences`).
export const URBA_GRILLE = [
  { nature:"menuiseries",   travaux:"Changement de menuiseries à l'identique", autorisation:"DP",
    plansNiveaux:"Non",                plansFacades:"Oui (existant / projeté)", photos:"Oui", menuiseries:"Oui, ligne par ligne",            surfaces:"Non" },
  { nature:"ouverture",     travaux:"Création d'ouverture", autorisation:"DP",
    plansNiveaux:"Oui",                plansFacades:"Oui",                      photos:"Oui", menuiseries:"Oui + cotes de positionnement",  surfaces:"Non" },
  { nature:"velux",         travaux:"Fenêtre de toit / Velux", autorisation:"DP",
    plansNiveaux:"Oui (niveau concerné)", plansFacades:"Oui (toiture)",         photos:"Oui", menuiseries:"Oui (modèle + versant)",         surfaces:"Non" },
  { nature:"division",      travaux:"Division en logements", autorisation:"DP ou PC selon commune",
    plansNiveaux:"Oui, tous niveaux",  plansFacades:"Oui si façade modifiée",    photos:"Oui", menuiseries:"Oui",                            surfaces:"Oui" },
  { nature:"extension",     travaux:"Extension / surélévation", autorisation:"DP < 20 m² (ou 40 m² en zone U), PC au-delà",
    plansNiveaux:"Oui",                plansFacades:"Oui",                      photos:"Oui", menuiseries:"Oui",                            surfaces:"Oui" },
  { nature:"destination",   travaux:"Changement de destination", autorisation:"DP (PC si façade modifiée)",
    plansNiveaux:"Oui",                plansFacades:"Oui si modification",      photos:"Oui", menuiseries:"Selon",                          surfaces:"Oui" },
  { nature:"ravalement",    travaux:"Ravalement / bardage", autorisation:"DP (selon commune)",
    plansNiveaux:"Non",                plansFacades:"Oui",                      photos:"Oui", menuiseries:"Non",                            surfaces:"Non" },
];

/* ============ § 2 — checklist des pièces à joindre ============ */

// `requis(ctx)` renvoie true quand la pièce est obligatoire pour ce dossier.
// ctx = { natures:Set, facade:bool, abf:bool, dejaProprietaire, societeExistante,
//         copro, coproPartiesCommunes, autorisation }
export const URBA_PIECES = [
  { id:"plans_niveaux", label:"Plan de chaque niveau, coté, avec les futures découpes (logements, surfaces, typologies)",
    format:"PDF ou photo — même dessiné à la main, il suffit s'il est coté", quand:"Division, création de logement, modification de façade", producteur:"Commercial ou équipe terrain",
    terrain:true,
    consigne:"Un plan par niveau. Toutes les cotes utiles (longueurs, largeurs, ouvertures). Les futures cloisons et découpes de logements doivent apparaître.",
    requis:(c) => c.facade || c.natures.has("division") || c.natures.has("ouverture") || c.natures.has("velux") || c.natures.has("extension") || c.natures.has("destination") },

  // Pièces TERRAIN : fournies par le commercial ou l'équipe chantier, jamais
  // par le pôle urbanisme. Ce sont elles qui manquaient le plus souvent et
  // obligeaient Camille à renvoyer quelqu'un sur place avant de pouvoir
  // déposer. Elles BLOQUENT la transmission (voir `urbaChampsRequis`) et ne
  // comptent comme fournies qu'avec un fichier joint ou un lien Drive : un
  // statut « Reçue » sans rien derrière ne prouve rien.
  { id:"photo_facade_principale", label:"Photo de la façade principale, de face",
    format:"Photo JPEG, de jour, façade entière", quand:"Tout dossier", producteur:"Commercial ou équipe terrain",
    terrain:true, consigne:"Prise sur place, de face, façade entière. Pas de capture Google Maps.",
    requis:() => true },
  { id:"photo_facade_arriere", label:"Photo de la façade arrière, de face",
    format:"Photo JPEG, de jour, façade entière", quand:"Tout dossier", producteur:"Commercial ou équipe terrain",
    terrain:true, consigne:"Prise sur place, de face, façade entière. Pas de capture Google Maps.",
    requis:() => true },
  { id:"photo_pignon_1", label:"Photo du premier pignon, de face",
    format:"Photo JPEG, de jour, pignon entier", quand:"Tout dossier", producteur:"Commercial ou équipe terrain",
    terrain:true, consigne:"Pas de capture Google Maps. Pignon mitoyen ou inaccessible : statut « Sans objet » et expliquer pourquoi en commentaire.",
    requis:() => true },
  { id:"photo_pignon_2", label:"Photo du second pignon, de face",
    format:"Photo JPEG, de jour, pignon entier", quand:"Tout dossier", producteur:"Commercial ou équipe terrain",
    terrain:true, consigne:"Pas de capture Google Maps. Pignon mitoyen ou inaccessible : statut « Sans objet » et expliquer pourquoi en commentaire.",
    requis:() => true },
  // Le schéma d'emplacement est désormais GÉNÉRÉ depuis le bloc 6
  // (urbanismeSchema.mjs) : il ne peut plus contredire le tableau. Cette pièce
  // ne sert plus qu'à joindre un croquis complémentaire si besoin.
  { id:"schema_menuiseries", label:"Croquis complémentaire d'emplacement des menuiseries",
    format:"Image ou PDF", quand:"Facultatif — le schéma est généré automatiquement depuis le bloc 6", producteur:"Commercial ou équipe terrain",
    consigne:"Le schéma d'emplacement est dessiné automatiquement à partir du tableau du bloc 6. N'ajoutez un croquis que pour une précision qu'il ne montre pas.",
    requis:() => false },

  { id:"plan_masse", label:"Plan de masse de la parcelle",
    format:"PDF", quand:"PC, division, extension, stationnement", producteur:"Commercial",
    requis:(c) => c.autorisation === "PC" || c.natures.has("division") || c.natures.has("extension") || c.natures.has("stationnement") },

  { id:"plan_coupe", label:"Plan de coupe du terrain et de la construction",
    format:"PDF", quand:"Extension, surélévation, modification du volume", producteur:"Architecte / dessinateur",
    requis:(c) => c.natures.has("extension") },

  { id:"plans_facades", label:"Plans de façades existantes et projetées",
    format:"PDF", quand:"Toute modification d'aspect extérieur", producteur:"Architecte / dessinateur",
    requis:(c) => c.facade },

  // Remplacée par les quatre photos de face ci-dessus (principale, arrière,
  // deux pignons), obligatoires sur tout dossier. Conservée pour ne pas perdre
  // les fichiers déjà joints : elle reçoit désormais les vues complémentaires.
  { id:"photos_facades", label:"Photos complémentaires des façades (détails, vues de biais)",
    format:"JPEG, nettes, de jour", quand:"Facultatif — en plus des quatre photos de face", producteur:"Commercial ou équipe terrain",
    requis:() => false },

  { id:"photos_environnement", label:"Photos environnement proche et lointain",
    format:"JPEG", quand:"Toute DP / PC", producteur:"Commercial",
    requis:() => true },

  { id:"extrait_cadastral", label:"Extrait cadastral",
    format:"PDF", quand:"Systématique", producteur:"Pôle urbanisme",
    requis:() => true },

  { id:"compromis", label:"Compromis de vente ou attestation du propriétaire",
    format:"PDF", quand:"Si le client n'est pas encore propriétaire", producteur:"Commercial",
    requis:(c) => !c.dejaProprietaire },

  { id:"kbis", label:"Kbis / statuts de la société",
    format:"PDF", quand:"Si société existante", producteur:"Commercial",
    requis:(c) => c.societeExistante },

  { id:"devis_menuiseries", label:"Devis ou fiches techniques menuiseries",
    format:"PDF", quand:"Si ABF ou modèle imposé", producteur:"Profero Rénovation",
    requis:(c) => c.abf && c.facade },

  { id:"accord_ag", label:"Accord d'AG de copropriété",
    format:"PDF", quand:"Travaux touchant les parties communes", producteur:"Commercial",
    requis:(c) => c.coproPartiesCommunes },

  { id:"notice_materiaux", label:"Notice descriptive des matériaux et couleurs",
    format:"Texte", quand:"Systématique en ABF", producteur:"Commercial + Rénovation",
    requis:(c) => c.abf },
];

// Une pièce compte comme au dossier à partir de « Reçue » : « Demandée » ne
// protège de rien le jour du dépôt.
export const URBA_PIECE_STATUTS = [
  { id:"a_produire",  label:"À produire",  color:"#94A3B8", acquise:false },
  { id:"demandee",    label:"Demandée",    color:"#f5a623", acquise:false },
  { id:"recue",       label:"Reçue",       color:"#5b8af5", acquise:true  },
  { id:"validee",     label:"Validée",     color:"#4caf78", acquise:true  },
  { id:"sans_objet",  label:"Sans objet",  color:"#5b6a8a", acquise:true  },
];

export const urbaPieceStatut = (id) =>
  URBA_PIECE_STATUTS.find(s => s.id === id) || URBA_PIECE_STATUTS[0];

export const URBA_PIECES_PHOTOS_FACADES = ["photo_facade_principale", "photo_facade_arriere", "photo_pignon_1", "photo_pignon_2"];

// Une pièce terrain est fournie quand on peut l'ouvrir : un fichier joint ou un
// lien Drive. « Sans objet » est admis (pignon mitoyen) mais doit être
// justifié en commentaire, sinon c'est un oubli déguisé.
export function urbaPieceTerrainFournie(etat) {
  const e = etat || {};
  if (e.statut === "sans_objet") return String(e.commentaire ?? "").trim() !== "";
  return (Array.isArray(e.fichiers) && e.fichiers.length > 0) || String(e.lien ?? "").trim() !== "";
}

// Cadrage des photos — consigne à transmettre aux équipes terrain.
export const URBA_CADRAGE_PHOTOS = [
  "Une photo de la façade entière, de face, sans obstacle, de jour",
  "Une photo par menuiserie concernée, avec un mètre déroulé ou un repère d'échelle",
  "Une photo de l'environnement immédiat (mitoyens, rue)",
];

export const URBA_NOMMAGE_FICHIERS = "ADRESSE_FACADE-NORD_01.jpg";

/* ============ § 4 — les délais ============ */

// `ouvres` = jours ouvrés, `mois` = mois calendaires. Deux colonnes : régime
// standard et secteur ABF.
export const URBA_DELAIS = [
  { id:"prep_dp",         etape:"Préparation du dossier en interne (DP)",              std:{ ouvres:10 }, abf:{ ouvres:15 } },
  { id:"prep_pc",         etape:"Préparation du dossier en interne (PC ou division)",  std:{ ouvres:20 }, abf:{ ouvres:25 } },
  { id:"instr_dp",        etape:"Instruction déclaration préalable",                   std:{ mois:1 },    abf:{ mois:2 } },
  { id:"instr_pc_mi",     etape:"Instruction PC maison individuelle",                  std:{ mois:2 },    abf:{ mois:3 } },
  { id:"instr_pc",        etape:"Instruction PC autres cas",                           std:{ mois:3 },    abf:{ mois:4 } },
  { id:"pieces_mairie",   etape:"Demande de pièces complémentaires par la mairie",     texte:"Peut survenir dans le 1er mois, relance le délai à zéro", texteAbf:"idem" },
  { id:"recours",         etape:"Affichage sur le terrain + recours des tiers",         std:{ mois:2 },    abf:{ mois:2 }, apres:"instruction" },
  { id:"retrait",         etape:"Retrait possible par l'administration",               std:{ mois:3 },    abf:{ mois:3 }, apres:"instruction" },
];

// Règle commerciale : ce qu'un commercial peut promettre devant un client.
export const URBA_REGLE_COMMERCIALE =
  "Entre le dépôt et un démarrage de chantier purgé de tout recours, compter "
  + "3 mois minimum pour une DP simple et 5 à 6 mois pour un PC en secteur ABF. "
  + "Toute promesse plus courte est un risque de litige.";

/* ============ § 5 — todo du commercial ============ */

export const URBA_TODO = [
  { id:"e1", titre:"Étape 1 — Dès la visite du bien", items:[
    { id:"e1a", label:"Relever l'adresse exacte + prendre les références cadastrales" },
    { id:"e1b", label:"Prendre les photos de toutes les façades, y compris non visibles de la rue" },
    { id:"e1c", label:"Relever les dimensions des menuiseries existantes" },
    { id:"e1d", label:"Repérer les possibilités de stationnement sur la parcelle" },
    { id:"e1e", label:"Vérifier si le bien est en périmètre ABF (site officiel / mairie)" },
  ]},
  { id:"e2", titre:"Étape 2 — Dès l'accord client / signature du compromis", items:[
    { id:"e2a", label:"Confirmer l'identité du demandeur (société ou personne physique) et récupérer SIRET ou état civil complet" },
    { id:"e2b", label:"Fixer avec le client la date maximum de dépôt en fonction des conditions suspensives" },
    { id:"e2c", label:"Commander les plans (métreur / dessinateur / architecte) en précisant le rendu attendu" },
    { id:"e2d", label:"Alerter le client si un architecte est obligatoire (personne morale + PC)" },
  ]},
  { id:"e3", titre:"Étape 3 — Avant d'envoyer la FDU au pôle urbanisme", items:[
    { id:"e3a", label:"Bloc 6 rempli ligne par ligne (aucune case vide)" },
    { id:"e3b", label:"Plans reçus, cotés, lisibles, au bon format" },
    { id:"e3c", label:"Photos nommées et classées dans le Drive du chantier" },
    { id:"e3d", label:"Surfaces calculées (emprise au sol + surface de plancher, existant et créé)" },
    { id:"e3e", label:"Toutes les pièces déposées dans le dossier Drive dédié" },
    { id:"e3f", label:"Relire la checklist des pièces et cocher" },
  ]},
  { id:"e4", titre:"Étape 4 — Après le dépôt", items:[
    { id:"e4a", label:"Récupérer le récépissé de dépôt et le classer" },
    { id:"e4b", label:"Poser l'échéance de fin d'instruction dans Google Agenda (agenda partagé Urbanisme)" },
    { id:"e4c", label:"Faire poser le panneau d'affichage réglementaire dès obtention + constat d'huissier si enjeu fort" },
    { id:"e4d", label:"Informer le client de la date de purge du recours des tiers" },
  ]},
];

/* ============ § 6 — les 6 oublis à éliminer ============ */

// Chaque oubli porte son propre test : le panneau anti-oubli ne récite pas une
// liste, il dit lequel des six manque sur CE dossier.
export const URBA_OUBLIS = [
  { id:"o1", label:"Le détail précis des menuiseries (nombre, emplacement, dimensions, modèle)", rang:"n°1",
    test:(d) => !urbaFacadeConcernee(d) || urbaLignesFacadeCompletes(d) },
  { id:"o2", label:"Les photos de chaque façade de face (principale, arrière, deux pignons — pas de Google Maps)",
    test:(d) => URBA_PIECES_PHOTOS_FACADES.every(id => urbaPieceTerrainFournie(d?.pieces?.[id])) },
  { id:"o3", label:"Le SIRET ou l'état civil complet du demandeur",
    test:(d) => urbaDemandeurComplet(d) },
  { id:"o4", label:"Les références cadastrales",
    test:(d) => (d?.bien?.cadastre || []).some(p => txt(p?.section) && txt(p?.numero)) },
  { id:"o5", label:"Les surfaces (emprise au sol / surface de plancher, existant vs créé)",
    test:(d) => !urbaSurfacesConcernees(d) || urbaSurfacesRemplies(d) },
  { id:"o6", label:"La date maximum de dépôt et sa justification",
    test:(d) => txt(d?.identification?.date_max_depot) && txt(d?.identification?.origine_contrainte) },
];

/* ============ Dossier vide ============ */

const txt = (v) => String(v ?? "").trim();

// Les quatre vues relevées sur place. Mêmes identifiants que les photos de
// face (photo_facade_principale…) : une façade = une photo + ses mesures.
export const URBA_VUES_FACADE = [
  { id:"principale", label:"Façade principale" },
  { id:"arriere",    label:"Façade arrière" },
  { id:"pignon_1",   label:"Pignon 1" },
  { id:"pignon_2",   label:"Pignon 2" },
];

// Choix de la colonne « Façade » du bloc 6. « Toiture » pour les fenêtres de
// toit, qui n'ont ni allège ni distance à l'angle mesurables depuis le sol.
export const URBA_FACADES_LIGNE = [...URBA_VUES_FACADE.map(v => v.label), "Toiture"];

// Mesures d'une façade, relevées par l'équipe terrain. Façade en MÈTRES
// (c'est l'unité d'un relevé au télémètre), menuiseries en centimètres.
export const URBA_MESURES_FACADE = [
  { id:"largeur",         label:"Largeur de la façade (m)",               placeholder:"9,50" },
  { id:"hauteur_egout",   label:"Hauteur à l'égout (m)",                  placeholder:"6,20", aide:"Du sol au bas du toit (gouttière)" },
  { id:"hauteur_faitage", label:"Hauteur au faîtage (m)",                 placeholder:"9,10", aide:"Du sol au point le plus haut du toit" },
  { id:"niveaux",         label:"Nombre de niveaux visibles",             placeholder:"R+1 + combles" },
  { id:"materiau",        label:"Matériau et couleur de la façade",       placeholder:"enduit gratté ton pierre" },
  { id:"couverture",      label:"Couverture (matériau et teinte)",        placeholder:"ardoise naturelle" },
];

export const urbaVueFacadeVide = () => ({
  largeur:"", hauteur_egout:"", hauteur_faitage:"", niveaux:"", materiau:"", couverture:"",
  sans_objet:false, motif:"",          // pignon mitoyen : sans objet, mais justifié
});

// Ce qui manque sur une vue de façade. « Sans objet » vaut seulement s'il est
// justifié — sinon c'est un oubli déguisé, comme pour les photos.
export function urbaVueFacadeManques(v = {}) {
  if (v.sans_objet) return txt(v.motif) ? [] : ["motif"];
  return URBA_MESURES_FACADE.map(m => m.id).filter(k => !txt(v[k]));
}

// Vues indexées par leur libellé en minuscules — c'est ce que la colonne
// « Façade » du bloc 6 contient — pour le schéma et l'impression.
export const urbaVuesParNom = (d) =>
  Object.fromEntries(URBA_VUES_FACADE.map(v => [v.label.toLowerCase(), d?.facade?.vues?.[v.id] || urbaVueFacadeVide()]));

export const urbaLigneFacadeVide = (n = 1) => ({
  id: "l" + n + "_" + Math.random().toString(36).slice(2, 7),
  facade:"", niveau:"", piece:"", existant:"", projete:"",
  // Cotes de l'ouverture EXISTANTE (baie dans le mur) et de la menuiserie
  // NEUVE. Quand l'ouverture est plus grande, il faut dire ce qui comble la
  // différence : c'est un changement d'aspect que la mairie instruit.
  ouv_largeur:"", ouv_hauteur:"",
  largeur:"", hauteur:"", comblement:"",
  materiau:"", couleur:"", type_ouverture:"", modele:"",
  position:"",                     // facultatif : rang sur la façade, 1 = la plus à gauche (schéma)
  // Placement réel sur la façade, en cm : du sol fini au bas de l'ouverture,
  // et de l'angle gauche de la façade (vue de face) au bord gauche de
  // l'ouverture. Ce sont elles qui permettent de dessiner la façade projetée.
  allege:"", distance_angle:"",
  visuels:[],                      // photo de la référence ou fiche produit (souvent prise sur le devis)
});

export const urbaLogementVide = (n = 1) => ({
  id: "g" + n + "_" + Math.random().toString(36).slice(2, 7),
  numero:"", niveau:"", typologie:"", surface_habitable:"", surface_plancher:"",
});

export const urbaBatimentVide = (nom = "Bâtiment principal") => ({
  id: "b_" + Math.random().toString(36).slice(2, 7),
  nom,
  emprise_existant:"", emprise_cree:"",
  plancher_existant:"", plancher_cree:"",
  taxable_existant:"", taxable_cree:"",
  niveaux_existant:"", niveaux_cree:"",
});

export function urbaDossierVide(base = {}) {
  return {
    identification: {
      reference: base.reference || "",
      entite: base.entite || "Profero Invest",
      commercial: base.commercial || "",
      date_demande: base.date_demande || "",
      date_max_depot: base.date_max_depot || "",
      origine_contrainte: "",
      origine_autre: "",
      date_notaire: "",
      date_travaux: "",
      deja_proprietaire: "",           // 'Oui' | 'Non'
      // Rattachement au stock de biens et au CRM. Les colonnes et leurs clés
      // étrangères existaient en base depuis la création de la table, mais
      // l'interface ne les remplissait jamais : une FDU flottait, sans lien
      // avec le bien qu'elle concerne.
      bien_id: base.bien_id || null,
      client_id: base.client_id || null,
    },
    demandeur: {
      type: "societe",                 // 'societe' (existante) | 'a_creer'
      societe: { denomination:"", forme:"", siret:"", adresse_siege:"", representant:"", qualite:"", telephone:"", email:"" },
      futur:   { nom:"", naissance_date:"", naissance_lieu:"", adresse:"", telephone:"", email:"", date_immatriculation:"", depot_particulier:"" },
      architecte_alerte: false,        // le point de vigilance a été remonté au client
    },
    bien: {
      adresse: base.adresse || "", code_postal: base.code_postal || "", commune: base.commune || "",
      cadastre: [{ id:"p1", section:"", numero:"", surface:"" }],
      zone_plu:"", abf:"À vérifier",
      copro:"", copro_parties_communes:false,
      occupation:"", servitudes:"", assainissement:"",
      contact_nom:"", contact_tel:"",
      facade_non_visible:false,
    },
    nature: { natures:[], autre_precision:"", autorisation:"À trancher", pc_maison_individuelle:false },
    division: {
      nb_avant:"", nb_apres:"", logements:[urbaLogementVide(1)],
      exploitation:"", compteurs:{ eau:"", elec:"", gaz:"" }, acces:"", acces_precision:"",
    },
    facade: {
      lignes:[urbaLigneFacadeVide(1)],
      vues:Object.fromEntries(URBA_VUES_FACADE.map(v => [v.id, urbaVueFacadeVide()])),
      vitrage:"", petits_bois:"", volets:"", velux_precisions:"", cotes_positionnement:"",
    },
    surfaces: { batiments:[urbaBatimentVide()] },
    stationnement: {
      possible:"", nb_places:"", emplacement:"", couvertes:"", non_couvertes:"",
      derogation:"", derogation_justification:"", local_velo:"", local_poubelles:"",
    },
    complement: "",
    pieces: {},                        // { [pieceId]: { statut, responsable, lien, commentaire, fichiers:[] } }
    todo: {},                          // { [itemId]: true }
    validation: {
      commercial_nom: base.commercial || "", commercial_date:"", commercial_visa:"",
      reception_nom:"", reception_date:"", reception_visa:"", notes:"",
    },
    suivi: {
      date_depot:"", recepisse_lien:"",
      date_pieces_mairie:"", date_reponse_pieces:"",
      date_decision:"", decision:"",
      date_affichage:"", agenda_pose:false, client_informe:false,
    },
  };
}

/* ============ Lecture du dossier ============ */

export const urbaNaturesSet = (d) => new Set((d?.nature?.natures) || []);

export const urbaFacadeConcernee = (d) => {
  const s = urbaNaturesSet(d);
  return URBA_NATURES_FACADE.some(n => s.has(n));
};

export const urbaSurfacesConcernees = (d) => {
  const s = urbaNaturesSet(d);
  return s.has("division") || s.has("extension") || s.has("destination");
};

export const urbaDivisionConcernee = (d) => urbaNaturesSet(d).has("division");

export const urbaStationnementConcerne = (d) => urbaNaturesSet(d).has("stationnement");

export const urbaEstABF = (d) => d?.bien?.abf === "Oui";

export const urbaSocieteExistante = (d) => (d?.demandeur?.type || "societe") === "societe";

// Personne morale : société existante, ou société à créer dont le dépôt n'est
// pas fait au nom du particulier.
export const urbaPersonneMorale = (d) =>
  urbaSocieteExistante(d) || d?.demandeur?.futur?.depot_particulier !== "Oui";

// Lignes du bloc 6 réellement renseignées (une ligne vide ne compte pas).
export const urbaLignesFacade = (d) =>
  (d?.facade?.lignes || []).filter(l =>
    txt(l?.facade) || txt(l?.existant) || txt(l?.projete) || txt(l?.largeur) || txt(l?.hauteur)
    || txt(l?.ouv_largeur) || txt(l?.ouv_hauteur) || (Array.isArray(l?.visuels) && l.visuels.length > 0)
  );

const LIGNE_FACADE_CHAMPS = ["facade", "niveau", "existant", "projete", "ouv_largeur", "ouv_hauteur",
  "largeur", "hauteur", "materiau", "couleur", "type_ouverture", "modele"];

// L'ouverture existante dépasse la menuiserie neuve (en largeur OU en
// hauteur) : il faut dire ce qui comble la différence. Tant qu'une des quatre
// cotes manque, on ne peut pas trancher — et ce sont alors les cotes qui sont
// signalées manquantes, pas le comblement.
export function urbaComblementRequis(l = {}) {
  const v = [l.ouv_largeur, l.ouv_hauteur, l.largeur, l.hauteur].map(x => txt(x));
  if (v.some(x => x === "")) return false;
  return num(l.ouv_largeur) > num(l.largeur) || num(l.ouv_hauteur) > num(l.hauteur);
}

// Fenêtre de toit : allège et distance à l'angle n'ont pas de sens.
export const urbaLigneEnToiture = (l = {}) =>
  txt(l.facade).toLowerCase() === "toiture" || txt(l.type_ouverture) === "Fenêtre de toit";

export const urbaLigneFacadeManques = (l = {}) => {
  const m = LIGNE_FACADE_CHAMPS.filter(k => !txt(l[k]));
  if (!urbaLigneEnToiture(l)) {
    if (!txt(l.allege)) m.push("allege");
    if (!txt(l.distance_angle)) m.push("distance_angle");
  }
  if (urbaComblementRequis(l) && !txt(l.comblement)) m.push("comblement");
  if (!(Array.isArray(l.visuels) && l.visuels.length > 0)) m.push("visuels");
  return m;
};

// Libellés lisibles des cases du bloc 6, pour dire QUOI manque sur quelle ligne.
export const URBA_LIGNE_FACADE_LIBELLES = {
  facade:"façade", niveau:"niveau", existant:"existant", projete:"projeté",
  ouv_largeur:"largeur de l'ouverture existante", ouv_hauteur:"hauteur de l'ouverture existante",
  largeur:"largeur de la menuiserie neuve", hauteur:"hauteur de la menuiserie neuve",
  comblement:"ce qui comble la différence", materiau:"matériau", couleur:"couleur / RAL",
  type_ouverture:"type d'ouverture", modele:"modèle / réf. fournisseur", visuels:"visuel du modèle",
  allege:"hauteur d'allège", distance_angle:"distance à l'angle de la façade",
};

export const urbaLignesFacadeCompletes = (d) => {
  const lignes = urbaLignesFacade(d);
  return lignes.length > 0 && lignes.every(l => urbaLigneFacadeManques(l).length === 0);
};

export function urbaDemandeurComplet(d) {
  if (urbaSocieteExistante(d)) {
    const s = d?.demandeur?.societe || {};
    const siret = txt(s.siret).replace(/\s/g, "");
    return Boolean(txt(s.denomination) && txt(s.forme) && siret.length === 14
      && txt(s.adresse_siege) && txt(s.representant) && txt(s.qualite)
      && (txt(s.telephone) || txt(s.email)));
  }
  const f = d?.demandeur?.futur || {};
  return Boolean(txt(f.nom) && txt(f.naissance_date) && txt(f.naissance_lieu)
    && txt(f.adresse) && (txt(f.telephone) || txt(f.email)));
}

export const urbaSurfacesRemplies = (d) =>
  (d?.surfaces?.batiments || []).some(b =>
    txt(b?.emprise_existant) !== "" && txt(b?.plancher_existant) !== ""
    && (txt(b?.emprise_cree) !== "" || txt(b?.plancher_cree) !== "")
  );

// Surface de plancher totale après travaux, tous bâtiments confondus. Sert au
// seuil des 150 m² qui déclenche l'architecte pour une personne physique.
export const urbaSurfacePlancherTotale = (d) =>
  (d?.surfaces?.batiments || []).reduce((s, b) =>
    s + num(b?.plancher_existant) + num(b?.plancher_cree), 0);

const num = (v) => {
  const n = parseFloat(String(v ?? "").replace(",", ".").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

export const urbaTotal = (existant, cree) => {
  if (txt(existant) === "" && txt(cree) === "") return "";
  const t = num(existant) + num(cree);
  return Number.isInteger(t) ? String(t) : t.toFixed(2).replace(".", ",");
};

/* ============ Architecte obligatoire ============ */

// Personne morale : architecte obligatoire pour tout PC, sans seuil de surface.
// Personne physique : exemption jusqu'à 150 m² de surface de plancher.
// Ce n'est pas un détail administratif — ça change le budget ET le délai, donc
// ça doit être su avant de promettre une date.
export function urbaArchitecte(d) {
  const pc = (d?.nature?.autorisation || "") === "PC";
  if (!pc) {
    return { obligatoire:false, motif:"", incertain:(d?.nature?.autorisation || "") === "À trancher" };
  }
  if (urbaPersonneMorale(d)) {
    return {
      obligatoire:true,
      motif:"Le demandeur est une personne morale (SCI, SAS…) : le recours à un architecte est obligatoire pour tout permis de construire, sans seuil de surface.",
      incertain:false,
    };
  }
  const sp = urbaSurfacePlancherTotale(d);
  if (sp > 150) {
    return {
      obligatoire:true,
      motif:"Personne physique au-delà de 150 m² de surface de plancher (" + sp.toFixed(0) + " m² après travaux) : l'exemption ne joue plus.",
      incertain:false,
    };
  }
  return {
    obligatoire:false,
    motif:"Personne physique sous 150 m² de surface de plancher : exemption applicable.",
    incertain:sp === 0,
  };
}

/* ============ Pièces attendues ============ */

export function urbaContexte(d) {
  return {
    natures: urbaNaturesSet(d),
    facade: urbaFacadeConcernee(d),
    facadeNonVisible: Boolean(d?.bien?.facade_non_visible),
    abf: urbaEstABF(d),
    dejaProprietaire: (d?.identification?.deja_proprietaire || "") === "Oui",
    societeExistante: urbaSocieteExistante(d),
    copro: (d?.bien?.copro || "") === "Oui",
    coproPartiesCommunes: (d?.bien?.copro || "") === "Oui" && Boolean(d?.bien?.copro_parties_communes),
    autorisation: d?.nature?.autorisation || "",
  };
}

// Pièces attendues pour ce dossier, avec leur état.
export function urbaExigences(d) {
  const ctx = urbaContexte(d);
  return URBA_PIECES.map(p => {
    const etat = d?.pieces?.[p.id] || {};
    const requis = p.requis(ctx);
    const statut = etat.statut || "a_produire";
    const acquise = p.terrain ? urbaPieceTerrainFournie(etat) : urbaPieceStatut(statut).acquise;
    return {
      ...p,
      requis,
      statut,
      acquise,
      responsable: etat.responsable || "",
      lien: etat.lien || "",
      commentaire: etat.commentaire || "",
      // Les pièces jointes DOIVENT figurer ici. Cette fonction reconstruit
      // chaque pièce champ par champ : tout champ oublié est silencieusement
      // supprimé de ce que voit l'interface, alors qu'il est bien enregistré en
      // base. C'est ce qui faisait « le fichier ne se joint pas » — il était
      // téléversé et persisté, mais l'écran lisait un champ absent.
      fichiers: Array.isArray(etat.fichiers) ? etat.fichiers : [],
      manquante: requis && !acquise,
    };
  });
}

export const urbaPiecesManquantes = (d) => urbaExigences(d).filter(p => p.manquante);

// Lignes de la grille § 3 qui concernent ce dossier.
export const urbaGrilleActive = (d) => {
  const s = urbaNaturesSet(d);
  return URBA_GRILLE.filter(g => s.has(g.nature));
};

/* ============ Complétude — la règle d'or ============ */

// Une FDU incomplète n'est pas prise en charge et repart au commercial. Cette
// fonction est ce qui donne un sens vérifiable à cette phrase : elle liste
// champ par champ ce qui manque, bloc par bloc, en ne réclamant que les blocs
// que la nature de la demande rend applicables.
export function urbaChampsRequis(d) {
  const L = [];
  const add = (bloc, label, ok) => L.push({ bloc, label, ok:Boolean(ok) });

  const id = d?.identification || {};
  add("1", "N° de dossier / référence chantier", txt(id.reference));
  add("1", "Entité concernée", txt(id.entite));
  add("1", "Commercial demandeur", txt(id.commercial));
  add("1", "Date de la demande", txt(id.date_demande));
  add("1", "Date maximum de dépôt", txt(id.date_max_depot));
  add("1", "Origine de la contrainte de date", txt(id.origine_contrainte)
    && (id.origine_contrainte !== "Autre" || txt(id.origine_autre)));
  add("1", "Date prévisionnelle de démarrage des travaux", txt(id.date_travaux));
  add("1", "Le client est-il déjà propriétaire ?", txt(id.deja_proprietaire));

  add("2", urbaSocieteExistante(d)
        ? "Société : dénomination, forme, SIRET à 14 chiffres, siège, représentant, contact"
        : "Futur dirigeant : état civil complet, adresse, contact",
      urbaDemandeurComplet(d));

  const b = d?.bien || {};
  add("3", "Adresse complète du bien", txt(b.adresse) && txt(b.commune));
  add("3", "Références cadastrales (section + numéro)",
    (b.cadastre || []).some(p => txt(p?.section) && txt(p?.numero)));
  add("3", "Périmètre ABF tranché (Oui / Non)", b.abf === "Oui" || b.abf === "Non");
  add("3", "Bien en copropriété ?", txt(b.copro));
  add("3", "Bien occupé ou vacant", txt(b.occupation));
  add("3", "Assainissement", txt(b.assainissement));
  add("3", "Contact sur place (photos / mesures)", txt(b.contact_nom) && txt(b.contact_tel));

  const nat = d?.nature || {};
  add("4", "Nature de la demande (au moins une case)", (nat.natures || []).length > 0);
  if ((nat.natures || []).includes("autre")) {
    add("4", "Précision « Autre »", txt(nat.autre_precision));
  }

  if (urbaDivisionConcernee(d)) {
    const dv = d?.division || {};
    add("5", "Nombre de logements avant / après", txt(dv.nb_avant) && txt(dv.nb_apres));
    add("5", "Détail par logement (niveau, typologie, surfaces)",
      (dv.logements || []).some(g => txt(g?.niveau) && txt(g?.typologie) && txt(g?.surface_habitable)));
    add("5", "Type d'exploitation visé", txt(dv.exploitation));
    add("5", "Accès aux logements", txt(dv.acces));
  }

  if (urbaFacadeConcernee(d)) {
    const lignes = urbaLignesFacade(d);
    add("6", "Tableau façade / toiture : au moins une ligne", lignes.length > 0);
    add("6", "Tableau façade / toiture : aucune case vide", lignes.length > 0 && urbaLignesFacadeCompletes(d));
    lignes.forEach((l, i) => {
      const m = urbaLigneFacadeManques(l);
      if (m.length) add("6", `Menuiserie n°${(d.facade.lignes || []).indexOf(l) + 1} : ${m.map(k => URBA_LIGNE_FACADE_LIBELLES[k] || k).join(", ")}`, false);
    });
    // Mesures des quatre façades : sans elles, pas de plan de façade projeté.
    URBA_VUES_FACADE.forEach(v => {
      const m = urbaVueFacadeManques(d?.facade?.vues?.[v.id]);
      if (m.length) add("6", m[0] === "motif"
        ? `${v.label} : « Sans objet » à justifier`
        : `${v.label} : ${m.map(k => (URBA_MESURES_FACADE.find(x => x.id === k)?.label || k).replace(/ \(m\)$/, "").toLowerCase()).join(", ")}`, false);
    });
    if (urbaNaturesSet(d).has("velux")) {
      add("6", "Velux : versant, dimensions, modèle", txt(d?.facade?.velux_precisions));
    }
    if (urbaNaturesSet(d).has("ouverture")) {
      add("6", "Création : cotes de positionnement (nu du mur, allège)", txt(d?.facade?.cotes_positionnement));
    }
    add("6", "Vitrage, petits bois, volets", txt(d?.facade?.vitrage) && txt(d?.facade?.volets));
  }

  if (urbaSurfacesConcernees(d)) {
    add("7", "Surfaces : emprise au sol et surface de plancher (existant + créé)", urbaSurfacesRemplies(d));
  }

  if (urbaStationnementConcerne(d)) {
    const st = d?.stationnement || {};
    add("8", "Stationnement possible sur la parcelle ?", txt(st.possible));
    if (st.possible === "Oui") {
      add("8", "Nombre de places + emplacement reporté sur le plan de masse", txt(st.nb_places) && txt(st.emplacement));
    }
    if (st.possible === "Non") {
      add("8", "Dérogation à formuler + justification", txt(st.derogation)
        && (st.derogation !== "Oui" || txt(st.derogation_justification)));
    }
  }

  add("9", "Informations complémentaires (champ libre obligatoire)", txt(d?.complement));

  // Pièces terrain : elles bloquent la transmission, contrairement aux pièces
  // produites par le pôle urbanisme (plans projetés, notice, cadastre).
  urbaExigences(d).filter(p => p.terrain && p.requis).forEach(p => {
    add("Pièces terrain", p.label + (p.statut === "sans_objet" && !p.acquise ? " (« Sans objet » à justifier en commentaire)" : ""), p.acquise);
  });

  add("10", "Visa du commercial (fiche complète et vérifiée)",
    txt(d?.validation?.commercial_nom) && txt(d?.validation?.commercial_date) && txt(d?.validation?.commercial_visa));

  return L;
}

export function urbaCompletude(d) {
  const champs = urbaChampsRequis(d);
  const manquants = champs.filter(c => !c.ok);
  // Les pièces terrain manquantes sont déjà dans `manquants` (elles bloquent la
  // transmission) : on ne les recompte pas ici, `pieces` ne garde que celles
  // que le pôle urbanisme produit et qui ne bloquent que le dépôt.
  const pieces = urbaPiecesManquantes(d).filter(p => !p.terrain);
  const total = champs.length;
  const ok = total - manquants.length;
  return {
    champs,
    manquants,
    pieces,
    total,
    ok,
    pct: total ? Math.round((ok / total) * 100) : 0,
    // La FDU part dès que les INFORMATIONS sont complètes. Les pièces ne
    // bloquent PAS : c'est le pôle urbanisme qui les produit — plans, notice,
    // insertion — et exiger du commercial qu'il les fournisse avant de
    // transmettre inversait la responsabilité et retardait chaque dossier.
    //
    // Elles restent suivies et affichées : `pieces` sert au pilotage du dossier
    // APRÈS transmission, et à la checklist avant dépôt en mairie. Ce sont deux
    // jalons distincts, et seul le second exige les pièces.
    transmissible: manquants.length === 0,
    // Prêt à DÉPOSER en mairie : là, les pièces comptent.
    deposable: manquants.length === 0 && pieces.length === 0,
  };
}

/* ============ Dates ============ */

const parseISO = (s) => {
  if (!s) return null;
  const d = new Date(String(s).slice(0, 10) + "T12:00:00");
  return Number.isNaN(d.getTime()) ? null : d;
};

export const urbaISO = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "");

// Jours ouvrés : n peut être négatif pour remonter dans le temps (c'est ce que
// fait le rétroplanning depuis la date maximum de dépôt).
export function urbaJoursOuvres(date, n) {
  const d = parseISO(date) || (date instanceof Date ? new Date(date) : null);
  if (!d) return null;
  const pas = n < 0 ? -1 : 1;
  let restant = Math.abs(n);
  const out = new Date(d);
  while (restant > 0) {
    out.setDate(out.getDate() + pas);
    const j = out.getDay();
    if (j !== 0 && j !== 6) restant--;
  }
  return out;
}

export function urbaAjouterMois(date, n) {
  const d = parseISO(date) || (date instanceof Date ? new Date(date) : null);
  if (!d) return null;
  const out = new Date(d);
  const jour = out.getDate();
  out.setMonth(out.getMonth() + n);
  // 31 janvier + 1 mois = 28/29 février, et pas le 2 ou 3 mars.
  if (out.getDate() < jour) out.setDate(0);
  return out;
}

export const urbaFmtDate = (d) => {
  const x = d instanceof Date ? d : parseISO(d);
  return x ? x.toLocaleDateString("fr-FR", { day:"2-digit", month:"2-digit", year:"numeric" }) : "—";
};

export const urbaJoursRestants = (date) => {
  const x = parseISO(date);
  if (!x) return null;
  const now = new Date(); now.setHours(12, 0, 0, 0);
  return Math.round((x - now) / 86400000);
};

/* ============ Rétroplanning ============ */

// Délai d'instruction applicable, en mois.
export function urbaDelaiInstruction(d) {
  const abf = urbaEstABF(d);
  const a = d?.nature?.autorisation || "";
  if (a === "DP") return { mois: abf ? 2 : 1, libelle:"Instruction déclaration préalable" };
  if (a === "PC") {
    if (d?.nature?.pc_maison_individuelle) return { mois: abf ? 3 : 2, libelle:"Instruction PC maison individuelle" };
    return { mois: abf ? 4 : 3, libelle:"Instruction PC autres cas" };
  }
  // Autorisation non tranchée : on annonce le cas le plus long, jamais le plus
  // court — un commercial qui lit cet écran ne doit pas repartir avec une date
  // optimiste qu'il faudra démentir.
  return { mois: abf ? 4 : 3, libelle:"Autorisation à trancher — hypothèse la plus longue" };
}

export function urbaDelaiPreparation(d) {
  const abf = urbaEstABF(d);
  const lourd = (d?.nature?.autorisation || "") === "PC" || urbaDivisionConcernee(d);
  const base = lourd ? 20 : 10;
  return { ouvres: base + (abf ? 5 : 0), lourd };
}

// Le rétroplanning complet. C'est l'outil à montrer au client : il part de la
// date maximum de dépôt (ou du dépôt réel s'il a eu lieu) et va jusqu'au
// démarrage de chantier purgé de tout recours.
export function urbaRetroplanning(d) {
  const id = d?.identification || {};
  const suivi = d?.suivi || {};
  const abf = urbaEstABF(d);
  const prep = urbaDelaiPreparation(d);
  const instr = urbaDelaiInstruction(d);

  const dateMaxDepot = id.date_max_depot || "";
  // Une demande de pièces complémentaires relance l'instruction à zéro : le
  // point de départ devient la date de réponse à la mairie.
  const departInstruction = suivi.date_reponse_pieces || suivi.date_depot || dateMaxDepot || "";

  const lancementInterne = dateMaxDepot ? urbaJoursOuvres(dateMaxDepot, -prep.ouvres) : null;
  const finInstruction   = departInstruction ? urbaAjouterMois(departInstruction, instr.mois) : null;
  const finRecours       = finInstruction ? urbaAjouterMois(finInstruction, 2) : null;
  const finRetrait       = finInstruction ? urbaAjouterMois(finInstruction, 3) : null;

  const etapes = [
    { id:"lancement",  label:"Lancer la préparation en interne",
      date:lancementInterne, delai:prep.ouvres + " jours ouvrés" + (abf ? " (dont +5 ABF)" : ""),
      aide:prep.lourd ? "PC ou division" : "DP" },
    { id:"depot",      label:suivi.date_depot ? "Dépôt effectué" : "Dépôt en mairie (au plus tard)",
      date:parseISO(suivi.date_depot || dateMaxDepot), delai:"—",
      aide:suivi.date_depot ? "Récépissé à classer" : (txt(id.origine_contrainte) || "Contrainte à justifier") },
    { id:"instruction", label:"Fin d'instruction",
      date:finInstruction, delai:instr.mois + (instr.mois > 1 ? " mois" : " mois"),
      aide:instr.libelle + (suivi.date_reponse_pieces ? " — relancée après pièces complémentaires" : "") },
    { id:"recours",    label:"Purge du recours des tiers",
      date:finRecours, delai:"2 mois après affichage", aide:"Affichage sur le terrain dès obtention" },
    { id:"retrait",    label:"Fin du délai de retrait par l'administration",
      date:finRetrait, delai:"3 mois", aide:"Sécurité maximale avant engagement de dépenses" },
  ];

  const alertes = [];
  if (!dateMaxDepot) {
    alertes.push({ level:"danger", label:"Date maximum de dépôt non renseignée : aucun rétroplanning possible." });
  } else if (lancementInterne && !suivi.date_depot) {
    const reste = urbaJoursRestants(urbaISO(lancementInterne));
    if (reste !== null && reste < 0 && URBA_STATUTS_AVANT_DEPOT.includes(d?._statut || "brouillon")) {
      alertes.push({ level:"danger", label:"La préparation devait démarrer le " + urbaFmtDate(lancementInterne) + " : " + Math.abs(reste) + " jour(s) de retard." });
    } else if (reste !== null && reste <= 7) {
      alertes.push({ level:"warning", label:"Préparation à lancer avant le " + urbaFmtDate(lancementInterne) + " (dans " + reste + " jour(s))." });
    }
  }

  if (id.date_travaux && finRecours) {
    const travaux = parseISO(id.date_travaux);
    if (travaux && travaux < finRecours) {
      alertes.push({
        level:"danger",
        label:"Démarrage travaux annoncé le " + urbaFmtDate(travaux) + ", or le recours des tiers n'est purgé que le "
          + urbaFmtDate(finRecours) + ". Date intenable en l'état.",
      });
    }
  }

  if (id.date_notaire && dateMaxDepot) {
    const notaire = parseISO(id.date_notaire);
    const depot = parseISO(dateMaxDepot);
    if (notaire && depot && depot > notaire && (d?.identification?.deja_proprietaire || "") !== "Oui") {
      alertes.push({ level:"warning", label:"Dépôt prévu après la signature notaire : vérifier l'autorisation du propriétaire actuel." });
    }
  }

  if ((d?.nature?.autorisation || "") === "À trancher") {
    alertes.push({ level:"warning", label:"Régime d'autorisation non tranché : les délais affichés retiennent l'hypothèse la plus longue." });
  }

  const arch = urbaArchitecte(d);
  if (arch.obligatoire && !d?.demandeur?.architecte_alerte) {
    alertes.push({ level:"warning", label:"Architecte obligatoire — le point n'a pas encore été remonté au client (budget et délai impactés)." });
  }

  return {
    abf, prep, instr, etapes, alertes,
    lancementInterne, finInstruction, finRecours, finRetrait,
    // Ce que le commercial peut promettre, en mois depuis le dépôt.
    moisJusquauChantier: instr.mois + 2,
  };
}

/* ============ Notification de transmission ============ */

// Boîte du pôle urbanisme. C'est elle qui reçoit les FDU transmises.
export const URBA_MAIL_POLE = "contact@groupe-profero.com";

// Envoie la notification de transmission au pôle urbanisme.
//
// Canal : /api/send-email (Resend), celui de TOUS les envois périodiques et
// automatiques du projet. Pas l'Edge Function send-mission-email du CRM : elle
// exige un actionId, car elle notifie une action de mission précise qu'elle
// relit en base. Une FDU transmise n'est pas une action de mission.
//
// Ne jette JAMAIS : la transmission d'un dossier ne doit pas échouer parce
// qu'un e-mail n'est pas parti. On renvoie l'issue, à charge de l'appelant de
// l'afficher — un envoi silencieusement perdu serait pire que pas d'envoi.
export async function urbaNotifierTransmission({ dossier, donnees, completude, auteur }) {
  const id = donnees?.identification || {};
  const b = donnees?.bien || {};
  const nat = donnees?.nature || {};
  const reference = id.reference || dossier?.reference || "sans référence";
  const adresse = [b.adresse, b.code_postal, b.commune].filter(Boolean).join(", ");
  const lien = `${typeof window !== "undefined" ? window.location.origin : ""}/?invest_urbanisme=${dossier?.id || ""}`;

  const ech = (v) => String(v ?? "").replace(/[&<>"']/g,
    c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));

  const pieces = completude?.pieces || [];
  const ligne = (k, v) => `<tr><th style="text-align:left;padding:6px 10px;background:#f7f8fa;`
    + `border-bottom:1px solid #dcdfe6;font-weight:600;color:#535d70;width:38%">${ech(k)}</th>`
    + `<td style="padding:6px 10px;border-bottom:1px solid #dcdfe6">${ech(v || "—")}</td></tr>`;

  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:620px;margin:0 auto;color:#1a1f2e">
    <div style="border-bottom:3px solid #1a1f2e;padding-bottom:12px;margin-bottom:4px">
      <div style="font-size:10px;letter-spacing:2px;text-transform:uppercase;color:#8b93a3;font-weight:700">Groupe Profero · Urbanisme</div>
      <div style="font-size:20px;font-weight:800;margin-top:5px">Nouvelle FDU transmise</div>
    </div>
    <div style="height:3px;width:70px;background:#c9a14f;margin-bottom:16px"></div>
    <p style="margin:0 0 14px;font-size:14px">
      <strong>${ech(reference)}</strong> vient d'être transmise au pôle urbanisme
      par ${ech(auteur || "un commercial")}.
    </p>
    <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:16px">
      ${ligne("Référence", reference)}
      ${ligne("Entité", id.entite)}
      ${ligne("Commercial", id.commercial)}
      ${ligne("Adresse", adresse)}
      ${ligne("Nature", (nat.natures || []).join(", "))}
      ${ligne("Autorisation", nat.autorisation || "À trancher")}
      ${ligne("Secteur ABF", b.abf || "À vérifier")}
      ${ligne("Date maximum de dépôt", id.date_max_depot || "non fixée")}
      ${ligne("Complétude des informations", (completude?.pct ?? 0) + " %")}
    </table>
    ${pieces.length ? `<div style="border-left:3px solid #c9a14f;background:#fdfbf6;padding:10px 12px;margin-bottom:16px;font-size:13px">
      <strong>${pieces.length} pièce(s) à produire</strong> par le pôle avant dépôt :<br>
      ${pieces.map(p => ech(p.label)).join("<br>")}
    </div>` : `<div style="border-left:3px solid #2f6b4a;background:#f2f7f4;padding:10px 12px;margin-bottom:16px;font-size:13px">
      Toutes les pièces sont déjà au dossier.
    </div>`}
    <div style="margin:18px 0">
      <a href="${ech(lien)}" style="background:#1a1f2e;color:#fff;text-decoration:none;
        padding:11px 22px;font-weight:700;font-size:13px;display:inline-block">Ouvrir la FDU →</a>
    </div>
    <p style="margin:16px 0 0;padding-top:12px;border-top:1px solid #dcdfe6;font-size:11px;color:#8b93a3">
      Envoi automatique à la transmission. Les pièces jointes ne conditionnent pas
      la transmission : elles sont produites par le pôle urbanisme.
    </p>
  </div>`;

  const texte = [
    `${reference} vient d'être transmise au pôle urbanisme par ${auteur || "un commercial"}.`,
    "", `Adresse : ${adresse || "non renseignée"}`,
    `Autorisation : ${nat.autorisation || "à trancher"}`,
    `Date maximum de dépôt : ${id.date_max_depot || "non fixée"}`,
    `Pièces à produire : ${pieces.length}`,
    "", lien,
  ].join("\n");

  try {
    const resp = await envoyerEmailApi({
      to: URBA_MAIL_POLE,
      subject: `[Urbanisme] FDU transmise — ${reference}`,
      html, text: texte,
    }, { source: "urbanisme" });
    const corps = await resp.json().catch(() => ({}));
    if (!resp.ok || corps?.error) {
      return { ok:false, message: corps?.error || `Erreur ${resp.status}` };
    }
    return { ok:true, message:`Pôle urbanisme notifié (${URBA_MAIL_POLE}).` };
  } catch (e) {
    return { ok:false, message: e?.message || "Réseau indisponible" };
  }
}

/* ============ Pièces jointes ============ */
//
// Les fichiers vont dans le bucket PRIVÉ invest-documents, déjà utilisé par les
// états des lieux, le CRM et la Structuration, sous le préfixe
// urbanisme/<dossierId>/. On stocke des CHEMINS dans le JSONB, jamais les
// fichiers eux-mêmes : un plan de façade en base64 pèserait plusieurs Mo par
// ligne, et le Storage est fait pour ça.
//
// Le bucket étant privé, les URLs sont resignées à chaque impression — un lien
// qui fuite expire. Même modèle que les photos d'états des lieux.

export const URBA_BUCKET = "invest-documents";

// Types acceptés. On refuse le reste plutôt que de laisser le pôle urbanisme
// découvrir à l'ouverture qu'une pièce est illisible.
const URBA_TYPES_ACCEPTES = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/i;
const URBA_TAILLE_MAX = 15 * 1024 * 1024;   // 15 Mo : un plan scanné en A3 y tient

export function urbaFichierAcceptable(file) {
  if (!file) return "Fichier illisible.";
  if (!URBA_TYPES_ACCEPTES.test(file.type || "")) {
    return "Format refusé : seules les images (JPG, PNG, WEBP, HEIC) et les PDF sont acceptés.";
  }
  if (file.size > URBA_TAILLE_MAX) {
    return `Fichier trop lourd (${Math.round(file.size / 1048576)} Mo). Maximum 15 Mo.`;
  }
  return null;
}

export function urbaEstImage(f) {
  return /^image\//i.test(f?.type || "") || /\.(jpe?g|png|webp|heic|heif)$/i.test(f?.nom || "");
}

// Téléverse un fichier et renvoie son descripteur, à ranger dans
// donnees.pieces[pieceId].fichiers.
//
// Les images sont recompressées à 1600 px — assez pour qu'un plan reste lisible
// à l'impression, sans transporter 8 Mo de photo de téléphone. Les PDF partent
// tels quels : les recompresser abîmerait un plan vectoriel.
export async function urbaTeleverserFichier(dossierId, pieceId, file) {
  const refus = urbaFichierAcceptable(file);
  if (refus) throw new Error(refus);

  let corps = file;
  let type = file.type;
  if (/^image\//i.test(file.type)) {
    try {
      const { recompresser, fichierVersDataUrl } = await import("./edlStore.js");
      corps = await recompresser(await fichierVersDataUrl(file), 1600, 0.82, "blob");
      type = "image/jpeg";
    } catch (e) {
      // Recompression impossible (HEIC non décodable par le navigateur) :
      // on envoie l'original plutôt que de refuser la pièce.
      console.warn("[urbanisme] recompression ignorée:", e?.message || e);
    }
  }

  const propre = String(file.name || "piece")
    .replace(/[^\w.\-]+/g, "_").slice(-80);
  const chemin = `urbanisme/${dossierId}/${pieceId}_${Date.now()}_${propre}`;

  const { error } = await supabase.storage.from(URBA_BUCKET)
    .upload(chemin, corps, { upsert:false, contentType:type });
  if (error) throw new Error("Envoi impossible : " + error.message);

  return { path:chemin, nom:file.name || propre, type, taille:corps.size ?? file.size,
           ajoute_le:new Date().toISOString() };
}

export async function urbaSupprimerFichier(chemin) {
  const { error } = await supabase.storage.from(URBA_BUCKET).remove([chemin]);
  if (error) throw new Error("Suppression impossible : " + error.message);
}

// Signe tous les fichiers d'un dossier. 2 h de validité : le temps de consulter
// et d'imprimer, pas plus.
export async function urbaSignerFichiers(donnees) {
  const chemins = [];
  for (const piece of Object.values(donnees?.pieces || {})) {
    for (const f of (piece?.fichiers || [])) if (f?.path) chemins.push(f.path);
  }
  for (const l of (donnees?.facade?.lignes || [])) {
    for (const f of (l?.visuels || [])) if (f?.path) chemins.push(f.path);
  }
  if (!chemins.length) return {};
  const { data, error } = await supabase.storage.from(URBA_BUCKET)
    .createSignedUrls(chemins, 7200);
  if (error) { console.warn("[urbanisme] signature des pièces:", error.message); return {}; }
  const map = {};
  (data || []).forEach(r => { if (r?.path && r?.signedUrl) map[r.path] = r.signedUrl; });
  return map;
}

/* ============ Supabase ============ */

const COLONNES_LISTE = [
  "id", "reference", "entite", "commercial", "adresse", "code_postal", "commune",
  "statut", "natures", "autorisation", "abf",
  "date_demande", "date_max_depot", "date_depot", "date_fin_instruction",
  "completude", "nb_menuiseries", "nb_pieces_manquantes",
  "bien_id", "client_id", "auteur", "transmis_le", "created_at", "updated_at",
].join(",");

export async function listerDossiers() {
  const { data, error } = await supabase
    .from(URBA_TABLE)
    .select(COLONNES_LISTE)
    .order("updated_at", { ascending:false });
  if (error) throw error;
  return data || [];
}

export async function chargerDossier(id) {
  const { data, error } = await supabase.from(URBA_TABLE).select("*").eq("id", id).single();
  if (error) throw error;
  return data;
}

export async function creerDossier(row) {
  const { data, error } = await supabase.from(URBA_TABLE).insert(row).select().single();
  if (error) throw error;
  return data;
}

export async function majDossier(id, patch) {
  const { error } = await supabase.from(URBA_TABLE).update(patch).eq("id", id);
  if (error) throw error;
}

export async function supprimerDossier(id) {
  const { error } = await supabase.from(URBA_TABLE).delete().eq("id", id);
  if (error) throw error;
}

// Colonnes dénormalisées reconstruites à chaque enregistrement : la liste de
// suivi n'a alors jamais à ouvrir le JSONB pour trier ou alerter.
export function urbaColonnes(donnees, statut) {
  const c = urbaCompletude(donnees);
  const id = donnees?.identification || {};
  const b = donnees?.bien || {};
  const retro = urbaRetroplanning({ ...donnees, _statut:statut });
  return {
    reference: txt(id.reference) || "Sans référence",
    entite: id.entite || "Profero Invest",
    commercial: txt(id.commercial) || null,
    adresse: txt(b.adresse) || null,
    code_postal: txt(b.code_postal) || null,
    commune: txt(b.commune) || null,
    natures: donnees?.nature?.natures || [],
    autorisation: donnees?.nature?.autorisation || null,
    abf: b.abf || "À vérifier",
    date_demande: id.date_demande || null,
    date_max_depot: id.date_max_depot || null,
    date_depot: donnees?.suivi?.date_depot || null,
    date_fin_instruction: retro.finInstruction ? urbaISO(retro.finInstruction) : null,
    completude: c.pct,
    nb_menuiseries: urbaLignesFacade(donnees).length,
    nb_pieces_manquantes: c.pieces.length,
    bien_id: id.bien_id || null,
    client_id: id.client_id || null,
    donnees,
  };
}
