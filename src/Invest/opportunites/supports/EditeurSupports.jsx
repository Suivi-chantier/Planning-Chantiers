// src/Invest/opportunites/supports/EditeurSupports.jsx — éditeur de supports
// d'une opportunité (tâche 10) : réglages du consultant à gauche, aperçu en
// temps réel à droite. Ouvert depuis le détail d'une opportunité
// (« Préparer les supports »).
//
// Les consultants règlent les textes, les photos, les indicateurs, les
// informations publiées (tâche 3l réseaux, informationsPubliees.mjs) et le format de diffusion ; ils ne changent ni les couleurs, ni la
// typographie, ni la structure. L'aperçu ne montre que les données publiques
// (donneesPubliques.mjs). Les règles sont dans presentation.mjs ; ici,
// uniquement l'affichage et les appels à la base.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../../supabase";
import { useIsMobile } from "../../../hooks";
import { LOGO_GROUPE_SYMBOLE } from "../../../constants";
import { photosDeVersion } from "../photosOpportunite.js";
import { estProjection, ordonnerPhotosSupport } from "../natureVisuel.js"; // MENTION_PROJECTION : déjà importée de planLots.js (même valeur)
import { BadgeProjection } from "../PhotosOpportunite.jsx";
import { urlsSignees } from "../photosSupabase.js";
import { brouillonEnCours } from "../validation.js";
import { versionValidee } from "../transitions.js";
import {
  FORMATS, POINTS_FORTS_MIN, POINTS_FORTS_MAX, INDICATEURS_MIN, INDICATEURS_MAX, PHOTOS_MAX,
  normaliserPresentation, controlerPresentation, messageFormatAVenir, pointsFortsEnTexte, pointsFortsDepuisTexte, reglesActuelles,
} from "./presentation.js";
import { indicateursProposes } from "./indicateursPublics.js";
import { construireDonneesPubliques, construireDonneesMemorandum, construireDonneesPubliquesCompletes, construireDonneesPlanLots } from "./donneesPubliques.js";
import { INFORMATIONS_ACTIVABLES, INFORMATIONS_OBLIGATOIRES, informationsDisponibles } from "./informationsPubliees.js";
import { construireHtmlMemorandum, construireMemorandum, MEMO_HAUTEUR_PAGE, LONGUEUR_MAX_TEXTE } from "./memorandum.js";
import { controlerDiffusabilite, filigraneDe } from "./diffusabilite.js";
import { rendreImprimable } from "./impression.js";
import { construireHtmlFicheCommerciale } from "./ficheCommerciale.js";
import { HAUTEUR_PAGE_FICHE } from "./paginationFiche.js";
import { planFicheNavigateur } from "./mesureFiche.js";
import { construireHtmlImageDiffusion, FORMATS_IMAGE, formatImage } from "./imageDiffusion.js";
import { construireHtmlPlanLots, construirePlanLots, FORMATS_PLAN_LOTS, formatPlanLots, disponibilitePlanLots, nomFichierPlanLots, MENTION_PLAN, MENTION_PROJECTION } from "./planLots.js";
import { construireHtmlCarrousel, construireVisuelCarrousel, modeleCarrousel, FORMATS_CARROUSEL, formatCarrousel, nomFichierVisuelCarrousel, nomFichierPdfCarrousel, hauteurApercuCarrousel, CARROUSEL_MIN, CARROUSEL_MAX } from "./carrousel.js";
import { genererPdfCarrousel } from "./carrouselPdf.js";
import { varianteDe } from "../registre.js";
import { enregistrerSupport } from "../registreSupabase.js";
import { conserverSupport } from "./fichiersSupports.js";
import { deposerFichier } from "../fichiersSupabase.js";
import { genererPdfBlob } from "./pdfSupport.js";
import { cleGoogleMapsNavigateur } from "./carteVille.js";
import { genererImagePng, telechargerBlob, nomFichierImage, copierTexte } from "./imagePng.js";
import { construireTextesReseaux, RELEVE_LIMITES } from "./textesReseaux.js";
import { lienPublic } from "../pagePublique.js";
import { FICHE_HAUTEUR, IMAGE_LARGEUR, IMAGE_HAUTEUR, FICHE_LARGEUR } from "./commun.js";
import { MENTION_PREVISIONNELLE } from "../../ficheClientInvestisseur.js";
import { lireReglages, enregistrerPresentation, lireHashtags } from "./reglagesSupabase.js";
import { STATUTS_TEXTES_MODIFIABLES } from "../detailOpportunite.js";
import { contactAFiger, messageContact } from "./carteConseiller.js";
import { lireConseillerDuBien } from "./carteConseillerSupabase.js";

const ROUGE = "#dc2626", VERT = "#16a34a", ORANGE = "#d97706";
const lib = (T) => ({ fontSize: 11, fontWeight: 700, color: T.textMuted, display: "block", marginBottom: 4 });

function Bloc({ T, titre, aide, children }) {
  return (
    <div style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: "12px 14px", marginBottom: 12 }}>
      <div style={{ fontSize: 13.5, fontWeight: 800, color: T.text }}>{titre}</div>
      {aide && <div style={{ fontSize: 12, color: T.textMuted, margin: "2px 0 8px" }}>{aide}</div>}
      <div style={{ marginTop: aide ? 0 : 8 }}>{children}</div>
    </div>
  );
}

/** Cadre d'aperçu : un document HTML de taille fixe, réduit pour tenir dans la colonne. */
function CadreApercu({ html, largeur, hauteurMin, avertirDebord = true }) {
  const conteneur = useRef(null);
  const cadre = useRef(null);
  const [echelle, setEchelle] = useState(1);
  const [hauteur, setHauteur] = useState(hauteurMin);
  useEffect(() => {
    const maj = () => { const w = conteneur.current?.clientWidth || largeur; setEchelle(Math.min(1, w / largeur)); };
    maj();
    window.addEventListener("resize", maj);
    return () => window.removeEventListener("resize", maj);
  }, [largeur]);
  const mesurer = () => {
    try {
      const h = cadre.current?.contentDocument?.documentElement?.scrollHeight;
      if (h) setHauteur(Math.max(hauteurMin, h));
    } catch { /* mesure facultative */ }
  };
  return (
    <div ref={conteneur} style={{ width: "100%" }}>
      <div style={{ width: largeur * echelle, height: hauteur * echelle, overflow: "hidden", margin: "0 auto", borderRadius: 6 }}>
        <iframe ref={cadre} title="Aperçu du support" srcDoc={html} onLoad={mesurer}
          style={{ width: largeur, height: hauteur, border: 0, transform: `scale(${echelle})`, transformOrigin: "top left", background: "#fff" }} />
      </div>
      {avertirDebord && hauteur > hauteurMin + 4 && <div style={{ fontSize: 12, color: ORANGE, marginTop: 6 }}>Le contenu dépasse le format : raccourcissez un texte ou masquez un bloc.</div>}
    </div>
  );
}

export default function EditeurSupports({ T, profil, detail, onClose, onChange }) {
  const mobile = useIsMobile();
  const { opp, versions, bien } = detail;
  const brouillon = useMemo(() => brouillonEnCours(versions), [versions]);
  const courante = useMemo(() => versions.find((v) => v.id === opp.version_courante_id) || null, [versions, opp.version_courante_id]);
  const version = brouillon || courante || versions[0] || null;
  const editable = !!version && !versionValidee(version) && STATUTS_TEXTES_MODIFIABLES.includes(opp.statut);

  const photosSource = useMemo(() => photosDeVersion(version, opp.selection), [version, opp.selection]);
  const donnees = version?.donnees || {};
  // Version validée avant la tâche 3c réseaux : liste figée (« Lots créés »), comme les supports.
  const proposes = useMemo(() => indicateursProposes(donnees, { historique: !reglesActuelles(version) }), [donnees, version]);

  const [reglages, setReglages] = useState(null);
  const [urls, setUrls] = useState({});
  const [conf, setConf] = useState(() => normaliserPresentation(opp.selection?.presentation, { opportunite: opp, donnees, photos: photosSource }));
  const [enregistre, setEnregistre] = useState(conf);
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState(null);
  const [pngEnCours, setPngEnCours] = useState(false);
  // Texte par réseau (réseaux sociaux, tâche 5) : LinkedIn, Facebook, Instagram, story, WhatsApp, e-mail.
  const [formatTexte, setFormatTexte] = useState("linkedin");
  const [hashtags, setHashtags] = useState(null);
  // Format de l'image (réseaux sociaux, tâche 1) : portrait 1080 × 1350 par défaut, story, carré, paysage.
  const [formatImg, setFormatImg] = useState("portrait");
  const fImage = formatImage(formatImg);
  // Plan de répartition des lots (réseaux sociaux, tâche P1) : support de l'éditeur, non enregistré dans la
  // configuration (comme le format de l'image) ; au registre : une image, variante plan-lots / plan-lots-carre.
  const [planLots, setPlanLots] = useState(false);
  const [formatPlan, setFormatPlan] = useState("portrait");
  const fPlan = formatPlanLots(formatPlan);
  // Carrousel (réseaux sociaux, tâche 4) : 3 à 6 visuels enchaînés, en PNG et en PDF « document LinkedIn ».
  // Support de l'éditeur, non enregistré dans la configuration ; au registre : une image par visuel
  // (variantes carrousel-1…6, carrousel-carre-1…6) et le PDF (type fiche, variante carrousel-pdf / carrousel-carre-pdf).
  const [carrousel, setCarrousel] = useState(false);
  const [formatCar, setFormatCar] = useState("portrait");
  const fCar = formatCarrousel(formatCar);
  const zoneTexte = useRef(null);

  useEffect(() => { let v = true; lireReglages(supabase).then((r) => { if (v) setReglages(r); }); return () => { v = false; }; }, []);
  useEffect(() => { let v = true; lireHashtags(supabase).then((r) => { if (v) setHashtags(r); }); return () => { v = false; }; }, []);
  const cles = photosSource.map((p) => p.chemin).join("|");
  useEffect(() => {
    let v = true;
    urlsSignees(supabase, photosSource.map((p) => p.chemin)).then((u) => { if (v) setUrls(u); });
    return () => { v = false; };
  }, [cles]); // eslint-disable-line react-hooks/exhaustive-deps

  const modifie = JSON.stringify(conf) !== JSON.stringify(enregistre);
  const maj = (patch) => setConf((c) => normaliserPresentation({ ...c, ...patch }, { opportunite: opp, donnees, photos: photosSource }));

  // Texte des points forts : saisi tel quel (une ligne vide reste visible) ; normalisé à l'enregistrement.
  const [ptsTexte, setPtsTexte] = useState(pointsFortsEnTexte(conf.points_forts));
  const [mentionsTexte, setMentionsTexte] = useState((conf.mentions || []).join("\n"));
  const surPoints = (t) => { setPtsTexte(t); setConf((c) => ({ ...c, points_forts: pointsFortsDepuisTexte(t) })); };
  const surMentions = (t) => { setMentionsTexte(t); setConf((c) => normaliserPresentation({ ...c, mentions: t.split(/\r?\n/) }, { opportunite: opp, donnees, photos: photosSource })); };

  const confPropre = useMemo(() => normaliserPresentation(conf, { opportunite: opp, donnees, photos: photosSource }), [conf, opp, donnees, photosSource]);
  const controle = useMemo(() => controlerPresentation(confPropre, { donnees }), [confPropre, donnees]);

  // Carte du conseiller du bien (tâche 3h réseaux). Brouillon : lue en direct si le rôle le permet
  // (administrateur), sinon coordonnées générales + note « ajoutée à la validation ». Version
  // validée : rien n'est relu, les supports montrent la carte figée dans la version.
  const versionFigee = !!version && versionValidee(version);
  const [lectureContact, setLectureContact] = useState(null);
  useEffect(() => {
    if (versionFigee) return undefined;
    let v = true;
    lireConseillerDuBien(supabase, { bien, role: profil?.role }).then((r) => { if (v) setLectureContact(r); });
    return () => { v = false; };
  }, [versionFigee, bien, profil?.role]);
  const contact = useMemo(() => (versionFigee || !lectureContact?.ok ? null : contactAFiger({ lecture: lectureContact, general: reglages?.coordonnees })), [versionFigee, lectureContact, reglages]);
  const noteContact = useMemo(() => {
    if (!versionFigee) return messageContact(lectureContact, contact);
    const c = version?.donnees_publiques?.coordonnees;
    return c?.source === "conseiller"
      ? { ton: "info", texte: `Carte de ${c.nom || "son conseiller"} figée à la validation de cette version.` }
      : { ton: "info", texte: "Coordonnées générales figées à la validation de cette version." };
  }, [versionFigee, lectureContact, contact, version]);

  const pub = useMemo(() => construireDonneesPubliques({
    opportunite: { ...opp, selection: { ...(opp.selection || {}), presentation: confPropre } },
    version, bien, reglages, urlsPhotos: urls, contact,
  }), [opp, confPropre, version, bien, reglages, urls, contact]);

  // Informations publiées (tâche 3l réseaux) : une case seulement pour un bloc qui a des données
  // (calculé sur les données publiques complètes, sans le choix) ; un bloc sans donnée reste comme avant.
  const pubTout = useMemo(() => construireDonneesPubliquesCompletes({
    opportunite: { ...opp, selection: { ...(opp.selection || {}), presentation: confPropre } },
    version, bien, reglages, urlsPhotos: urls, contact,
  }), [opp, confPropre, version, bien, reglages, urls, contact]);
  const disponibles = useMemo(() => informationsDisponibles(pubTout, {
    carteDisponible: !!cleGoogleMapsNavigateur(),
    // Brouillon lu sans droit sur les fiches collaborateurs : la carte sera ajoutée à la validation.
    conseillerPossible: !versionFigee && lectureContact?.code === "droits",
  }), [pubTout, versionFigee, lectureContact]);
  // Version validée avant la tâche 3l : aucun choix figé, tout reste affiché comme avant.
  const informationsHeritees = versionFigee && !(version?.donnees?.presentation?.informations && typeof version.donnees.presentation.informations === "object");

  // Plan des lots : mêmes données publiques, plus le total des loyers lu dans le résultat du moteur.
  // Proposé seulement si « Logements et loyers » est publié et s'il y a au moins un logement.
  const pubPlan = useMemo(() => construireDonneesPlanLots({
    opportunite: { ...opp, selection: { ...(opp.selection || {}), presentation: confPropre } },
    version, bien, reglages, urlsPhotos: urls, contact,
  }), [opp, confPropre, version, bien, reglages, urls, contact]);
  const dispoPlan = useMemo(() => disponibilitePlanLots(pubPlan), [pubPlan]);
  const planActif = planLots && dispoPlan.ok;
  useEffect(() => { if (planLots && !dispoPlan.ok) setPlanLots(false); }, [planLots, dispoPlan.ok]);
  // Carrousel : mêmes données que le plan des lots ; visuels choisis par `modeleCarrousel` (jamais de visuel vide).
  const modeleCar = useMemo(() => modeleCarrousel(pubPlan), [pubPlan]);
  const carrouselActif = carrousel && modeleCar.disponible;
  useEffect(() => { if (carrousel && !modeleCar.disponible) setCarrousel(false); }, [carrousel, modeleCar.disponible]);
  const special = planActif || carrouselActif;

  const logoUrl = typeof window !== "undefined" ? `${window.location.origin}${LOGO_GROUPE_SYMBOLE}` : LOGO_GROUPE_SYMBOLE;
  const aVenir = messageFormatAVenir(confPropre.format);

  // Mémorandum : données publiques complètes (plan de financement, analyse, hypothèses).
  const memo = useMemo(() => construireDonneesMemorandum({
    opportunite: { ...opp, selection: { ...(opp.selection || {}), presentation: confPropre } },
    version, bien, reglages, urlsPhotos: urls, contact,
  }), [opp, confPropre, version, bien, reglages, urls, contact]);
  // Diffusable ? Sinon l'aperçu et l'impression portent le filigrane « BROUILLON — non diffusable ».
  const diffusion = useMemo(() => controlerDiffusabilite({ opportunite: opp, version, pub: memo, aujourdhui: new Date().toISOString() }), [opp, version, memo]);
  const filigrane = filigraneDe(diffusion);
  // Carte Google de la ville (fiche A, mémorandum) : clé de la carte du Stock de biens ; sans clé, pas de carte.
  // Réservée aux brouillons et aux versions validées selon les règles actuelles (une version figée avant ne change pas).
  const optsSupport = useMemo(() => ({ logoUrl, reference: opp.reference, filigrane, cleCarte: reglesActuelles(version) ? cleGoogleMapsNavigateur() : "" }), [logoUrl, opp.reference, filigrane, version]);

  // Fiche commerciale en pages A4 (tâche 3f réseaux) : le navigateur mesure les blocs dans un cadre
  // caché, `paginationFiche` choisit les pages ; l'aperçu, l'impression et le PDF suivent ce plan.
  // Le plan n'est repris que pour le contenu exact qu'il a mesuré (clé = document de mesure).
  const htmlMesureFiche = useMemo(() => (confPropre.format === "fiche" ? construireHtmlFicheCommerciale(pub, { ...optsSupport, mesure: true }) : ""), [pub, optsSupport, confPropre.format]);
  const [planFiche, setPlanFiche] = useState({ cle: "", plan: null });
  // Le plan est vérifié sur le rendu final (tâche 3i réseaux) : aucune page ne doit déborder.
  const calculerPlanFiche = () => planFicheNavigateur(htmlMesureFiche, { rendre: (plan) => construireHtmlFicheCommerciale(pub, { ...optsSupport, plan }) });
  useEffect(() => {
    if (!htmlMesureFiche) return undefined;
    let actif = true;
    const minuterie = setTimeout(() => { calculerPlanFiche().then((plan) => { if (actif) setPlanFiche({ cle: htmlMesureFiche, plan }); }); }, 250);
    return () => { actif = false; clearTimeout(minuterie); };
  }, [htmlMesureFiche]); // eslint-disable-line react-hooks/exhaustive-deps
  const planFicheMesure = planFiche.cle === htmlMesureFiche && !!htmlMesureFiche;
  const renduFiche = (plan) => {
    const html = construireHtmlFicheCommerciale(pub, { ...optsSupport, plan });
    // Plan réellement appliqué (un plan qui ne correspond plus aux blocs est ignoré : une page).
    const applique = /class="pg [^"]*\bfixe\b/.test(html);
    const nb = applique ? Number((html.match(/data-pages="(\d+)"/) || [])[1]) || 1 : 1;
    return { html, largeur: FICHE_LARGEUR, hauteur: applique ? nb * (HAUTEUR_PAGE_FICHE + 18) + 48 : FICHE_HAUTEUR + 48, imprimable: true, pages: nb, avertissements: applique ? plan.avertissements || [] : [] };
  };

  const rendu = useMemo(() => {
    const opts = optsSupport;
    if (carrouselActif) return { html: construireHtmlCarrousel(pubPlan, { logoUrl, filigrane, format: fCar.id }), largeur: fCar.largeur, hauteur: hauteurApercuCarrousel(modeleCar.visuels.length, fCar.id) };
    if (planActif) return { html: construireHtmlPlanLots(pubPlan, { logoUrl, filigrane, format: fPlan.id }), largeur: fPlan.largeur, hauteur: fPlan.hauteur };
    if (confPropre.format === "fiche") {
      // Pendant une nouvelle mesure (saisie en cours), l'aperçu garde le plan précédent s'il convient
      // encore aux blocs (sinon : une page) ; l'impression et le PDF attendent, eux, le plan à jour.
      const plan = planFiche.plan || null;
      const r = renduFiche(plan);
      return { ...r, miseEnPage: !planFicheMesure ? "Mise en page A4 en cours…" : plan ? `Format : ${plan.resume}.` : "Mise en page automatique indisponible : la fiche est affichée sur une page." };
    }
    if (confPropre.format === "memorandum") {
      const nb = construireMemorandum(memo, opts).pages;
      return { html: construireHtmlMemorandum(memo, opts), largeur: FICHE_LARGEUR, hauteur: nb * (MEMO_HAUTEUR_PAGE + 18) + 48, imprimable: true, pages: nb, avertissements: construireMemorandum(memo, opts).avertissements };
    }
    if (confPropre.format === "image") {
      if (fImage.id === "portrait") return { html: construireHtmlImageDiffusion(pub, { logoUrl, filigrane }), largeur: IMAGE_LARGEUR, hauteur: IMAGE_HAUTEUR };
      return { html: construireHtmlImageDiffusion(pub, { logoUrl, filigrane, format: fImage.id }), largeur: fImage.largeur, hauteur: fImage.hauteur };
    }
    return null;
  }, [pub, memo, confPropre.format, optsSupport, fImage, planFiche, planFicheMesure, planActif, pubPlan, fPlan, logoUrl, filigrane, carrouselActif, fCar, modeleCar]); // eslint-disable-line react-hooks/exhaustive-deps

  // Registre (tâche 13) : chaque génération laisse une ligne. Un brouillon est enregistré diffusable = false.
  // Générer n'est pas diffuser : la diffusion se déclare dans le détail de l'opportunité.
  // Support diffusable : le fichier est déposé AVANT l'insertion de la ligne (registre en ajout seul).
  // Si le dépôt échoue, la ligne est quand même enregistrée (chemin nul) et un avertissement est rendu.
  // Renvoie null (tout va bien), ou { texte } à afficher.
  const noter = async (type, variante, fabriquer) => {
    const r = await conserverSupport(
      { opportunite: opp, version, type, variante, diffusable: diffusion.diffusable === true, auteurId: profil?.id, idSupport: crypto.randomUUID() },
      { fabriquer, deposer: (chemin, blob, mime) => deposerFichier(supabase, chemin, blob, mime), inserer: (ligne) => enregistrerSupport(supabase, ligne) },
    );
    if (!r.ok) return "Support non enregistré dans le registre : " + r.erreur + (r.avertissement ? " " + r.avertissement : "");
    onChange?.();
    return r.avertissement || null;
  };
  const messageNote = (debut, e) => (e ? { ton: "erreur", texte: `${debut} ${e}` } : { ton: "ok", texte: `${debut} Enregistré dans le registre${diffusion.diffusable ? " avec son fichier figé" : " (brouillon : aucun fichier conservé)"} (génération, pas diffusion).` });

  // « Télécharger en PDF » : le HTML s'ouvre dans une fenêtre et l'impression se lance (comme la fiche client).
  const telechargerPdf = async () => {
    if (!rendu?.imprimable) return;
    const win = window.open("", "_blank", "width=900,height=700");
    if (!win) { alert("Autorisez les pop-ups."); return; }
    const type = confPropre.format === "memorandum" ? "memorandum" : "fiche";
    // Fiche : même plan de pages que l'aperçu ; s'il n'est pas encore prêt, on le calcule d'abord.
    let html = rendu.html;
    if (type === "fiche" && !planFicheMesure) {
      win.document.write("<p style=\"font:14px Arial,sans-serif;padding:24px\">Mise en page A4…</p>");
      html = renduFiche(await calculerPlanFiche()).html;
      win.document.open();
    }
    win.document.write(rendreImprimable(html));
    win.document.close();
    setMessage({ ton: "ok", texte: diffusion.diffusable ? "Préparation du fichier PDF figé…" : "Enregistrement…" });
    const avertPdf = [];
    const e = await noter(type, varianteDe(type, { varianteFiche: pub?.variante }), async () => {
      const g = await genererPdfBlob(html, { nom: `${opp.reference || "OPP"}-${type}.pdf` });
      avertPdf.push(...g.avertissements);
      return g.blob;
    });
    setMessage(messageNote("Impression ouverte.", [...avertPdf, e].filter(Boolean).join(" ") || null));
  };

  // « Télécharger l'image (PNG) » : dimensions exactes du format choisi (portrait 1080 × 1350,
  // nom OPP-AAAA-NNNN-image.png ; autres formats : OPP-AAAA-NNNN-image-story.png, -carre, -paysage).
  // Le format est enregistré au registre dans la variante (A, A-story, A-carre, A-paysage).
  const telechargerPng = async () => {
    setPngEnCours(true); setMessage(null);
    const format = fImage.id;
    const r = await genererImagePng(pub, { logoUrl, filigrane, format });
    setPngEnCours(false);
    if (!r.ok) { setMessage({ ton: "erreur", texte: r.erreur }); return; }
    telechargerBlob(r.blob, nomFichierImage(opp.reference, format));
    const e = await noter("image", varianteDe("image", { formatImage: format }), async () => r.blob);
    const avert = r.avertissements.length ? r.avertissements.join(" ") : "";
    setMessage(messageNote("Image téléchargée.", [avert, e].filter(Boolean).join(" ") || null));
  };

  // « Télécharger le plan des lots (PNG) » : dimensions exactes du format (portrait 1080 × 1350 ou carré
  // 1080 × 1080), nom OPP-AAAA-NNNN-plan-lots(.png | -carre.png), enregistré au registre comme les autres
  // images (type image, variante plan-lots / plan-lots-carre ; fichier figé si diffusable).
  const telechargerPlanPng = async () => {
    if (!planActif) return;
    setPngEnCours(true); setMessage(null);
    const format = fPlan.id;
    const r = await genererImagePng({ ...pubPlan, photos: [] }, { logoUrl, filigrane, format, construire: construirePlanLots });
    setPngEnCours(false);
    if (!r.ok) { setMessage({ ton: "erreur", texte: r.erreur }); return; }
    telechargerBlob(r.blob, nomFichierPlanLots(opp.reference, format));
    const e = await noter("image", varianteDe("image", { formatImage: format, planLots: true }), async () => r.blob);
    const avert = r.avertissements.length ? r.avertissements.join(" ") : "";
    setMessage(messageNote("Plan des lots téléchargé.", [avert, e].filter(Boolean).join(" ") || null));
  };

  // Carrousel : un PNG par visuel (dimensions exactes du format, nom OPP-AAAA-NNNN-carrousel-1.png…), chacun
  // enregistré au registre comme une image (variante carrousel-<rang>) ; PDF « document LinkedIn » : une page
  // par visuel, assemblée à partir des mêmes PNG (registre : type fiche, variante carrousel-pdf).
  const pngVisuelsCarrousel = async (format) => {
    const images = [], avertissements = [];
    for (const v of modeleCar.visuels) {
      const donnees = { ...pubPlan, photos: v.photo ? [v.photo] : [] }; // la photo du visuel, convertie en données locales par genererImagePng
      const r = await genererImagePng(donnees, {
        logoUrl, filigrane, format,
        construire: (d, o) => construireVisuelCarrousel({ ...v, photo: v.photo ? d.photos[0] || null : null }, { ...o, pub: pubPlan, total: modeleCar.visuels.length }),
      });
      if (!r.ok) return { ok: false, erreur: `Visuel ${v.rang} (${v.libelle}) : ${r.erreur}`, avertissements };
      avertissements.push(...r.avertissements.map((a) => `Visuel ${v.rang} : ${a}`));
      images.push({ visuel: v, blob: r.blob });
    }
    return { ok: true, images, avertissements };
  };
  const telechargerCarrouselPng = async () => {
    if (!carrouselActif) return;
    setPngEnCours(true); setMessage(null);
    const format = fCar.id;
    const r = await pngVisuelsCarrousel(format);
    if (!r.ok) { setPngEnCours(false); setMessage({ ton: "erreur", texte: r.erreur }); return; }
    const erreurs = [];
    for (const { visuel, blob } of r.images) {
      telechargerBlob(blob, nomFichierVisuelCarrousel(opp.reference, format, visuel.rang));
      const e = await noter("image", varianteDe("image", { formatImage: format, carrousel: visuel.rang }), async () => blob);
      if (e) erreurs.push(`Visuel ${visuel.rang} : ${e}`);
    }
    setPngEnCours(false);
    setMessage(messageNote(`Carrousel téléchargé (${r.images.length} images).`, [...r.avertissements, ...erreurs].join(" ") || null));
  };
  const telechargerCarrouselPdf = async () => {
    if (!carrouselActif) return;
    setPngEnCours(true); setMessage(null);
    const format = fCar.id;
    const r = await pngVisuelsCarrousel(format);
    if (!r.ok) { setPngEnCours(false); setMessage({ ton: "erreur", texte: r.erreur }); return; }
    const nom = nomFichierPdfCarrousel(opp.reference, format);
    const pdf = await genererPdfCarrousel(r.images.map((i) => i.blob), { largeur: fCar.largeur, hauteur: fCar.hauteur, nom });
    setPngEnCours(false);
    if (!pdf.ok) { setMessage({ ton: "erreur", texte: pdf.erreur }); return; }
    telechargerBlob(pdf.blob, nom);
    const e = await noter("fiche", varianteDe("fiche", { formatImage: format, carrousel: "pdf" }), async () => pdf.blob);
    setMessage(messageNote(`PDF du carrousel téléchargé (${pdf.pages} pages).`, [...r.avertissements, e].filter(Boolean).join(" ") || null));
  };

  // Texte de publication : mêmes données publiques que les autres supports, décliné par réseau
  // (tâche 5 réseaux) ; hashtags : liste réglée par l'administrateur seulement.
  // Tâche 7 réseaux : page publique active → chaque texte (sauf Instagram et story) porte le lien de SON réseau
  // (`/o/<jeton>?c=linkedin`…), pour savoir d'où vient chaque demande. Page inactive : aucun lien, comme avant.
  const lienPage = opp.page_active === true ? lienPublic(window.location.origin, opp.page_jeton) : "";
  const textes = useMemo(() => (confPropre.format === "texte" ? construireTextesReseaux(pub, { filigrane, reference: opp.reference, hashtags, lienPage }) : []), [pub, confPropre.format, filigrane, opp.reference, hashtags, lienPage]);
  const texteActif = textes.find((t) => t.id === formatTexte) || textes[0] || null;
  const copier = async () => {
    if (!texteActif) return;
    const r = await copierTexte(texteActif.texte, zoneTexte.current);
    if (r.ok) {
      const e = await noter("texte", varianteDe("texte", { formatTexte: texteActif.id }), async () => new Blob([texteActif.texte], { type: "text/plain" }));
      setMessage(messageNote("Texte copié.", e));
      return;
    }
    setMessage( { ton: "erreur", texte: "La copie automatique est refusée par le navigateur : le texte est sélectionné, faites Ctrl+C (ou Cmd+C) pour le copier." });
  };

  const basculerIndicateur = (cle) => {
    const choisis = confPropre.indicateurs;
    maj({ indicateurs: choisis.includes(cle) ? choisis.filter((c) => c !== cle) : [...choisis, cle] });
  };
  const basculerPhoto = (chemin) => {
    const choisies = confPropre.photos;
    maj({ photos: choisies.includes(chemin) ? choisies.filter((c) => c !== chemin) : [...choisies, chemin] });
  };
  const deplacer = (chemin, sens) => {
    const l = [...confPropre.photos]; const i = l.indexOf(chemin); const j = i + sens;
    if (i < 0 || j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j], l[i]];
    maj({ photos: l });
  };

  const enregistrer = async () => {
    setOccupe(true); setMessage(null);
    const r = await enregistrerPresentation(supabase, opp.id, confPropre, profil?.id);
    setOccupe(false);
    if (!r.ok) { setMessage({ ton: "erreur", texte: r.erreur }); return; }
    setConf(confPropre); setEnregistre(confPropre); setPtsTexte(pointsFortsEnTexte(confPropre.points_forts)); setMentionsTexte(confPropre.mentions.join("\n"));
    setMessage({ ton: "ok", texte: "Configuration enregistrée. Elle sera figée dans la version à la validation." });
    onChange?.();
  };
  const fermer = () => { if (modifie && !window.confirm("Des modifications ne sont pas enregistrées. Fermer quand même ?")) return; onClose?.(); };

  const champ = { width: "100%", textAlign: "left" };
  const choisisIndic = confPropre.indicateurs;
  const photosChoisies = confPropre.photos.map((c) => photosSource.find((p) => p.chemin === c)).filter(Boolean);
  const photosLibres = photosSource.filter((p) => !confPropre.photos.includes(p.chemin));
  // Tâche P2b réseaux : la photo principale du support est la première choisie, réelle ou visuel de projection (même règle que les rendus).
  const principaleSupport = ordonnerPhotosSupport(photosChoisies)[0] || null;
  const avecRendu = photosChoisies.some(estProjection);
  const miniature = (p) => (urls[p.chemin]
    ? <img src={urls[p.chemin]} alt="" style={{ width: 64, height: 48, objectFit: "cover", borderRadius: 6 }} />
    : <div style={{ width: 64, height: 48, borderRadius: 6, background: T.input }} />);
  const dsp = !editable;

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 320, background: T.bg || T.surface, display: "flex", flexDirection: "column" }} role="dialog" aria-label="Préparer les supports">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "12px 18px", borderBottom: `1px solid ${T.border}`, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 800, color: T.accent }}>{opp.reference}</div>
          <div style={{ fontSize: 17, fontWeight: 900, color: T.text }}>Préparer les supports</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {message && <span role="status" style={{ fontSize: 12.5, color: message.ton === "ok" ? VERT : ROUGE }}>{message.texte}</span>}
          {carrouselActif && <button className="inv-btn inv-btn-out" disabled={pngEnCours} onClick={telechargerCarrouselPng} title={diffusion.diffusable ? "" : "Les images porteront le filigrane « BROUILLON — non diffusable »"}>{pngEnCours ? "Préparation du carrousel…" : `Télécharger le carrousel (${modeleCar.visuels.length} PNG) · ${fCar.libelle}`}</button>}
          {carrouselActif && <button className="inv-btn inv-btn-out" disabled={pngEnCours} onClick={telechargerCarrouselPdf} title={diffusion.diffusable ? "" : "Le PDF portera le filigrane « BROUILLON — non diffusable »"}>Télécharger le PDF (document LinkedIn)</button>}
          {!carrouselActif && rendu?.imprimable && <button className="inv-btn inv-btn-out" onClick={telechargerPdf} title={diffusion.diffusable ? "" : "Le PDF portera le filigrane « BROUILLON — non diffusable »"}>Télécharger en PDF</button>}
          {planActif && !carrouselActif && <button className="inv-btn inv-btn-out" disabled={pngEnCours} onClick={telechargerPlanPng} title={diffusion.diffusable ? "" : "Le plan portera le filigrane « BROUILLON — non diffusable »"}>{pngEnCours ? "Préparation de l'image…" : `Télécharger le plan des lots (PNG) · ${fPlan.libelle}`}</button>}
          {!special && confPropre.format === "image" && <button className="inv-btn inv-btn-out" disabled={pngEnCours} onClick={telechargerPng} title={diffusion.diffusable ? "" : "L'image portera le filigrane « BROUILLON — non diffusable »"}>{pngEnCours ? "Préparation de l'image…" : "Télécharger l'image (PNG)" + (fImage.id === "portrait" ? "" : ` · ${fImage.libelle}`)}</button>}
          {!special && confPropre.format === "texte" && texteActif && <button className="inv-btn inv-btn-out" onClick={copier}>Copier</button>}
          {editable && <button className="inv-btn inv-btn-gold" disabled={occupe || !modifie} onClick={enregistrer}>{occupe ? "Enregistrement…" : modifie ? "Enregistrer" : "Enregistré"}</button>}
          <button className="inv-btn inv-btn-out" onClick={fermer}>Fermer</button>
        </div>
      </div>

      <div style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: mobile ? "1fr" : "minmax(340px, 440px) 1fr", overflow: mobile ? "auto" : "hidden" }}>
        <div style={{ overflowY: mobile ? "visible" : "auto", padding: "14px 16px", borderRight: mobile ? 0 : `1px solid ${T.border}` }}>
          {!editable && (
            <div role="status" style={{ border: `1px solid ${ORANGE}`, background: `${ORANGE}14`, borderRadius: 10, padding: "8px 12px", fontSize: 12.5, color: T.text, marginBottom: 12 }}>
              {version && versionValidee(version)
                ? "Cette version est validée : sa configuration est figée. Pour la modifier, préparez une nouvelle version."
                : "La configuration n'est plus modifiable à ce statut de l'opportunité."}
            </div>
          )}

          <Bloc T={T} titre="Format de diffusion">
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {FORMATS.map((f) => (
                <button key={f.id} type="button" aria-pressed={!special && confPropre.format === f.id}
                  className={`inv-btn ${!special && confPropre.format === f.id ? "inv-btn-gold" : "inv-btn-out"} inv-btn-sm`} onClick={() => { setPlanLots(false); setCarrousel(false); maj({ format: f.id }); }}>{f.libelle}</button>
              ))}
              <button type="button" aria-pressed={planActif && !carrouselActif} disabled={!dispoPlan.ok} data-support-plan-lots
                title={dispoPlan.ok ? "Visuel de projection : une tuile par logement de la version" : dispoPlan.raison}
                className={`inv-btn ${planActif && !carrouselActif ? "inv-btn-gold" : "inv-btn-out"} inv-btn-sm`} onClick={() => { setCarrousel(false); setPlanLots(true); }}>Plan des lots</button>
              <button type="button" aria-pressed={carrouselActif} disabled={!modeleCar.disponible} data-support-carrousel
                title={modeleCar.disponible ? `${modeleCar.visuels.length} visuels enchaînés : ${modeleCar.visuels.map((v) => v.libelle).join(", ")}` : modeleCar.raison}
                className={`inv-btn ${carrouselActif ? "inv-btn-gold" : "inv-btn-out"} inv-btn-sm`} onClick={() => { setPlanLots(false); setCarrousel(true); }}>Carrousel</button>
            </div>
            {!dispoPlan.ok && <div role="status" data-plan-lots-indisponible style={{ fontSize: 12, color: T.textMuted, marginTop: 6 }}>Plan des lots indisponible : {dispoPlan.raison}</div>}
            {!modeleCar.disponible && <div role="status" data-carrousel-indisponible style={{ fontSize: 12, color: T.textMuted, marginTop: 6 }}>{modeleCar.raison}</div>}
            {carrouselActif && (
              <div style={{ marginTop: 10 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: T.textMuted, marginBottom: 6 }}>Format du carrousel</div>
                <div role="group" aria-label="Format du carrousel" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {FORMATS_CARROUSEL.map((f) => (
                    <button key={f.id} type="button" aria-pressed={fCar.id === f.id}
                      className={`inv-btn ${fCar.id === f.id ? "inv-btn-gold" : "inv-btn-out"} inv-btn-sm`} onClick={() => setFormatCar(f.id)}>
                      {f.libelle} {f.largeur} × {f.hauteur}
                    </button>
                  ))}
                </div>
                <div style={{ fontSize: 12, color: T.textMuted, marginTop: 6 }} data-carrousel-composition>
                  {modeleCar.visuels.length} visuels ({CARROUSEL_MIN} à {CARROUSEL_MAX}) : {modeleCar.visuels.map((v) => `${v.rang}. ${v.libelle}`).join(" · ")}. Un visuel n'apparaît que si ses données existent et sont publiées.
                  {modeleCar.absents.length > 0 && ` Non inclus : ${modeleCar.absents.map((a) => `${a.libelle} (${a.raison})`).join(" ; ")}.`}
                  {" "}Mention prévisionnelle sur chaque visuel ; « {MENTION_PROJECTION} » incrustée sur chaque visuel de projection.
                </div>
              </div>
            )}
            {planActif && !carrouselActif && (
              <div style={{ marginTop: 10 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: T.textMuted, marginBottom: 6 }}>Format du plan des lots</div>
                <div role="group" aria-label="Format du plan des lots" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {FORMATS_PLAN_LOTS.map((f) => (
                    <button key={f.id} type="button" aria-pressed={fPlan.id === f.id}
                      className={`inv-btn ${fPlan.id === f.id ? "inv-btn-gold" : "inv-btn-out"} inv-btn-sm`} onClick={() => setFormatPlan(f.id)}>
                      {f.libelle} {f.largeur} × {f.hauteur}
                    </button>
                  ))}
                </div>
                <div style={{ fontSize: 12, color: T.textMuted, marginTop: 6 }}>
                  Une tuile par logement de la version (type, loyer estimé, surface si elle est connue, sinon « surface à confirmer »). Mentions incrustées, non retirables : « {MENTION_PLAN} », « {MENTION_PROJECTION} » et la mention prévisionnelle.
                </div>
              </div>
            )}
            {aVenir && <div style={{ fontSize: 12, color: T.textMuted, marginTop: 8 }}>{aVenir}</div>}
            {!special && confPropre.format === "image" && (
              <div style={{ marginTop: 10 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: T.textMuted, marginBottom: 6 }}>Format de l'image</div>
                <div role="group" aria-label="Format de l'image" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {FORMATS_IMAGE.map((f) => (
                    <button key={f.id} type="button" aria-pressed={fImage.id === f.id} title={f.reseaux}
                      className={`inv-btn ${fImage.id === f.id ? "inv-btn-gold" : "inv-btn-out"} inv-btn-sm`} onClick={() => setFormatImg(f.id)}>
                      {f.libelle} {f.largeur} × {f.hauteur}
                    </button>
                  ))}
                </div>
                <div style={{ fontSize: 12, color: T.textMuted, marginTop: 6 }}>
                  Pour : {fImage.reseaux}. {fImage.indicateursMax < 6 ? `${fImage.indicateursMax} indicateurs au plus (les premiers choisis). ` : ""}La mention « estimations prévisionnelles » figure sur chaque format.
                </div>
              </div>
            )}
          </Bloc>

          <Bloc T={T} titre="Textes commerciaux">
            <div style={{ display: "grid", gap: 10 }}>
              <div><label style={lib(T)}>Titre commercial</label>
                <input className="inv-inp" style={champ} disabled={dsp} value={conf.titre} onChange={(e) => setConf((c) => ({ ...c, titre: e.target.value }))} /></div>
              <div><label style={lib(T)}>Accroche</label>
                <input className="inv-inp" style={champ} disabled={dsp} value={conf.accroche} onChange={(e) => setConf((c) => ({ ...c, accroche: e.target.value }))} /></div>
              <div><label style={lib(T)}>Description</label>
                <textarea className="inv-inp" rows={5} style={{ ...champ, resize: "vertical" }} disabled={dsp} value={conf.description} onChange={(e) => setConf((c) => ({ ...c, description: e.target.value }))} /></div>
              <div>
                <label style={lib(T)}>Points forts (un par ligne, {POINTS_FORTS_MIN} à {POINTS_FORTS_MAX})</label>
                <textarea className="inv-inp" rows={5} style={{ ...champ, resize: "vertical" }} disabled={dsp} value={ptsTexte} onChange={(e) => surPoints(e.target.value)} />
                <div style={{ fontSize: 11.5, marginTop: 2, color: confPropre.points_forts.length >= POINTS_FORTS_MIN && confPropre.points_forts.length <= POINTS_FORTS_MAX ? T.textMuted : ROUGE }}>{confPropre.points_forts.length} point(s) fort(s)</div>
              </div>
            </div>
          </Bloc>

          {confPropre.format === "memorandum" && (
            <Bloc T={T} titre="Textes du mémorandum" aide={`Facultatifs, ${LONGUEUR_MAX_TEXTE} caractères au plus chacun. Jamais l'adresse du bien. Une page sans texte affiche « à compléter ».`}>
              <div style={{ display: "grid", gap: 10 }}>
                <div><label style={lib(T)}>Environnement (quartier, transports, commerces, demande locative)</label>
                  <textarea className="inv-inp" rows={4} style={{ ...champ, resize: "vertical" }} disabled={dsp} value={conf.environnement || ""} onChange={(e) => setConf((c) => ({ ...c, environnement: e.target.value }))} /></div>
                <div><label style={lib(T)}>Programme de transformation (travaux décrits, sans budget ligne à ligne)</label>
                  <textarea className="inv-inp" rows={4} style={{ ...champ, resize: "vertical" }} disabled={dsp} value={conf.programme || ""} onChange={(e) => setConf((c) => ({ ...c, programme: e.target.value }))} /></div>
                <div><label style={lib(T)}>Hypothèses complémentaires</label>
                  <textarea className="inv-inp" rows={3} style={{ ...champ, resize: "vertical" }} disabled={dsp} value={conf.hypotheses || ""} onChange={(e) => setConf((c) => ({ ...c, hypotheses: e.target.value }))} /></div>
              </div>
            </Bloc>
          )}

          <Bloc T={T} titre="Photos" aide={`Choisies parmi la sélection de l'opportunité, dans l'ordre d'affichage (la première sert de photo principale du support, ${PHOTOS_MAX} au plus).`}>
            {photosSource.length === 0 && <div style={{ fontSize: 12.5, color: T.textMuted }}>Aucune photo sélectionnée : choisissez-les dans la section « Photos » de la fiche de l'opportunité.</div>}
            <div style={{ display: "grid", gap: 6 }}>
              {photosChoisies.map((p, i) => (
                <div key={p.chemin} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  {miniature(p)}
                  <span style={{ flex: 1, fontSize: 12.5, color: T.text, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>#{i + 1}{p === principaleSupport ? " · principale du support" : ""}{estProjection(p) && <BadgeProjection />}</span>
                  {editable && (
                    <>
                      <button className="inv-btn inv-btn-out inv-btn-sm" aria-label="Monter" disabled={i === 0} onClick={() => deplacer(p.chemin, -1)}>↑</button>
                      <button className="inv-btn inv-btn-out inv-btn-sm" aria-label="Descendre" disabled={i === photosChoisies.length - 1} onClick={() => deplacer(p.chemin, 1)}>↓</button>
                      <button className="inv-btn inv-btn-out inv-btn-sm" onClick={() => basculerPhoto(p.chemin)}>Retirer</button>
                    </>
                  )}
                </div>
              ))}
              {avecRendu && (
                <div style={{ fontSize: 11.5, color: T.textMuted }}>
                  {`Visuel de projection : la mention « ${MENTION_PROJECTION} » est incrustée sur l'image, y compris en photo principale du support.`}
                </div>
              )}
              {photosLibres.map((p) => (
                <div key={p.chemin} style={{ display: "flex", gap: 8, alignItems: "center", opacity: 0.75 }}>
                  {miniature(p)}
                  <span style={{ flex: 1, fontSize: 12.5, color: T.textMuted, display: "flex", gap: 6, alignItems: "center" }}>Non utilisée{estProjection(p) && <BadgeProjection />}</span>
                  {editable && <button className="inv-btn inv-btn-out inv-btn-sm" disabled={photosChoisies.length >= PHOTOS_MAX} onClick={() => basculerPhoto(p.chemin)}>Utiliser</button>}
                </div>
              ))}
            </div>
          </Bloc>

          <Bloc T={T} titre="Indicateurs" aide={`Choisissez ${INDICATEURS_MIN} à ${INDICATEURS_MAX} indicateurs. Un indicateur « à confirmer » reste visible mais ne peut pas être choisi.`}>
            {proposes.length === 0 && <div style={{ fontSize: 12.5, color: T.textMuted }}>Aucun indicateur : la version n'a pas de résultat de calcul.</div>}
            <div style={{ display: "grid", gap: 6 }}>
              {proposes.map((i) => {
                const coche = choisisIndic.includes(i.cle);
                const bloque = !i.selectionnable || (!coche && choisisIndic.length >= INDICATEURS_MAX);
                return (
                  <label key={i.cle} style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12.5, color: i.selectionnable ? T.text : T.textMuted }}>
                    <input type="checkbox" checked={coche} disabled={dsp || bloque} onChange={() => basculerIndicateur(i.cle)} style={{ marginTop: 3 }} />
                    <span>
                      <b>{i.libelle}</b> · {i.selectionnable ? i.texte : <i style={{ color: ORANGE }}>à confirmer</i>}
                      {!i.selectionnable && i.raison && <span style={{ display: "block", fontSize: 11.5 }}>{i.raison}</span>}
                    </span>
                  </label>
                );
              })}
            </div>
            <div style={{ fontSize: 11.5, marginTop: 6, color: choisisIndic.length >= INDICATEURS_MIN ? T.textMuted : ROUGE }}>{choisisIndic.length} indicateur(s) choisi(s)</div>
          </Bloc>

          <Bloc T={T} titre="Informations publiées" aide="Choisies pour cette opportunité, appliquées à tous les supports (fiche, mémorandum, image, texte, page publique, e-mail de confirmation) et figées à la validation.">
            {informationsHeritees ? (
              <div style={{ fontSize: 12.5, color: T.textMuted }}>Version validée avant le choix des informations publiées : tout est affiché, comme à sa validation.</div>
            ) : (
              <div style={{ display: "grid", gap: 6 }} data-informations-publiees>
                <div style={{ fontSize: 12.5, color: T.textMuted }}>Chiffres clés et photos : voir les sections « Indicateurs » et « Photos ».</div>
                {INFORMATIONS_ACTIVABLES.filter((b) => disponibles[b.cle] || confPropre.informations[b.cle] === false).map((b) => (
                  <label key={b.cle} style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12.5, color: T.text }}>
                    <input type="checkbox" checked={confPropre.informations[b.cle]} disabled={dsp} style={{ marginTop: 3 }}
                      onChange={(e) => maj({ informations: { ...confPropre.informations, [b.cle]: e.target.checked } })} />
                    <span>{b.libelle}{b.aide && <span style={{ display: "block", fontSize: 11.5, color: T.textMuted }}>{b.aide}</span>}</span>
                  </label>
                ))}
                {INFORMATIONS_OBLIGATOIRES.map((b) => (
                  <label key={b.cle} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12.5, color: T.textMuted }}>
                    <input type="checkbox" checked disabled readOnly />{b.libelle} · <i>toujours affiché</i>
                  </label>
                ))}
              </div>
            )}
          </Bloc>

          <Bloc T={T} titre="Contact sur les supports" aide="Carte du conseiller du bien (Stock de biens), sinon coordonnées générales des Réglages des modèles.">
            <div role={noteContact.ton === "erreur" ? "alert" : "status"} data-contact-etat={noteContact.ton}
              style={{ fontSize: 12.5, color: noteContact.ton === "erreur" ? ROUGE : noteContact.ton === "ok" ? VERT : noteContact.ton === "note" ? ORANGE : T.textMuted }}>
              {noteContact.texte}
            </div>
            {!informationsHeritees && confPropre.informations.conseiller === false && (
              <div role="status" style={{ fontSize: 12.5, color: T.textMuted, marginTop: 4 }}>Carte du conseiller retirée des informations publiées : les supports montrent les coordonnées générales des Réglages.</div>
            )}
          </Bloc>

          <Bloc T={T} titre="Mentions">
            <div style={{ fontSize: 12, color: T.text, background: T.input, borderRadius: 8, padding: "8px 10px", marginBottom: 8 }}>
              <b>Mention obligatoire (non retirable)</b><br />{MENTION_PREVISIONNELLE}
            </div>
            {reglages?.mentions_defaut?.length > 0 && (
              <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 8 }}><b>Mentions par défaut (réglées par l'administrateur)</b><br />{reglages.mentions_defaut.join(" · ")}</div>
            )}
            <label style={lib(T)}>Mentions complémentaires (une par ligne)</label>
            <textarea className="inv-inp" rows={3} style={{ ...champ, resize: "vertical" }} disabled={dsp} value={mentionsTexte} onChange={(e) => surMentions(e.target.value)} />
          </Bloc>

          <Bloc T={T} titre="Avant de diffuser">
            {diffusion.diffusable
              ? <div style={{ fontSize: 12.5, color: VERT }}>Support diffusable : version validée, non expirée, sans écart.</div>
              : <div style={{ fontSize: 12.5, color: ORANGE, marginBottom: 6 }}><b>Non diffusable</b> (l'aperçu et le PDF portent le filigrane « BROUILLON — non diffusable ») :
                  <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>{diffusion.raisons.map((r) => <li key={r}>{r}</li>)}</ul></div>}
            {rendu?.avertissements?.length > 0 && <ul style={{ margin: "0 0 6px", paddingLeft: 18, fontSize: 12.5, color: ORANGE }}>{rendu.avertissements.map((a) => <li key={a}>{a}</li>)}</ul>}
            {controle.complete && pub.alertes.length === 0 && <div style={{ fontSize: 12.5, color: VERT }}>Configuration complète.</div>}
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: ROUGE }}>
              {controle.problemes.map((p) => <li key={p}>{p}</li>)}
              {pub.alertes.map((a, i) => <li key={`${a.lieu}-${i}`}>Donnée confidentielle dans « {a.lieu} » : {a.motif}. À retirer avant la validation.</li>)}
            </ul>
          </Bloc>
        </div>

        <div style={{ overflow: mobile ? "visible" : "auto", padding: "14px 16px", background: T.input }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: T.textMuted, marginBottom: 8 }}>
            Aperçu en direct · données publiques seulement · {version && versionValidee(version) ? `version ${version.numero} validée` : "brouillon, non validé"}
          </div>
          {!special && confPropre.format === "texte" && texteActif && (
            <div>
              <div role="group" aria-label="Réseau du texte" style={{ display: "flex", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
                {textes.map((t) => (
                  <button key={t.id} type="button" aria-pressed={texteActif.id === t.id} data-reseau-texte={t.id} className={`inv-btn ${texteActif.id === t.id ? "inv-btn-gold" : "inv-btn-out"} inv-btn-sm`} onClick={() => setFormatTexte(t.id)}>
                    {t.libelle} <span style={{ fontWeight: 600, opacity: 0.75, color: t.trop_long ? ROUGE : t.au_dela_cible ? ORANGE : undefined }}>{t.longueur}</span>
                  </button>
                ))}
              </div>
              <textarea ref={zoneTexte} readOnly aria-label="Texte de publication" value={texteActif.texte} onFocus={(e) => e.target.select()}
                style={{ width: "100%", minHeight: 420, boxSizing: "border-box", fontSize: 14, lineHeight: 1.5, padding: 12, borderRadius: 10, border: `1px solid ${T.border}`, background: T.surface || "#fff", color: T.text, resize: "vertical" }} />
              <div data-compteur-texte style={{ fontSize: 12, marginTop: 6, color: texteActif.trop_long ? ROUGE : texteActif.au_dela_cible ? ORANGE : T.textMuted }}>
                <b>{texteActif.longueur} / {texteActif.limite.toLocaleString("fr-FR")} caractères</b>
                {texteActif.cible < texteActif.limite ? ` (longueur visée : ${texteActif.cible.toLocaleString("fr-FR")})` : ""}.
                {texteActif.trop_long ? " Au-delà de la limite du réseau." : texteActif.au_dela_cible ? " Au-delà de la longueur visée : les mentions obligatoires ne sont jamais raccourcies." : ""}
                {texteActif.raccourci && " Raccourci automatiquement (parties facultatives retirées, mentions intactes)."}
              </div>
              <div style={{ fontSize: 12, marginTop: 4, color: T.textMuted }}>
                {texteActif.id === "linkedin" && "Les deux premières lignes (titre et accroche) s'affichent avant « … voir plus ». "}
                {texteActif.id === "instagram" && "Aucun lien dans le texte (Instagram ne les rend pas cliquables) : « lien en bio » ou message privé. "}
                {texteActif.id === "story" && "Une phrase courte et un appel, à poser sur le visuel story. "}
                {["linkedin", "facebook", "instagram"].includes(texteActif.id)
                  ? (texteActif.hashtags.length ? `Hashtags (liste réglée par l'administrateur) : ${texteActif.hashtags.join(" ")}. ` : "Aucun hashtag (liste vide ou nombre maximal à 0 dans les Réglages des modèles). ")
                  : ""}
                Données publiques seulement ; pas d'adresse. Limites relevées le {RELEVE_LIMITES}.
                {!diffusion.diffusable && " Le texte porte la mention « BROUILLON — non diffusable » : ne le diffusez pas avant validation."}
              </div>
            </div>
          )}
          {rendu?.miseEnPage && <div role="status" style={{ fontSize: 12, color: T.textMuted, marginBottom: 6 }}>{rendu.miseEnPage}</div>}
          {rendu
            ? <CadreApercu key={carrouselActif ? `carrousel-${fCar.id}` : planActif ? `plan-lots-${fPlan.id}` : `${confPropre.format}-${fImage.id}`} html={rendu.html} largeur={rendu.largeur} hauteurMin={rendu.hauteur} avertirDebord={confPropre.format !== "fiche"} />
            : aVenir ? <div style={{ border: `1px dashed ${T.border}`, borderRadius: 12, padding: 28, textAlign: "center", color: T.textMuted, fontSize: 14 }}>{aVenir}</div> : null}
        </div>
      </div>
    </div>
  );
}
