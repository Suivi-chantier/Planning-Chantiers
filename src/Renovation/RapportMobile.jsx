import React, { useState, useEffect, useRef, useCallback, useLayoutEffect } from "react";
import { supabase } from "../supabase";
import { envoyerEmailApi } from "../emailApi";
import { JOURS, JOURS_JS, COULEURS_PALETTE, STATUTS, THEMES, emptyCell, emptyCommande, parseTachesFromPlanifie, DEFAULT_OUVRIERS, DEFAULT_CHANTIERS, LOGO_RENO_H, LOGO_RENO_V, getCurrentWeek, getWeekId, getTodayJour, FONT, RADIUS, SPACING, SEMANTIC, PROFERO_YELLOW, LOTS_DEFAUT } from "../constants";
import { Icon } from "../ui";
import { estChantierNosEquipes } from "./chantierNosEquipes";
import { profilSemaine, libelleRythme, getISOWeek, fmtHeures } from "../rythmeSemaine";
import {
  Check, X, Clock, Camera, Plus, Minus, RotateCw, ShoppingCart, Car,
  ClipboardList, AlertTriangle, MessageSquare, Zap, Users, BarChart3,
  Send, Pencil, ChevronRight, Sparkles, FileText, Coffee, Smile,
  Hourglass, Calendar, RefreshCw, LogOut, ImagePlus, ListPlus, Trash2, Mic,
} from "lucide-react";
import BesoinCommandeDrawer from "./BesoinCommandeDrawer";
// Socle commun aux deux formulaires (ancien et bêta v2) : quelles tâches
// partent, total de la journée, un rapport par chantier, écriture des lignes.
import {
  aReprendreIntacte, filtrerTachesRemplies, filtrerIndirectesRemplies, filtrerIndirectesInvalides,
  totalJournee, cibleAtteinte, construireRapports, serialiserLigneV1, COLONNES_FACULTATIVES,
} from "./compteRenduEnvoi";
// Formulaire bêta « cr_v2 » (Admin → Collaborateurs → « Bêta : Nouveau compte rendu »).
import {
  FORMULAIRE_V2, serialiserLigneV2, finaliserLignesV2, brouillonV2VersV1, preremplirDurees,
  colonnesRapportV2, etatEnvoi, resumeManques, fmtMinutes, ajouterDepuisPhasage, carteRetirable, ORIGINE_LIBRE,
  ORIGINE_NOUVELLE, ligneNouvelleTache, modifierNouvelleTache, texteProposition, photosAutres, majPhotosAutres,
} from "./compteRenduV2";
import { explicationComplete } from "./motifsCompteRendu";
// Cible du jour moins les absences saisies dans Réglages → Ressources (même
// calcul que le garde-fou de validation du conducteur).
import { cibleJourneeOuvrier, ressourceDeLOuvrier } from "./cibleJourneeOuvrier";
import { fmtQuantite } from "./suiviQuantite";
import TacheCarteV2 from "./TacheCarteV2";
import PanneauAutreChose from "./PanneauAutreChose";
// Nouveau parcours (CR-3), PARCOURS UNIQUE depuis CR-6 : la liste des tâches
// prévues s'affiche tout de suite (heures préremplies, état choisi par
// l'ouvrier, prévu en simple repère), « J'ai fait autre chose » ouvre le
// phasage et AJOUTE des tâches, une ligne du planning non liée propose la
// tâche la plus probable, collègues. Réglage Admin cr_parcours_v3 (éteint =
// formulaire v2 d'avant, inchangé).
import {
  parcoursActif, etatAttenduCeSoir, estLignePrevue, phrasePrevu, finaliserParcours, ajouterChoixPhasage,
  reprendreBrouillonParcours, tachesPourLiaison, propositionsLiaison, lierLigneATache, creerTacheDepuisLigne,
  ligneTacheCreee, declarationsParTache, confirmerCollegue, contesterCollegue, serialiserLigneV3,
  minutesJourneeTaches, appliquerFrise, messageRetour, CODE_PARCOURS_V3,
} from "./compteRenduV3";
import { suiviDepuisInfo } from "./compteRenduV2";
import { EnteteParcours, PhasageMobileCR, FriseHoraire, memoriserPhasage, phasageMemorise } from "./ParcoursCompteRendu";
// Dictée et préremplissage par l'IA (CR-4) : l'IA propose, l'ouvrier relit et
// envoie ; le texte dicté d'origine part toujours avec le compte rendu.
import { EcranDictee, BoutonMicro } from "./DicteeCompteRendu";
import {
  preparerEntreeDictee, validerSortieDictee, appliquerPropositions, dicteeAEnvoyer, TACHE_IA_DICTEE, TEXTE_MIN,
} from "./dicteeCrV1";
import { construireArbre } from "./phasageMobileV1";

// ─── THÈME LIGHT CHANTIER ─────────────────────────────────────────────────────
// Palette claire (lisibilité extérieure pour les ouvriers en plein soleil)
// alignée sur le design system Profero (jaune accent, FONT/RADIUS partagés).
const T = {
  bg:        "#f4f6fa",
  surface:   "#ffffff",
  card:      "#ffffff",
  cardAlt:   "#fafbfd",
  border:    "#e0e4ef",
  borderHover:"#c0c8d8",
  text:      "#1a1f2e",
  textSub:   "#5a6478",
  textMuted: "#8a9ab0",
  accent:    PROFERO_YELLOW,
  accentText:"#1a1f2e",
  // sémantique (du design system SEMANTIC)
  success:   SEMANTIC.success.color,
  successBg: SEMANTIC.success.bg,
  successBd: SEMANTIC.success.border,
  warning:   SEMANTIC.warning.color,
  warningBg: SEMANTIC.warning.bg,
  warningBd: SEMANTIC.warning.border,
  danger:    SEMANTIC.danger.color,
  dangerBg:  SEMANTIC.danger.bg,
  dangerBd:  SEMANTIC.danger.border,
  info:      SEMANTIC.info.color,
  infoBg:    SEMANTIC.info.bg,
  infoBd:    SEMANTIC.info.border,
};

// Tâche « À reprendre » jamais touchée : voir aReprendreIntacte dans
// compteRenduEnvoi.mjs (le formulaire n'en ajoute plus depuis le 28/09/2026 ;
// seul un brouillon plus ancien peut encore en contenir).

// ─── HELPER EMAIL ─────────────────────────────────────────────────────────────
// Passe par /api/send-email (Vercel serverless) au lieu d'appeler Resend
// directement : permet d'utiliser le from vérifié (@groupe-profero.com via
// RESEND_FROM env var) au lieu de onboarding@resend.dev qui finit en spam.
async function sendRapportEmail(rapport, chantierNom) {
  const tachesHtml = rapport.taches.map(t => {
    // ⛔ = « Bloqué » (formulaire v2). L'explication = la remarque (ancien
    // formulaire, inchangé) ou le libellé du motif + précision (v2).
    const icon = t.bloque ? "⛔" : t.statut==="faite"?"✅":t.statut==="en_cours"?"🔄":"❌";
    return `<tr>
      <td style="padding:8px;border-bottom:1px solid #eee">${icon} <strong>${t.planifie}</strong></td>
      <td style="padding:8px;border-bottom:1px solid #eee;text-align:center;color:#5b8af5;font-weight:700">${t.heures_reelles||0}h</td>
      <td style="padding:8px;border-bottom:1px solid #eee;text-align:center;color:#8b5cf6;font-weight:700">${t.avancement||0}%</td>
      <td style="padding:8px;border-bottom:1px solid #eee;color:#666">${[t.origine === ORIGINE_NOUVELLE ? texteProposition(t.proposition) : "", t.quantite_jour != null && t.unite ? `Posé : ${fmtQuantite(t.quantite_jour)} ${t.unite}` : "", t.photo_apres_manquante ? "Photo « après » manquante" : "", explicationComplete(t)].filter(Boolean).join(" — ")||"—"}</td>
    </tr>`;
  }).join("");
  const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto">
    <div style="background:#1a1f2e;padding:20px;border-radius:8px 8px 0 0">
      <h2 style="color:#fff;margin:0">Compte rendu — ${rapport.ouvrier}</h2>
      <p style="color:#9aa5c0;margin:6px 0 0">${rapport.chantier_nom} · ${rapport.date_rapport}</p>
    </div>
    <div style="background:#f9f9f9;padding:20px;border-radius:0 0 8px 8px">
      <table style="width:100%;border-collapse:collapse">
        <thead><tr>
          <th style="text-align:left;padding:8px;border-bottom:2px solid #ddd">Tâche</th>
          <th style="text-align:center;padding:8px;border-bottom:2px solid #ddd">Durée</th>
          <th style="text-align:center;padding:8px;border-bottom:2px solid #ddd">Avancement</th>
          <th style="text-align:left;padding:8px;border-bottom:2px solid #ddd">Remarque</th>
        </tr></thead>
        <tbody>${tachesHtml}</tbody>
      </table>
      ${rapport.remarque?`<div style="margin-top:16px;padding:12px;background:#fff;border-radius:6px;border-left:4px solid #5b8af5">
        <strong>Remarque générale :</strong><br>${rapport.remarque}
      </div>`:""}
    </div>
  </div>`;
  // Sans session (formulaire public /rapport), le serveur n'accepte ce mail
  // que vers sa liste blanche interne (api/_lib/autorisationEmail.js) : un
  // destinataire ajouté ici sans l'y ajouter serait refusé.
  const res = await envoyerEmailApi({
    to:["suivi.chantier@groupe-profero.com", "loris.bessonneau@groupe-profero.com"],
    subject:`CR ${rapport.ouvrier} — ${chantierNom} — ${rapport.date_rapport}`,
    html,
  }, { source: "rapport" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
}


// ─── COMPRESSION PHOTO ────────────────────────────────────────────────────────
// Les photos de chantier sont énormes (10-20 Mo) et échouent sur mauvaise
// connexion. On redimensionne (max 1600px) + réencode en JPEG qualité 0.7 avant
// upload. Tout échec renvoie le fichier original (jamais bloquant).
export async function compressImage(file, maxDim = 1600, quality = 0.7) {
  if (!file?.type?.startsWith("image/")) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 1_500_000) { bitmap.close?.(); return file; }
    const w = Math.round(bitmap.width * scale), h = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    canvas.getContext("2d").drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const blob = await new Promise(res => canvas.toBlob(res, "image/jpeg", quality));
    if (!blob || blob.size >= file.size) return file; // aucun gain → on garde l'original
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch { return file; }
}

// ─── HELPER UPLOAD PHOTO ──────────────────────────────────────────────────────
// Renvoie { url, path } en cas de succès (path = chemin dans le bucket, utilisé
// par « Préparer le chantier »), { error } en cas d'échec (au lieu de
// retourner null silencieusement) — pour que l'UI puisse afficher l'erreur.
export async function uploadRapportPhoto(file, pathPrefix) {
  try {
    const toUpload = await compressImage(file);
    const ext = (toUpload.name.split(".").pop() || "jpg").toLowerCase();
    const safe = `${Date.now()}_${Math.random().toString(36).slice(2,8)}.${ext}`;
    const path = `${pathPrefix}/${safe}`;
    const { error } = await supabase.storage.from("photos").upload(path, toUpload, { upsert: false });
    if (error) { console.error("upload photo:", error); return { error: error.message || "Erreur upload" }; }
    const { data } = supabase.storage.from("photos").getPublicUrl(path);
    if (!data?.publicUrl) return { error: "URL publique introuvable" };
    return { url: data.publicUrl, path };
  } catch (e) {
    console.error("upload photo (catch):", e);
    return { error: e.message || "Erreur réseau" };
  }
}

// ─── COMPOSANT PHOTOS PICKER ──────────────────────────────────────────────────
export function PhotosPicker({ photos, onChange, pathPrefix, color="#5b8af5", label="Photos" }) {
  const [uploading, setUploading] = useState(0);
  const [errors, setErrors] = useState([]); // [{ name, msg }]
  const cameraRef = React.useRef(null); // capture="environment" → ouvre l'appareil photo
  const galleryRef = React.useRef(null); // pas de capture → galerie / fichiers

  const onFiles = async (files, sourceRef) => {
    const arr = Array.from(files || []);
    if (arr.length === 0) return;
    setErrors([]);
    setUploading(arr.length);
    const urls = [];
    const newErrors = [];
    for (const f of arr) {
      const res = await uploadRapportPhoto(f, pathPrefix);
      if (res.url) urls.push(res.url);
      else newErrors.push({ name: f.name, msg: res.error });
      setUploading(n => n - 1);
    }
    if (urls.length > 0) onChange([...(photos || []), ...urls]);
    if (newErrors.length > 0) setErrors(newErrors);
    if (sourceRef?.current) sourceRef.current.value = "";
  };

  const remove = (i) => onChange((photos || []).filter((_, idx) => idx !== i));

  return (
    <div>
      <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:8,flexWrap:"wrap"}}>
        <span style={{display:"inline-flex",alignItems:"center",gap:5,fontSize:FONT.xs.size,fontWeight:700,letterSpacing:1.5,textTransform:"uppercase",color}}>
          <Icon as={Camera} size={12} strokeWidth={2.2}/>
          {label}{(photos?.length||0) > 0 ? ` · ${photos.length}` : ""}
        </span>
        {uploading > 0 && (
          <span style={{display:"inline-flex",alignItems:"center",gap:4,fontSize:FONT.sm.size,color:T.warning,fontWeight:600}}>
            <Icon as={RotateCw} size={11} strokeWidth={2.2} style={{animation:"spin 1s linear infinite"}}/>
            Upload… {uploading}
          </span>
        )}
      </div>
      {errors.length > 0 && (
        <div style={{
          background:T.dangerBg,border:`1px solid ${T.dangerBd}`,
          borderRadius:RADIUS.lg,padding:"8px 10px",marginBottom:8,fontSize:FONT.sm.size,color:T.danger,
        }}>
          <div style={{fontWeight:700,marginBottom:4,display:"flex",alignItems:"center",gap:5}}>
            <Icon as={AlertTriangle} size={12} strokeWidth={2.2}/>
            {errors.length} photo{errors.length>1?"s":""} non envoyée{errors.length>1?"s":""}
          </div>
          {errors.slice(0,3).map((e,i) => (
            <div key={i} style={{fontSize:FONT.xs.size+1,opacity:0.85,marginTop:2}}>
              • {e.name} — {e.msg}
            </div>
          ))}
          {errors.length > 3 && <div style={{fontSize:FONT.xs.size+1,opacity:0.8,marginTop:2}}>+ {errors.length-3} autres</div>}
          <button onClick={()=>{setErrors([]); galleryRef.current?.click();}} style={{
            marginTop:6,padding:"5px 10px",borderRadius:RADIUS.md,border:`1px solid ${T.danger}`,
            background:"transparent",color:T.danger,fontSize:FONT.xs.size+1,fontWeight:700,cursor:"pointer",fontFamily:"inherit",
            display:"inline-flex",alignItems:"center",gap:5,
          }}>
            <Icon as={RotateCw} size={11} strokeWidth={2.2}/>
            Réessayer
          </button>
        </div>
      )}
      <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
        {(photos || []).map((url, i) => (
          <div key={i} style={{position:"relative",width:72,height:72,borderRadius:RADIUS.lg,overflow:"hidden",
            border:`1.5px solid ${color}33`,background:T.bg}}>
            <img src={url} alt="" style={{width:"100%",height:"100%",objectFit:"cover",display:"block"}}
              onClick={()=>window.open(url,"_blank")} />
            <button onClick={()=>remove(i)} style={{position:"absolute",top:2,right:2,
              background:"rgba(0,0,0,0.6)",border:"none",color:"#fff",borderRadius:"50%",
              width:22,height:22,cursor:"pointer",padding:0,
              display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"inherit"}}>
              <Icon as={X} size={12} strokeWidth={2.5}/>
            </button>
          </div>
        ))}
        {/* Bouton appareil photo */}
        <label style={{
          width:72,height:72,borderRadius:RADIUS.lg,border:`1.5px dashed ${color}66`,cursor:"pointer",
          display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:3,
          background:`${color}0A`,color,fontSize:FONT.xs.size,fontWeight:600,fontFamily:"inherit",
          textAlign:"center",lineHeight:1.1,padding:"4px",
        }}>
          <Icon as={Camera} size={22} strokeWidth={2.2}/>
          <span>Photo</span>
          <input ref={cameraRef} type="file" accept="image/*" multiple capture="environment"
            onChange={e=>onFiles(e.target.files, cameraRef)} style={{display:"none"}} />
        </label>
        {/* Bouton importer depuis le téléphone */}
        <label style={{
          width:72,height:72,borderRadius:RADIUS.lg,border:`1.5px dashed ${color}66`,cursor:"pointer",
          display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:3,
          background:`${color}0A`,color,fontSize:FONT.xs.size,fontWeight:600,fontFamily:"inherit",
          textAlign:"center",lineHeight:1.1,padding:"4px",
        }}>
          <Icon as={ImagePlus} size={22} strokeWidth={2.2}/>
          <span>Importer</span>
          <input ref={galleryRef} type="file" accept="image/*" multiple
            onChange={e=>onFiles(e.target.files, galleryRef)} style={{display:"none"}} />
        </label>
      </div>
    </div>
  );
}

// ─── PAGE RAPPORT MOBILE ──────────────────────────────────────────────────────
// variante : "v1" (formulaire historique, défaut, toujours utilisé par le
// formulaire public) ou "v2" (bêta « cr_v2 », espace ouvrier seulement).
// Les deux partagent tout le socle : chargement, brouillon, rattrapage, cible,
// trajets, heures indirectes, paniers, photos et envoi fiabilisé.
// onOuvrirCommande : ouvre l'onglet Commande de l'espace ouvrier (lien
// « Faire la demande de matériel » d'une tâche bloquée — navigation seule).
function PageRapportMobile({ prenomFige = null, embedded = false, preview = false, variante = "v1", onOuvrirCommande = null }) {
  const estV2 = variante === FORMULAIRE_V2;
  // prenomFige : quand fourni (espace ouvrier authentifié), le prénom vient de
  // la session → on saute l'étape "c'est qui ?" et on masque le bouton Changer.
  const [step, setStep]             = useState(prenomFige ? "rapport" : "login"); // login | rapport | done
  const [ouvrier, setOuvrier]       = useState(() => prenomFige || localStorage.getItem("mon_prenom") || "");
  const [chantiers, setChantiers]   = useState([]);
  const [ouvriers, setOuvriers]     = useState(DEFAULT_OUVRIERS);
  const [taches, setTaches]         = useState([]);
  const [trajetMatin, setTrajetMatin] = useState(""); // minutes (string pour input)
  const [trajetSoir, setTrajetSoir]   = useState(""); // minutes (string pour input)
  // Heures indirectes (P7) : non productives, rattachées à un chantier mais à
  // aucune tâche vendue. Format : [{ motif, heures, chantier_id }]. Le conducteur
  // les retrouve pré-remplies dans l'écran de validation et peut compléter.
  const [heuresIndirectes, setHeuresIndirectes] = useState([]);
  const [remarque, setRemarque]     = useState("");
  const [paniers, setPaniers]       = useState({});      // { chantier_id: { articleId: {article, qty} } }
  const [besoinDrawer, setBesoinDrawer] = useState(null); // chantier_id du drawer ouvert
  const [photosChantier, setPhotosChantier] = useState({}); // { chantier_id: [url, ...] }
  // CR-4 : photo de la zone en fin de journée (recommandée, jamais exigée) —
  // { chantier_id: [url] } ; envoyée AUSSI dans photos_chantier.
  const [photosFin, setPhotosFin] = useState({});
  // CR-4 : texte raconté (toujours conservé tel quel) + reformulation.
  //   { texte, source: "micro"|"clavier", remarqueReformulee, relue, prerempli }
  const [dictee, setDictee] = useState(null);
  const [analyseDictee, setAnalyseDictee] = useState({ etat: "attente" });
  const [candidatsDictee, setCandidatsDictee] = useState(() => new Map());
  const [besoinRecherche, setBesoinRecherche] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // Accordéon des tâches (mode embarqué only) : index de la tâche ouverte (une
  // seule à la fois → limite le scroll). null = tout replié.
  const [openTache, setOpenTache] = useState(null);
  const accordionInitRef = useRef(false);
  // Sections repliées en mode embarqué (page condensée, moins de scroll).
  const [showIndirectes, setShowIndirectes] = useState(false);
  const [openChantierPhotos, setOpenChantierPhotos] = useState({});
  // Repli au niveau du bloc chantier (embarqué). true = replié.
  const [collapsedChantiers, setCollapsedChantiers] = useState({});
  const chantierInitRef = useRef(false);
  // Bandeau "connectez-vous" du formulaire public, piloté par planning_config.
  const [espaceActif, setEspaceActif] = useState(false);
  const [planData, setPlanData]     = useState(null);
  // Brouillon : persistance locale pour que les saisies survivent à un refresh
  // et que l'ouvrier puisse compléter le formulaire tout au long de la journée.
  // Clé = ouvrier + date → un brouillon distinct par personne et par jour.
  const [brouillonRepris, setBrouillonRepris] = useState(false);
  const [lastSaved, setLastSaved]   = useState(null);
  // Brouillon commencé dans le formulaire v2 puis relu par l'ancien (case
  // décochée en cours de journée) : motifs recopiés en texte, on le signale.
  const [brouillonConverti, setBrouillonConverti] = useState(false);
  // Mesure (v2) : heure de la première saisie de la journée, gardée dans le
  // brouillon et écrite sur le rapport (saisie_debut_le).
  const [saisieDebut, setSaisieDebut] = useState(null);
  const touche = () => setSaisieDebut(s => s || new Date().toISOString());
  // v2 : panneau « J'ai fait autre chose » (tâche choisie dans le phasage).
  const [panneauAutreChose, setPanneauAutreChose] = useState(false);
  // v2 : « Modifier » une nouvelle tâche proposée ({ idx, chantierId, ligne }).
  const [editionNouvelle, setEditionNouvelle] = useState(null);
  // v2 : l'ouvrier a touché « Valider mon compte rendu » alors qu'il reste des
  // choses à compléter → les cartes incomplètes sont entourées de rouge.
  const [montrerManques, setMontrerManques] = useState(false);
  // v2 : tâche tout juste ajoutée (phasage, nouvelle tâche, texte libre). Dès
  // que le panneau est refermé, on la MONTRE : son chantier se déplie, la page
  // défile jusqu'à elle, la carte s'entoure de vert et un bandeau confirme
  // l'ajout — avant, la carte arrivait en bas d'un groupe parfois replié et
  // l'ouvrier croyait qu'il ne s'était rien passé.
  const [aMontrer, setAMontrer] = useState(null);       // { idx, nom }
  const [surbrillance, setSurbrillance] = useState(null); // idx de la carte mise en avant
  const [toastAjout, setToastAjout] = useState(null);   // texte du bandeau
  // v2 : infos des tâches du jour lues par la RPC ouvrier_mes_phases (chemin
  // Phase › Ouvrage, heures vendues / validées / en attente, dernier motif de
  // dépassement), par tache_id. infosEtat : chargement | ok | indisponible.
  const [infosParTache, setInfosParTache] = useState({});
  const [infosEtat, setInfosEtat] = useState("chargement");
  // ── Nouveau parcours (CR-3) ──────────────────────────────────────────────
  // Réglage lu via ouvrier_journee_cr (dernière valeur gardée sur le
  // téléphone pour fonctionner sans réseau).
  const [parcoursCfg, setParcoursCfg] = useState(() => {
    try { return JSON.parse(localStorage.getItem(CODE_PARCOURS_V3) || "null"); } catch { return null; }
  });
  const parcoursOn = estV2 && parcoursActif(parcoursCfg);
  // detail (la liste) | phasage | dictee. Parcours unique (CR-6) : plus
  // d'écran d'accueil à deux boutons ni d'écran « pas faites ».
  const [ecran, setEcran] = useState("detail");
  // Ligne du planning non liée en cours de rattachement : { idx, creer }.
  const [liaisonEnCours, setLiaisonEnCours] = useState(null);
  // Phasage des chantiers du jour (réponse ouvrier_mes_phases), pour proposer
  // la tâche la plus probable d'une ligne du planning non liée.
  const [phasagesJour, setPhasagesJour] = useState({});
  const [journee, setJournee] = useState({});         // { chantier_id: réponse ouvrier_journee_cr }
  const [journeeEtat, setJourneeEtat] = useState("chargement");
  const [friseOuverte, setFriseOuverte] = useState(false);
  const [friseOption, setFriseOption] = useState(false); // réglage de l'ouvrier, désactivé par défaut
  const [dernierEnvoi, setDernierEnvoi] = useState(null);
  // v2 : téléphone hors ligne ? (photo « après » non exigée : la ligne part
  // marquée photo_apres_manquante / photo_apres_hors_connexion).
  const [horsConnexion, setHorsConnexion] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);
  useEffect(() => {
    const maj = () => setHorsConnexion(typeof navigator !== "undefined" && navigator.onLine === false);
    window.addEventListener("online", maj);
    window.addEventListener("offline", maj);
    return () => { window.removeEventListener("online", maj); window.removeEventListener("offline", maj); };
  }, []);
  // Heures attendues par jour — config Admin (clé planning_config "heures_par_jour").
  // Le défaut local sert de fallback tant que la config n'est pas chargée.
  const HEURES_PAR_JOUR_DEFAUT = { "Lundi": 10, "Mardi": 10, "Mercredi": 10, "Jeudi": 9, "Vendredi": 9 };
  const [heuresParJour, setHeuresParJour] = useState(HEURES_PAR_JOUR_DEFAUT);

  // ── Date du compte rendu ─────────────────────────────────────────────────
  // Aujourd'hui par défaut ; en mode « rattrapage » (compte rendu d'un jour
  // ouvré récent jamais envoyé — espace ouvrier uniquement), toutes les
  // dérivées suivent la date choisie : clé de brouillon (le brouillon du jour
  // manqué est retrouvé tel quel), semaine/jour du planning, cible d'heures,
  // date_rapport à l'envoi. On ne modifie jamais un rapport existant.
  const [dateRattrapage, setDateRattrapage] = useState(null); // "YYYY-MM-DD" | null
  const enRattrapage = !!dateRattrapage;
  const today    = enRattrapage ? new Date(`${dateRattrapage}T12:00:00`) : new Date();
  const dateStr  = today.toLocaleDateString("fr-FR",{weekday:"long",day:"numeric",month:"long"});
  const dateKey  = today.toLocaleDateString("fr-FR");
  const {year, week} = enRattrapage ? getISOWeek(today) : getCurrentWeek();
  const weekId   = getWeekId(year, week);
  const JOURS_SEMAINE = ["Dimanche","Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi"];
  const todayJour = enRattrapage
    ? (today.getDay() >= 1 && today.getDay() <= 5 ? JOURS_SEMAINE[today.getDay()] : null)
    : getTodayJour();
  // Cible d'heures du jour. Priorités :
  //  1. exception à la date du jour (férié, pont… — config Admin, 0 h valide) ;
  //  2. profil de la semaine selon le rythme 4j/5j (src/rythmeSemaine.js) —
  //     0 h le vendredi des semaines impaires ; avant la rentrée du 24/08/2026,
  //     le profil retombe sur l'ancienne config Admin "heures_par_jour".
  //  puis on retire les absences de l'ouvrier (Réglages → Ressources).
  const todayISO = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,"0")}-${String(today.getDate()).padStart(2,"0")}`;
  const excHeures  = parseFloat(heuresParJour?.exceptions?.[todayISO]);
  const baseHeures = todayJour ? parseFloat(profilSemaine(year, week, heuresParJour)[todayJour]) : NaN;
  const heuresJourEntreprise = Number.isFinite(excHeures) ? excHeures
    : Number.isFinite(baseHeures) ? baseHeures
    : (HEURES_PAR_JOUR_DEFAUT[todayJour] || 10);
  // Absences de l'ouvrier (planning_resource_events). etat : chargement | ok |
  // sans_fiche (aucune fiche ressource reliée à ce prénom) | indisponible.
  const [absencesJour, setAbsencesJour] = useState({ etat: "chargement", resourceId: null, evenements: [] });
  const cibleJour = cibleJourneeOuvrier({
    heuresJour: heuresJourEntreprise,
    evenements: absencesJour.evenements, resourceId: absencesJour.resourceId, dateISO: todayISO,
  });
  const cibleHeures = cibleJour.cible;
  // Jour ouvré sans heures attendues (vendredi de semaine 4 jours, férié,
  // absence toute la journée) : bandeau à la place du compteur de journée.
  const jourNonTravaille = !!todayJour && cibleHeures === 0;

  // Load config + planning
  useEffect(() => {
    const load = async () => {
      const { data: cfg } = await supabase.from("planning_config").select("*");
      if (cfg?.length) {
        cfg.forEach(r => {
          if (r.key === "chantiers") setChantiers(r.value);
          if (r.key === "ouvriers")  setOuvriers(r.value);
          if (r.key === "heures_par_jour" && r.value) setHeuresParJour({ ...HEURES_PAR_JOUR_DEFAUT, ...r.value });
          if (r.key === "espace_ouvrier_actif") setEspaceActif(r.value === true);
        });
      }
    };
    load();
  }, []);

  // Absences de l'ouvrier : sa fiche ressource (compte lié, sinon prénom) puis
  // ses indisponibilités actives. Un ouvrier connecté ne lit que les siennes (RLS).
  useEffect(() => {
    const nom = ouvrier.trim();
    if (step !== "rapport" || !nom) return;
    let annule = false;
    setAbsencesJour({ etat: "chargement", resourceId: null, evenements: [] });
    (async () => {
      try {
        const { data: { session } = {} } = await supabase.auth.getSession();
        const rRes = await supabase.from("planning_resources").select("id,nom_planning,auth_user_id");
        if (rRes.error) throw rRes.error;
        const res = ressourceDeLOuvrier(rRes.data, { authUserId: session?.user?.id || null, prenom: nom });
        if (!res) { if (!annule) setAbsencesJour({ etat: "sans_fiche", resourceId: null, evenements: [] }); return; }
        const eRes = await supabase.from("planning_resource_events")
          .select("id,resource_id,type,date_debut,date_fin,toute_journee,heures_indisponibles,motif,actif")
          .eq("resource_id", res.id).eq("actif", true);
        if (eRes.error) throw eRes.error;
        if (!annule) setAbsencesJour({ etat: "ok", resourceId: res.id, evenements: eRes.data || [] });
      } catch (e) {
        console.warn("Absences de l'ouvrier :", e);
        if (!annule) setAbsencesJour({ etat: "indisponible", resourceId: null, evenements: [] });
      }
    })();
    return () => { annule = true; };
  }, [step, ouvrier, todayISO]);

  // ── Brouillon : helpers + autosave ──────────────────────────────────────────
  const brouillonKey = (nom, date) => `cr_brouillon::${nom}::${date}`;

  const effacerBrouillon = () => {
    const nom = ouvrier.trim();
    if (!nom) return;
    try { localStorage.removeItem(brouillonKey(nom, dateKey)); } catch {}
  };

  // Autosave dès qu'on est en étape rapport et qu'on a un ouvrier.
  useEffect(() => {
    if (step !== "rapport") return;
    const nom = ouvrier.trim();
    if (!nom) return;
    // Ne rien sauvegarder tant que les tâches ne sont pas chargées : sinon, en
    // mode embarqué (étape "rapport" dès le montage), l'autosave écraserait le
    // brouillon existant par un brouillon vide avant même le chargement.
    if (!taches.length) return;
    try {
      const payload = {
        taches, trajetMatin, trajetSoir, heuresIndirectes, remarque,
        paniers, photosChantier, planData, photosFin, dictee,
        ts: Date.now(),
        // Version du formulaire qui a écrit le brouillon : si la case bêta
        // change en cours de journée, l'autre formulaire sait le relire.
        // Parcours unique : l'écran rouvert est toujours la liste.
        ...(estV2 ? { version: FORMULAIRE_V2, saisieDebut, parcours: { ecran: "detail", unique: true } } : {}),
      };
      localStorage.setItem(brouillonKey(nom, dateKey), JSON.stringify(payload));
      setLastSaved(new Date());
    } catch (e) {
      // QuotaExceeded ou JSON.stringify circular → on log mais on ne bloque pas
      console.warn("Sauvegarde brouillon:", e);
    }
  }, [step, ouvrier, dateKey, taches, trajetMatin, trajetSoir, heuresIndirectes, remarque, paniers, photosChantier, planData, estV2, saisieDebut, photosFin, dictee]);

  const repartirDeZero = () => {
    effacerBrouillon();
    setBrouillonRepris(false);
    setTrajetMatin("");
    setTrajetSoir("");
    setHeuresIndirectes([]);
    setRemarque("");
    setPaniers({});
    setPhotosChantier({});
    setPhotosFin({}); setDictee(null); setAnalyseDictee({ etat: "attente" });
    setLastSaved(null);
    setSaisieDebut(null);
    setBrouillonConverti(false);
    setEcran("detail"); setLiaisonEnCours(null);
    loadTaches(ouvrier.trim());
  };

  // Quand ouvrier confirmé, charge ses tâches du jour.
  // loadSeqRef : un changement de date de rapport (rattrapage) invalide tout
  // chargement encore en vol — sinon les tâches d'un jour pourraient s'afficher
  // (et être brouillonnées) sous la date d'un autre.
  const loadTaches = async (nom) => {
    const seq = ++loadSeqRef.current;
    if (!todayJour) { setStep("rapport"); return; }
    const { data: cells } = await supabase
      .from("planning_cells").select("*").eq("week_id", weekId);

    const { data: cfg } = await supabase.from("planning_config").select("*");
    let chantiersData = DEFAULT_CHANTIERS;
    if (cfg?.length) { const c=cfg.find(r=>r.key==="chantiers"); if(c) chantiersData=c.value; }

    const tachesInit = [];
    (cells||[]).forEach(cell => {
      if (cell.jour !== todayJour) return;
      if (!(cell.ouvriers||[]).includes(nom)) return;
      const ch = chantiersData.find(c => c.id === cell.chantier_id);

      if (cell.taches && cell.taches.length > 0) {
        cell.taches.forEach(t => {
          if (!t.text?.trim()) return;
          const pourTout = !t.ouvriers || t.ouvriers.length === 0;
          const pourMoi  = (t.ouvriers||[]).includes(nom);
          if (pourTout || pourMoi) {
            tachesInit.push({
              chantier_id: cell.chantier_id,
              chantier_nom: ch?.nom || cell.chantier_id,
              chantier_couleur: ch?.couleur || "#c8d8f0",
              planifie: t.text,
              tache_id: t.tache_id || null,
              phase_id: t.phase_id || null,
              statut: null, remarque: "",
              pourTout,
              // v2 : durée prévue au planning pour cette personne (champ
              // `duree` de la ligne, par ouvrier) — affichée, préremplie, et
              // gardée sur la ligne envoyée pour la mesure.
              ...(estV2 && parseFloat(t.duree) > 0 ? { heures_prevues: parseFloat(t.duree) } : {}),
            });
          }
        });
      } else if (cell.planifie?.trim()) {
        cell.planifie.split("\n").filter(l=>l.trim()).forEach(ligne => {
          tachesInit.push({
            chantier_id: cell.chantier_id,
            chantier_nom: ch?.nom || cell.chantier_id,
            chantier_couleur: ch?.couleur || "#c8d8f0",
            planifie: ligne.trim(),
            statut: null, remarque: "", pourTout: true,
          });
        });
      }
    });

    // Seules les tâches attribuées CE jour-là figurent au compte rendu. Les
    // tâches « À reprendre » (en retard au phasage) n'y sont plus ajoutées
    // (décision du 28/09/2026) : elles restent visibles sur le dashboard
    // ouvrier, et le bureau les replanifie s'il le faut.

    if (seq !== loadSeqRef.current) return; // date changée entre-temps
    setPlanData({ chantiersData });
    setTaches(estV2 ? preremplirDurees(tachesInit) : tachesInit);
    setEcran("detail"); setLiaisonEnCours(null);
    setStep("rapport");
  };

  const confirmerPrenom = () => {
    if (!ouvrier.trim()) return;
    const nom = ouvrier.trim();
    localStorage.setItem("mon_prenom", nom);
    // Tente de restaurer un brouillon du jour pour cet ouvrier.
    // Si présent : on saute le rechargement du planning et on reprend tel quel.
    try {
      const raw = localStorage.getItem(brouillonKey(nom, dateKey));
      const b = raw ? JSON.parse(raw) : null;
      // Un brouillon commencé avant le 28/09/2026 peut encore contenir des
      // tâches « À reprendre » : on retire celles que l'ouvrier n'a pas touchées.
      let tachesBrouillon = Array.isArray(b?.taches) ? b.taches.filter(t => !aReprendreIntacte(t)) : [];
      // Brouillon écrit par le formulaire v2 et relu par l'ancien (case bêta
      // décochée en cours de journée) : les motifs deviennent du texte dans la
      // remarque, rien n'est perdu, et on prévient l'ouvrier.
      const venaitDuV2 = b?.version === FORMULAIRE_V2;
      if (venaitDuV2 && !estV2) tachesBrouillon = brouillonV2VersV1(tachesBrouillon);
      // On ne reprend le brouillon que s'il contient réellement des tâches : un
      // brouillon vide (ex. sauvé avant le chargement du planning) ne doit pas
      // masquer les tâches du jour.
      if (tachesBrouillon.length > 0) {
        setBrouillonConverti(venaitDuV2 && !estV2);
        setSaisieDebut(estV2 ? (b.saisieDebut || null) : null);
        setTaches(tachesBrouillon);
        setTrajetMatin(b.trajetMatin || "");
        setTrajetSoir(b.trajetSoir || "");
        setHeuresIndirectes(Array.isArray(b.heuresIndirectes) ? b.heuresIndirectes : []);
        setRemarque(b.remarque || "");
        setPaniers(b.paniers || {});
        setPhotosChantier(b.photosChantier || {});
        setPhotosFin(b.photosFin || {});
        setDictee(b.dictee && typeof b.dictee === "object" ? b.dictee : null);
        if (b.planData) setPlanData(b.planData);
        setBrouillonRepris(true);
        // Brouillon de l'ancien parcours (écran / branche / tâches choisies) ou
        // du formulaire v2 : il s'ouvre sur la liste, chaque ligne telle quelle.
        setEcran(reprendreBrouillonParcours({ taches: tachesBrouillon }).ecran); setLiaisonEnCours(null);
        setStep("rapport");
        return;
      }
    } catch (e) {
      console.warn("Brouillon corrompu, on recharge depuis le planning:", e);
    }
    // Pas de brouillon : on reset les états locaux pour éviter qu'un changement
    // d'ouvrier (bouton "Changer") n'hérite des trajets/paniers/etc. du précédent.
    setBrouillonRepris(false);
    setBrouillonConverti(false);
    setSaisieDebut(null);
    setTrajetMatin("");
    setTrajetSoir("");
    setHeuresIndirectes([]);
    setRemarque("");
    setPaniers({});
    setPhotosChantier({});
    setPhotosFin({}); setDictee(null); setAnalyseDictee({ etat: "attente" });
    setLastSaved(null);
    loadTaches(nom);
  };

  // Mode embarqué : prénom figé depuis la session → on enchaîne directement sur
  // le chargement des tâches du jour (équivalent d'un "confirmer prénom" auto).
  useEffect(() => {
    if (prenomFige) confirmerPrenom();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prenomFige]);

  // ── Rattrapage d'un compte rendu manqué (espace ouvrier uniquement) ────────
  // Détecte le jour ouvré le plus récent où l'ouvrier avait du planning mais
  // n'a envoyé aucun rapport (envoi raté, oubli…). Les lectures sont filtrées
  // par la RLS (ses cellules, ses rapports) ; sur le formulaire public anon,
  // rapports n'est pas lisible → détection inerte, comportement inchangé.
  const [rattrapageDispo, setRattrapageDispo] = useState(null); // { dateISO, label } | null
  useEffect(() => {
    if (!embedded || !prenomFige || preview) return;
    let cancelled = false;
    (async () => {
      const maintenant = new Date();
      for (let recul = 1; recul <= 4; recul++) {
        const d = new Date(maintenant);
        d.setDate(d.getDate() - recul);
        if (d.getDay() === 0 || d.getDay() === 6) continue; // week-end
        const s = getISOWeek(d);
        const jour = ["Dimanche","Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi"][d.getDay()];
        const { data: cells, error: e1 } = await supabase
          .from("planning_cells").select("week_id")
          .eq("week_id", getWeekId(s.year, s.week)).eq("jour", jour).limit(1);
        if (e1 || !(cells || []).length) continue; // pas planifié ce jour-là → on remonte
        const { data: raps, error: e2 } = await supabase
          .from("rapports").select("id")
          .eq("date_rapport", d.toLocaleDateString("fr-FR")).limit(1);
        if (e2) return; // rapports illisible (anon) → pas de rattrapage
        if (!cancelled && (raps || []).length === 0) {
          setRattrapageDispo({
            dateISO: `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`,
            label: d.toLocaleDateString("fr-FR", { weekday:"long", day:"numeric", month:"long" }),
          });
        }
        return; // on ne propose que le dernier jour ouvré planifié
      }
    })();
    return () => { cancelled = true; };
  }, [embedded, prenomFige, preview]);

  // Bascule de date (rattrapage ↔ aujourd'hui). On vide les tâches DANS LE MÊME
  // rendu que le changement de date : l'autosave (gardé par taches.length) ne
  // peut ainsi jamais enregistrer les saisies d'un jour sous la clé de
  // brouillon d'un autre jour. Le rechargement se fait dans l'effet ci-dessous,
  // une fois la nouvelle date rendue (confirmerPrenom lit alors la bonne clé :
  // brouillon du jour visé s'il existe, sinon planning de ce jour-là).
  const rattrapageInitRef = useRef(false);
  const loadSeqRef = useRef(0);
  const changerDateRapport = (dateISO) => {
    loadSeqRef.current++; // invalide un éventuel chargement en vol
    setTaches([]);
    setDateRattrapage(dateISO);
  };
  useEffect(() => {
    if (!rattrapageInitRef.current) { rattrapageInitRef.current = true; return; }
    setBrouillonRepris(false);
    setLastSaved(null);
    accordionInitRef.current = false;
    chantierInitRef.current = false;
    confirmerPrenom();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateRattrapage]);

  // Accordéon embarqué : à l'arrivée des tâches, ouvrir la première non remplie
  // (une seule fois — ensuite l'ouvrier pilote lui-même).
  useEffect(() => {
    if (embedded && !accordionInitRef.current && taches.length > 0) {
      accordionInitRef.current = true;
      const first = taches.findIndex(t => !t.statut);
      setOpenTache(first >= 0 ? first : 0);
    }
  }, [embedded, taches]);

  // Repli chantiers (embarqué) : ne déplier que le chantier de la 1re tâche à
  // remplir, replier les autres (une seule fois, ensuite l'ouvrier pilote).
  useEffect(() => {
    if (embedded && !chantierInitRef.current && taches.length > 0) {
      chantierInitRef.current = true;
      const actif = taches.find(t => !t.statut) || taches[0];
      const activeKey = actif ? (actif.chantier_id || "_libres") : null;
      const collapsed = {};
      Array.from(new Set(taches.map(t => t.chantier_id || "_libres")))
        .forEach(k => { if (k !== activeKey) collapsed[k] = true; });
      setCollapsedChantiers(collapsed);
    }
  }, [embedded, taches]);

  // ── v2 : infos des tâches du jour (une lecture par chantier) ───────────────
  // Source unique : la RPC ouvrier_mes_phases (onglet Phases), sans aucun
  // nouveau calcul. En cas d'échec, le formulaire reste utilisable : pas de
  // jauge ni de motif de dépassement, et l'écran le dit (« indisponibles »).
  // Parcours unique : aussi les chantiers où une ligne du planning n'est liée
  // à aucune tâche (leur phasage sert à proposer la tâche la plus probable).
  const chantiersAvecTaches = estV2
    ? [...new Set(taches.filter(t => t.chantier_id && (t.tache_id || (parcoursOn && estLignePrevue(t)))).map(t => t.chantier_id))].sort().join("|")
    : "";
  useEffect(() => {
    if (!estV2 || !chantiersAvecTaches) { setInfosEtat("ok"); return; }
    let annule = false;
    setInfosEtat("chargement");
    (async () => {
      const infos = {};
      const payloads = {};
      let echec = false;
      for (const chId of chantiersAvecTaches.split("|")) {
        try {
          const { data, error } = await supabase.rpc("ouvrier_mes_phases", {
            p_chantier_id: chId, p_prenom: ouvrier.trim() || null, p_aujourdhui: todayISO,
          });
          if (error || !data || data.acces_refuse) { echec = true; payloads[chId] = phasageMemorise(chId); continue; }
          memoriserPhasage(chId, data);
          payloads[chId] = data;
          (data.phases || []).forEach(ph => (ph.ouvrages || []).forEach(o => (o.taches || []).forEach(x => {
            if (x.id) infos[String(x.id)] = {
              ...x, phase_nom: ph.synthetique ? null : ph.nom, ouvrage_libelle: o.libelle,
              ouvrage_unite: o.unite ?? null, ouvrage_quantite: o.quantite ?? null,
            };
          })));
        } catch { echec = true; payloads[chId] = phasageMemorise(chId); }
      }
      if (annule) return;
      setInfosParTache(infos);
      setPhasagesJour(payloads);
      setInfosEtat(echec ? "indisponible" : "ok");
    })();
    return () => { annule = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estV2, chantiersAvecTaches, todayISO, ouvrier]);

  const chantiersDuJourIds = estV2
    ? [...new Set(taches.map(t => t.chantier_id).filter(Boolean))].sort().join("|")
    : "";
  useEffect(() => {
    if (!estV2 || step !== "rapport") return;
    let annule = false;
    setJourneeEtat("chargement");
    (async () => {
      const out = {};
      let echec = false;
      const ids = chantiersDuJourIds ? chantiersDuJourIds.split("|") : [""];
      for (const chId of ids) {
        try {
          const { data, error } = await supabase.rpc("ouvrier_journee_cr", {
            p_chantier_id: chId || null, p_date: todayISO, p_prenom: ouvrier.trim() || null,
          });
          if (error || !data) { echec = true; continue; }
          if (!annule && "parcours" in data) {
            setParcoursCfg(data.parcours ?? null);
            try { localStorage.setItem(CODE_PARCOURS_V3, JSON.stringify(data.parcours ?? null)); } catch { /* privé */ }
          }
          if (chId) out[chId] = data;
        } catch { echec = true; }
      }
      if (annule) return;
      setJournee(out);
      setJourneeEtat(echec ? "indisponible" : "ok");
    })();
    return () => { annule = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estV2, step, chantiersDuJourIds, todayISO, ouvrier]);
  useEffect(() => {
    try { setFriseOption(localStorage.getItem(`cr_frise::${ouvrier.trim()}`) === "1"); } catch { /* privé */ }
  }, [ouvrier]);

  // Statut → auto-remplit avancement (100/0) et heures (0 pour non_faite).
  // Si on quitte faite/non_faite vers en_cours, on vide pour forcer une vraie
  // saisie (l'ancien 0/100 hérité de l'auto-fill serait faux).
  const setStatut = (idx, statut) => setTaches(t => t.map((x, i) => {
    if (i !== idx) return x;
    let avancement = x.avancement;
    let heures_reelles = x.heures_reelles;
    if (statut === "faite") {
      avancement = "100";
    } else if (statut === "non_faite") {
      avancement = "0";
      heures_reelles = ""; // non faite = 0h comptées dans le total
    } else if (statut === "en_cours") {
      if (x.statut === "faite" || x.statut === "non_faite") avancement = "";
    }
    // Si on quitte non_faite, on reset les heures pour forcer la saisie.
    if (x.statut === "non_faite" && statut !== "non_faite") heures_reelles = "";
    return { ...x, statut, avancement, heures_reelles };
  }));
  const setTacheRemarque  = (idx, val)    => setTaches(t => t.map((x,i) => i===idx ? {...x, remarque:val} : x));
  const setTachePlanifie  = (idx, val)    => setTaches(t => t.map((x,i) => i===idx ? {...x, planifie:val} : x));
  const setTacheHeures    = (idx, val)    => setTaches(t => t.map((x,i) => i===idx ? {...x, heures_reelles:val} : x));
  const setTacheAvancement= (idx, val)    => setTaches(t => t.map((x,i) => i===idx ? {...x, avancement:val} : x));
  const setTachePhotos    = (idx, val)    => setTaches(t => t.map((x,i) => i===idx ? {...x, photos:val} : x));
  const setTacheChantier  = (idx, chId)   => setTaches(t => t.map((x,i) => {
    if (i !== idx) return x;
    const ch = chantiers.find(c => c.id === chId);
    return {
      ...x,
      chantier_id: chId,
      chantier_nom: ch?.nom || "",
      chantier_couleur: ch?.couleur || "#c8d8f0",
    };
  }));
  const addTacheLibre     = ()            => setTaches(t => [...t, {chantier_id:"",chantier_nom:"",chantier_couleur:"#c8d8f0",planifie:"",statut:null,remarque:"",photos:[],libre:true}]);
  // Suppression d'une tâche libre (ajoutée par l'ouvrier). On ne propose pas
  // la suppression des tâches issues du planning : si elles n'ont pas été faites,
  // l'ouvrier doit explicitement mettre "Non faite" pour qu'on en garde la trace.
  const supprimerTache = (idx) => { setSurbrillance(null); setTaches(t => t.filter((_, i) => i !== idx)); };
  // v2 — « J'ai fait autre chose » : une tâche du phasage devient une carte
  // identique à une tâche planifiée (origine "phasage"), jamais en double.
  const ajouterTachePhasage = (tache, chantier) => {
    touche();
    // Déjà dans la journée : on montrera celle qui existe (jamais de doublon).
    const existe = taches.findIndex(t => tache?.id && String(t.tache_id ?? "") === String(tache.id));
    setAMontrer({ idx: existe >= 0 ? existe : taches.length, nom: String(tache?.nom ?? "").trim() || "La tâche" });
    setTaches(arr => ajouterDepuisPhasage(arr, tache, chantier));
  };
  // v2 — texte libre (repli du panneau) : l'ajout manuel existant, inchangé,
  // marqué origine "libre" ; le chantier choisi dans le panneau est prérempli.
  const ajouterTacheLibreV2 = (chantier) => {
    touche();
    setTaches(t => [...t, {
      chantier_id: chantier?.id || "", chantier_nom: chantier?.nom || "", chantier_couleur: chantier?.couleur || "#c8d8f0",
      planifie: "", statut: null, remarque: "", photos: [], libre: true, origine: ORIGINE_LIBRE,
    }]);
    setAMontrer({ idx: taches.length, nom: "Ta nouvelle tâche", libre: true });
    setPanneauAutreChose(false);
  };
  // v2 — « Nouvelle tâche » : tâche absente du phasage, PROPOSÉE dans un
  // ouvrage (origine "nouvelle") ; le conducteur la crée à la validation.
  const ajouterNouvelleTache = (saisie, chantier) => {
    touche();
    setTaches(t => [...t, ligneNouvelleTache(saisie, chantier)]);
    setAMontrer({ idx: taches.length, nom: String(saisie?.nom ?? "").trim() || "Ta nouvelle tâche" });
    setPanneauAutreChose(false);
  };
  const modifierNouvelle = (idx, saisie) => {
    touche();
    setTaches(t => t.map((x, i) => i === idx ? modifierNouvelleTache(x, saisie) : x));
    setAMontrer({ idx, nom: String(saisie?.nom ?? "").trim() || "La tâche", modifiee: true });
    setEditionNouvelle(null);
  };
  // Montre la tâche ajoutée une fois le panneau refermé (voir aMontrer).
  useEffect(() => {
    if (!aMontrer || panneauAutreChose || editionNouvelle) return;
    const { idx, nom, modifiee } = aMontrer;
    setAMontrer(null);
    const t = taches[idx];
    if (!t) return;
    setCollapsedChantiers(c => ({ ...c, [t.chantier_id || "_libres"]: false }));
    setSurbrillance(idx);
    const court = nom.length > 50 ? `${nom.slice(0, 50)}…` : nom;
    setToastAjout(modifiee ? `« ${court} » est modifiée` : `« ${court} » est dans ta journée`);
    setTimeout(() => {
      const el = typeof document !== "undefined" ? document.getElementById(`cr-tache-${idx}`) : null;
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 150);
    setTimeout(() => setToastAjout(null), 4000);
    setTimeout(() => setSurbrillance(s => (s === idx ? null : s)), 8000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aMontrer, panneauAutreChose, editionNouvelle, taches]);
  // v2 — « Ménage, évacuation, approvisionnement ? → Heures indirectes » :
  // ferme le panneau, ouvre une ligne d'heures indirectes sur ce chantier et
  // y emmène l'ouvrier.
  const ouvrirHeuresIndirectes = (chantier) => {
    touche();
    setPanneauAutreChose(false);
    setShowIndirectes(true);
    setHeuresIndirectes(prev => [...prev, { motif: "", chantier_id: chantier?.id || "", heures: "" }]);
    setTimeout(() => {
      const el = typeof document !== "undefined" ? document.getElementById("cr-indirectes") : null;
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 200);
  };
  // Champ photos de l'écran « Nouvelle tâche » (même envoi que les cartes).
  const champPhotosNouvelle = (photos, onChange) => (
    <PhotosPicker photos={photos} onChange={onChange}
      pathPrefix={`rapports/${ouvrier}/${dateKey}/nouvelle`} color={T.info} label="Photos"/>
  );

  // État attendu ce soir de chaque ligne PRÉVUE (repère affiché, jamais
  // appliqué) : le même calcul pour l'écran et pour le champ `prevu` envoyé.
  const calculerAttendus = (arr) => {
    const out = {};
    (arr || []).forEach((t, idx) => {
      if (!estLignePrevue(t)) return;
      const info = t.tache_id ? infosParTache[String(t.tache_id)] || null : null;
      const prevue = t.tache_id ? (journee[t.chantier_id]?.prevues || []).find(p => String(p.tache_id) === String(t.tache_id)) || null : null;
      out[idx] = etatAttenduCeSoir({ prevue, info });
    });
    return out;
  };

  const soumettre = async () => {
    if (preview) return; // aperçu admin : lecture seule
    if (absencesJour.etat === "chargement") { alert("Vérification de tes absences en cours… réessaie dans un instant."); return; }
    // Filet pour un brouillon antérieur au 28/09/2026 (voir aReprendreIntacte).
    const tachesRemplies = filtrerTachesRemplies(taches);
    if (tachesRemplies.length === 0) { alert("Aucune tâche à soumettre."); return; }
    // Formulaire v2 : le bouton n'est actif que si tout est complet et le
    // total exact ; on refait le même contrôle ici (filet), puis on saute
    // directement à l'envoi — les contrôles ci-dessous sont ceux de l'ancien.
    // Parcours unique : une tâche prévue sans heures ni état part comme « pas
    // commencé », et chaque ligne prévue garde le prévu affiché (`prevu`).
    const tachesEnvoi = estV2
      ? finaliserLignesV2(parcoursOn ? finaliserParcours(taches, { attendus: calculerAttendus(taches), infosParTache }) : taches, infosParTache, { horsConnexion })
      : taches;
    if (estV2) {
      const e = etatEnvoi({
        taches, trajetMatin, trajetSoir, heuresIndirectes, cibleHeures, infosParTache, horsConnexion,
        indirectesInvalides: filtrerIndirectesInvalides(heuresIndirectes).length, parcours: parcoursOn,
      });
      if (!e.peutEnvoyer) { alert(e.phrase || "Ton compte rendu n'est pas complet."); return; }
    } else {
    // Chantier obligatoire pour les tâches ajoutées manuellement
    const sansChantier = tachesRemplies.filter(t => !t.chantier_id);
    if (sansChantier.length > 0) {
      alert(`🏗 Chantier manquant sur ${sansChantier.length} tâche${sansChantier.length>1?"s":""}\n${sansChantier.map(t=>"• "+t.planifie.slice(0,50)).join("\n")}\n\nMerci de sélectionner le chantier concerné pour chaque tâche ajoutée manuellement.`);
      return;
    }
    // Durée obligatoire sauf si tâche non_faite
    const sansDuree = tachesRemplies.filter(t =>
      t.statut !== "non_faite" && (!t.heures_reelles || parseFloat(t.heures_reelles) <= 0)
    );
    if (sansDuree.length > 0) {
      alert(`⏱ Durée manquante sur ${sansDuree.length} tâche${sansDuree.length>1?"s":""}\n${sansDuree.map(t=>"• "+t.planifie.slice(0,50)).join("\n")}\n\nCe champ est obligatoire.`);
      return;
    }
    // Statut obligatoire
    const sansStatut = tachesRemplies.filter(t => !t.statut);
    if (sansStatut.length > 0) {
      alert(`📊 Statut manquant sur ${sansStatut.length} tâche${sansStatut.length>1?"s":""}\n${sansStatut.map(t=>"• "+t.planifie.slice(0,50)).join("\n")}\n\nMerci d'indiquer si la tâche est faite, en cours ou non faite.`);
      return;
    }
    // Remarque obligatoire si en_cours ou non_faite
    const sansRemarque = tachesRemplies.filter(t =>
      (t.statut === "en_cours" || t.statut === "non_faite") && !t.remarque?.trim()
    );
    if (sansRemarque.length > 0) {
      alert(`💬 Remarque manquante sur ${sansRemarque.length} tâche${sansRemarque.length>1?"s":""}\n${sansRemarque.map(t=>"• "+t.planifie.slice(0,50)).join("\n")}\n\nUne explication est obligatoire pour les tâches en cours ou non réalisées.`);
      return;
    }
    // Avancement obligatoire
    const sansAvancement = tachesRemplies.filter(t => t.avancement === undefined || t.avancement === null || t.avancement === "");
    if (sansAvancement.length > 0) {
      alert(`📊 Avancement manquant sur ${sansAvancement.length} tâche${sansAvancement.length>1?"s":""}\n${sansAvancement.map(t=>"• "+t.planifie.slice(0,50)).join("\n")}\n\nMerci d'indiquer le pourcentage d'avancement (0% si non réalisé).`);
      return;
    }
    // Heures indirectes : motif + chantier + heures > 0 obligatoires
    const indirectesInvalides = filtrerIndirectesInvalides(heuresIndirectes);
    if (indirectesInvalides.length > 0) {
      alert(`Heures indirectes incomplètes\n\nChaque ligne d'heure indirecte doit avoir un motif, un chantier et un nombre d'heures > 0.`);
      return;
    }
    // Cible exacte : tâches + trajets + heures indirectes = cible du jour
    // (profil de la semaine 4j/5j, ou exception de date — voir cibleHeures)
    // Même fonction que le compteur affiché (totalJournee).
    const totalSubmit = totalJournee({ taches, trajetMatin, trajetSoir, heuresIndirectes }).totalH;
    if (!cibleAtteinte(totalSubmit, cibleHeures)) {
      const ecart = totalSubmit - cibleHeures;
      alert(
        `⏱ Total : ${fmtHeures(totalSubmit)} / ${fmtHeures(cibleHeures)} attendues\n\n` +
        `Le total (tâches + trajets + heures indirectes) doit faire exactement ${fmtHeures(cibleHeures)} ce ${todayJour}.\n\n` +
        (ecart < 0
          ? `Il manque ${fmtHeures(-ecart)} — ajoute du temps de tâche, de trajet ou indirect.`
          : `Tu dépasses de ${fmtHeures(ecart)} — réduis tes heures.`)
      );
      return;
    }
    } // ← fin des contrôles de l'ancien formulaire

    setSubmitting(true);

    // ── Fiabilité de l'envoi (bug « il faut envoyer deux fois ») ────────────
    // Espace ouvrier = session authentifiée dans une PWA : après des heures en
    // arrière-plan, le jeton peut être expiré au moment d'écrire → le premier
    // insert échoue (401) et l'ouvrier devait renvoyer. On rafraîchit AVANT
    // d'écrire (getSession relance le refresh si expiré), on re-tente une fois
    // les erreurs transitoires (jeton/réseau), et on VÉRIFIE en fin d'envoi que
    // le rapport est bien en base. Formulaire public anon : pas de session →
    // préflight et vérification sont des no-op, comportement inchangé.
    let sessionActive = false;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      sessionActive = !!session;
    } catch (e) { console.warn("getSession avant envoi:", e); }
    const erreurTransitoire = (err) =>
      /jwt|expired|token|fetch|network|load failed|timeout|502|503/i
        .test(`${err?.message || ""} ${err?.code || ""} ${err?.status || ""}`);

    // Un rapport par chantier (tâches + heures indirectes côte à côte) — module
    // commun : l'ancien formulaire écrit exactement les mêmes rapports qu'avant
    // (serialiserLigneV1, aucune colonne en plus) ; le v2 y ajoute ses champs.
    // CR-4 : texte dicté jamais analysé (pas de réseau au moment de la
    // dictée) → la remarque est remise au propre maintenant, à côté du texte
    // d'origine (non relue par l'ouvrier, et dit comme tel à la validation).
    // Échec ou délai dépassé : on envoie sans, rien n'est bloqué.
    let dicteeFinale = dictee;
    if (parcoursOn && sessionActive && !horsConnexion && String(dictee?.texte || "").trim().length >= TEXTE_MIN && !dictee?.remarqueReformulee) {
      try {
        const s = await appelerIADictee(preparerEntreeDictee({ texte: dictee.texte, chantiers: [], minutesJournee: 0 }), 12000);
        if (String(s?.remarque || "").trim()) dicteeFinale = { ...dictee, remarqueReformulee: s.remarque, relue: false };
      } catch (e) { console.warn("Reformulation à l'envoi indisponible:", e?.message || e); }
    }
    const dicteeEnvoi = parcoursOn && dicteeFinale ? dicteeAEnvoyer({
      texteOrigine: dicteeFinale.texte, source: dicteeFinale.source, remarqueReformulee: dicteeFinale.remarqueReformulee,
      relue: dicteeFinale.relue, prerempli: dicteeFinale.prerempli,
    }) : null;
    const rapportsAEnvoyer = construireRapports({
      taches: tachesEnvoi, heuresIndirectes, planData,
      photosFinJournee: parcoursOn ? photosFin : null,
      // v2 : serialiserLigneV3 = la ligne v2, plus « collegue » et le motif d'une
      // tâche créée s'ils existent (rien d'autre ne change).
      serialiser: estV2 ? serialiserLigneV3 : serialiserLigneV1,
      ouvrier, dateKey, weekId, remarque, photosChantier, trajetMatin, trajetSoir,
      extra: estV2 ? { ...colonnesRapportV2(saisieDebut), ...(dicteeEnvoi ? { dictee: dicteeEnvoi } : {}) } : {},
    });

    let insertError = null;
    // Filet : toute exception imprévue pendant l'envoi (réseau coupé au milieu,
    // etc.) devient une erreur normale → alerte + brouillon conservé, jamais un
    // bouton bloqué sur « Envoi en cours… » ni un faux écran de succès.
    try {
    for (const rapportFull of rapportsAEnvoyer) {
      const grp = rapportFull;
      // Insert avec retry : si une colonne optionnelle manque, on la drop
      // (photos_chantier, trajet_*, heures_indirectes, et les deux colonnes du v2
      // tant que sql/202610_compte_rendu_v2.sql n'est pas appliqué).
      let payload = { ...rapportFull };
      const optionalCols = COLONNES_FACULTATIVES;
      let { error: insErr } = await supabase.from("rapports").insert(payload);
      // Erreur transitoire (jeton expiré, réseau) : on rafraîchit la session et
      // on re-tente UNE fois — c'était la cause du « il faut envoyer deux fois ».
      if (insErr && erreurTransitoire(insErr)) {
        console.warn("Insert rapport — erreur transitoire, nouvelle tentative:", insErr.message);
        if (sessionActive) { try { await supabase.auth.refreshSession(); } catch {} }
        ({ error: insErr } = await supabase.from("rapports").insert(payload));
      }
      while (insErr && insErr.code === "42703") {
        const dropped = optionalCols.find(c => new RegExp(c).test(insErr.message || ""));
        if (!dropped) break; // colonne manquante non gérée
        console.warn(`Colonne ${dropped} manquante dans rapports — fallback sans elle.`);
        delete payload[dropped];
        ({ error: insErr } = await supabase.from("rapports").insert(payload));
      }
      if (insErr) {
        // Échec (souvent RLS : `ouvrier` ne correspond pas au prénom-planning du
        // compte). On ne prétend PAS que c'est envoyé — on remonte l'erreur.
        console.error("Insert rapport échec final:", insErr);
        insertError = insErr;
        continue; // on n'envoie ni email ni besoins pour ce chantier
      }
      const rapport = rapportFull;
      try { await sendRapportEmail(rapport, grp.chantier_nom); } catch(e) { console.error("Email:",e); }

      // Besoins commande depuis la bibliothèque
      const besoinArticles = Object.values(paniers[grp.chantier_id]||{}).filter(v=>v.qty>0);
      for (const {article, qty} of besoinArticles) {
        await supabase.from("besoins").insert({
          chantier_id: grp.chantier_id,
          article: article.nom,
          materiau_id: article.id,
          quantite: String(qty),
          ouvrier_demandeur: ouvrier.trim(),
          origine: "ouvrier",
          statut: "en_attente",
          notes: `Demande de ${ouvrier.trim()} — ${dateKey}`,
        });
      }
    } // ← fermeture du for

    // Vérification finale (session authentifiée : la RLS laisse l'ouvrier
    // relire SES rapports) : si les inserts ont répondu OK mais qu'aucun
    // rapport du jour n'est retrouvé en base, on ne prétend PAS que c'est
    // envoyé. Formulaire public anon : pas de session → pas de vérification
    // (anon n'a pas le droit de SELECT rapports).
    if (!insertError && sessionActive) {
      const { data: verif, error: verifErr } = await supabase
        .from("rapports").select("id")
        .eq("date_rapport", dateKey).eq("ouvrier", ouvrier.trim()).limit(1);
      if (!verifErr && (verif || []).length === 0) {
        insertError = { message: "vérification après envoi : aucun rapport retrouvé en base" };
      }
    }
    } catch (e) {
      console.error("Envoi compte rendu — exception:", e);
      insertError = { message: `envoi interrompu (${e?.message || e})` };
    }

    // Un insert a échoué : on NE valide PAS (le brouillon est conservé pour réessai).
    if (insertError) {
      setSubmitting(false);
      alert(
        "⚠ Ton compte rendu n'a pas pu être enregistré — il n'a PAS été envoyé, " +
        "ton brouillon est conservé.\n\n" +
        (erreurTransitoire(insertError)
          ? "Problème de connexion ou de session : vérifie ton réseau et appuie " +
            "à nouveau sur « Valider mon compte rendu »."
          : "Ton compte n'est peut-être pas correctement relié au planning " +
            "(prénom-planning manquant). Préviens ton responsable.") +
        "\n\nDétail : " + (insertError.message || insertError.code || "erreur inconnue")
      );
      return;
    }

    // CR envoyé → on efface le brouillon (sinon l'ouvrier le retrouverait demain).
    effacerBrouillon();
    setPhotosFin({}); setDictee(null); setAnalyseDictee({ etat: "attente" });
    setBrouillonRepris(false);
    setBrouillonConverti(false);
    setSaisieDebut(null);
    setLastSaved(null);
    if (enRattrapage) setRattrapageDispo(null); // jour rattrapé : plus rien à proposer
    setSubmitting(false);
    setDernierEnvoi(tachesEnvoi);
    setStep("done");
  };

  const progress = taches.filter(t=>t.statut!==null).length;
  const total    = taches.length;

  const S = {
    wrap:  { minHeight: embedded ? "auto" : "100vh", background:T.bg, fontFamily:"'Barlow Condensed','Arial Narrow',sans-serif", color:T.text, ...(embedded ? { paddingBottom: 84 } : {}) },
    header:{ background:"#16181d", padding:"16px 20px 14px", borderBottom:`2px solid ${T.accent}` },
    card:  { background:T.card, borderRadius:RADIUS.xl, padding:"18px 16px", margin:"12px 16px", boxShadow:"0 2px 8px rgba(0,0,0,0.06)", border:`1px solid ${T.border}` },
    label: { fontSize:FONT.xs.size, fontWeight:700, letterSpacing:1.8, textTransform:"uppercase", color:T.textMuted, marginBottom:8, display:"block" },
    input: { width:"100%", border:`1.5px solid ${T.border}`, borderRadius:RADIUS.lg, padding:"14px 14px", fontSize:16, fontFamily:"inherit", outline:"none", boxSizing:"border-box", color:T.text, background:T.surface },
    btn:   (color,bg) => ({ width:"100%", padding:"16px", border:"none", borderRadius:RADIUS.xl, fontSize:FONT.md.size+1, fontWeight:800, cursor:"pointer", fontFamily:"inherit", background:bg, color:color, marginTop:8, display:"flex", alignItems:"center", justifyContent:"center", gap:8 }),
    sectionTitle: (color = T.textMuted) => ({ fontSize:FONT.xs.size, fontWeight:800, letterSpacing:1.5, textTransform:"uppercase", color, marginBottom:10, display:"flex", alignItems:"center", gap:6 }),
  };

  // ── STEP: LOGIN ──
  if (step === "login") return (
    <div style={S.wrap}>
      <div style={S.header}>
        <div style={{fontSize:FONT.xs.size,letterSpacing:2.5,textTransform:"uppercase",color:"rgba(255,255,255,0.4)",marginBottom:4}}>Planning Pro</div>
        <img src={LOGO_RENO_H} alt="Profero Rénovation" style={{height:44,objectFit:"contain",objectPosition:"left",marginBottom:6}}/>
        <div style={{fontSize:FONT.h2.size-2,fontWeight:800,color:"#fff",letterSpacing:-0.3}}>Mon compte rendu</div>
        <div style={{fontSize:FONT.base.size,color:"rgba(255,255,255,0.5)",marginTop:4}}>{dateStr}</div>
      </div>

      {/* Bandeau bascule : invite à se connecter à l'espace ouvrier (Phase 7). */}
      {!embedded && espaceActif && (
        <div style={{...S.card, marginTop:20, marginBottom:0, background:T.infoBg, border:`1px solid ${T.infoBd}`, borderLeft:`4px solid ${T.info}`}}>
          <div style={{display:"flex", alignItems:"flex-start", gap:10}}>
            <Icon as={Sparkles} size={18} color={T.info} strokeWidth={2.2} style={{flexShrink:0, marginTop:2}}/>
            <div style={{flex:1}}>
              <div style={{fontSize:FONT.base.size, fontWeight:800, color:T.text, marginBottom:3}}>Tu as maintenant ton espace personnel</div>
              <div style={{fontSize:FONT.sm.size+1, color:T.textSub, lineHeight:1.5, marginBottom:10}}>
                Connecte-toi pour retrouver ton planning, faire ton compte rendu et suivre tes demandes de commande.
              </div>
              <a href="/" style={{display:"inline-flex", alignItems:"center", gap:6, textDecoration:"none",
                background:T.info, color:"#fff", borderRadius:RADIUS.lg, padding:"10px 16px", fontWeight:800, fontSize:FONT.base.size}}>
                Me connecter <Icon as={ChevronRight} size={16} strokeWidth={2.5}/>
              </a>
            </div>
          </div>
        </div>
      )}

      <div style={{...S.card, marginTop:32}}>
        <span style={S.label}>C'est qui ?</span>
        <div style={{display:"flex",flexWrap:"wrap",gap:10,marginBottom:16}}>
          {ouvriers.map(o => (
            <button key={o} onClick={()=>setOuvrier(o)} style={{
              padding:"10px 18px",borderRadius:RADIUS.lg,fontSize:FONT.md.size,fontWeight:700,
              cursor:"pointer",fontFamily:"inherit",border:"2px solid",transition:"all .12s",
              background: ouvrier===o ? T.accent : T.bg,
              borderColor: ouvrier===o ? T.accent : T.border,
              color: T.text,
            }}>{o}</button>
          ))}
        </div>
        <div style={{fontSize:FONT.sm.size+1,color:T.textMuted,marginBottom:8}}>Ou saisis ton prénom :</div>
        <input style={S.input} value={ouvrier} onChange={e=>setOuvrier(e.target.value)}
          placeholder="Ton prénom…" onKeyDown={e=>e.key==="Enter"&&confirmerPrenom()}/>
        <button onClick={confirmerPrenom} disabled={!ouvrier.trim()} style={{
          ...S.btn(T.accentText, T.accent), opacity:ouvrier.trim()?1:0.4, marginTop:16,
          boxShadow:`0 4px 16px ${T.accent}40`,
        }}>
          C'est parti
          <Icon as={ChevronRight} size={18} strokeWidth={2.5}/>
        </button>
      </div>
    </div>
  );

  // ── STEP: DONE ──
  if (step === "done") return (
    <div style={S.wrap}>
      <div style={S.header}>
        <div style={{fontSize:FONT.h2.size-2,fontWeight:800,color:"#fff",letterSpacing:-0.3}}>Mon compte rendu</div>
      </div>
      <div style={{...S.card, textAlign:"center", padding:"40px 24px", marginTop:32}}>
        <div style={{
          width:80,height:80,borderRadius:"50%",margin:"0 auto 16px",
          background:T.successBg, border:`2px solid ${T.successBd}`,
          display:"flex",alignItems:"center",justifyContent:"center",
          color:T.success,
        }}>
          <Icon as={Check} size={42} strokeWidth={2.5}/>
        </div>
        <div style={{fontSize:FONT.h2.size-2,fontWeight:800,color:T.text,marginBottom:8,letterSpacing:-0.3}}>Compte rendu envoyé !</div>
        <div style={{fontSize:FONT.md.size,color:T.textMuted,lineHeight:1.6,marginBottom:28}}>
          {parcoursOn && dernierEnvoi ? messageRetour({ prenom: ouvrier, taches: dernierEnvoi }) : <>Merci {ouvrier}. Ton compte rendu du {dateKey} a bien été enregistré.</>}
        </div>
        <button onClick={()=>{setStep("rapport");setTaches([]);loadTaches(ouvrier);}} style={{...S.btn("#fff", T.text)}}>
          <Icon as={RefreshCw} size={16} strokeWidth={2.2}/>
          Voir mes tâches
        </button>
      </div>
    </div>
  );

  // ── STEP: RAPPORT ──
  const faites   = taches.filter(t=>t.statut==="faite").length;
  const enCours  = taches.filter(t=>t.statut==="en_cours").length;
  const nonFaite = taches.filter(t=>t.statut==="non_faite").length;

  // Total journée = tâches + trajets + heures indirectes — la MÊME fonction que
  // le contrôle à l'envoi (totalJournee). Avant le 06/10/2026, le compteur
  // oubliait les heures indirectes alors que l'envoi les comptait.
  const totJour = totalJournee({ taches, trajetMatin, trajetSoir, heuresIndirectes });
  const totalTachesH = totJour.tachesH;
  const totalTrajetMin = totJour.trajetMin;
  const totalIndirectesH = totJour.indirectesH;
  const totalJourneeH = totJour.totalH;
  const matchCible = cibleAtteinte(totalJourneeH, cibleHeures);
  const ecartH = totalJourneeH - cibleHeures; // négatif si manque, positif si dépasse
  // v2 : état du bouton d'envoi (total exact + lignes complètes) et reste en minutes.
  const envoiV2 = estV2 ? etatEnvoi({
    taches, trajetMatin, trajetSoir, heuresIndirectes, cibleHeures, infosParTache, horsConnexion,
    indirectesInvalides: filtrerIndirectesInvalides(heuresIndirectes).length, parcours: parcoursOn,
  }) : null;
  // Ce qui empêche l'envoi, en clair (temps à placer, tâches incomplètes, heures
  // indirectes), et de quoi y emmener l'ouvrier : la carte s'ouvre (groupe
  // déplié), défile jusqu'à l'écran et s'entoure de rouge.
  // Parcours unique (CR-6) : toutes les lignes sont affichées ; ce qui manque
  // pour envoyer suit les règles du parcours (état obligatoire dès qu'il y a
  // des heures, « Pas commencé » sans motif).
  const manques = estV2 ? resumeManques(envoiV2, taches) : [];
  const declParTache = parcoursOn ? declarationsParTache(Object.values(journee).flatMap(j => j?.declarations || [])) : {};
  const infoDe = (t) => (t?.tache_id ? infosParTache[String(t.tache_id)] || null : null);
  const attendus = parcoursOn ? calculerAttendus(taches) : {};
  // Ligne du planning non liée : la tâche la plus probable du phasage du
  // chantier (jamais une tâche déjà dans la journée).
  const tachesLiaisonParChantier = {};
  const liaisonDe = (t) => {
    if (!parcoursOn || !estLignePrevue(t) || t.tache_id || !t.chantier_id) return null;
    const payload = phasagesJour[t.chantier_id];
    if (!payload) return { proposition: null, etat: infosEtat === "chargement" ? "chargement" : "indisponible" };
    if (!tachesLiaisonParChantier[t.chantier_id]) {
      tachesLiaisonParChantier[t.chantier_id] = tachesPourLiaison(construireArbre(payload, { lotsDefaut: LOTS_DEFAUT }));
    }
    const proposition = propositionsLiaison({
      texte: t.planifie, taches: tachesLiaisonParChantier[t.chantier_id],
      exclure: taches.map(x => x.tache_id).filter(Boolean), max: 1,
    })[0] || null;
    return { proposition, etat: "ok" };
  };
  const toast = (texte) => { setToastAjout(texte); setTimeout(() => setToastAjout(null), 3500); };
  // « J'ai fait autre chose » : les tâches choisies s'AJOUTENT (rien n'est
  // effacé ni modifié dans les lignes déjà là). En mode liaison : la tâche
  // choisie rattache la ligne du planning, qui garde ses heures.
  const validerPhasage = (choix, chantier) => {
    touche();
    if (liaisonEnCours) {
      const { idx } = liaisonEnCours;
      const x = choix[0];
      if (x) {
        setTaches(arr => arr.map((l, i) => (i === idx ? lierLigneATache(l, x, { proposee: false }) : l)));
        toast(`Ligne rattachée à « ${String(x.nomAffiche || x.nom || "").slice(0, 50)} » : dis où elle en est`);
      }
      setLiaisonEnCours(null);
      setEcran("detail");
      return;
    }
    setTaches(arr => ajouterChoixPhasage(arr, choix, chantier));
    setEcran("detail");
    if (choix.length) toast(`${choix.length} tâche${choix.length > 1 ? "s" : ""} dans ta journée`);
  };
  const creerDepuisPhasage = (creation, chantier) => {
    touche();
    if (liaisonEnCours) {
      const { idx } = liaisonEnCours;
      setTaches(arr => arr.map((l, i) => (i === idx ? creerTacheDepuisLigne(l, { nom: creation.nom, ouvrage: creation.ouvrage, motif: creation.motif, photos: creation.photos }, chantier) : l)));
      setLiaisonEnCours(null);
    } else {
      setTaches(arr => [...arr, ligneTacheCreee({ nom: creation.nom, ouvrage: creation.ouvrage, motif: creation.motif, photos: creation.photos }, chantier)]);
    }
    setEcran("detail");
    toast(`« ${creation.nom.trim().slice(0, 50)} » est dans ta journée`);
  };
  const ouvrirPhasage = () => { touche(); setLiaisonEnCours(null); setEcran("phasage"); };
  const ouvrirLiaison = (idx, creer = false) => { touche(); setLiaisonEnCours({ idx, creer }); setEcran("phasage"); };
  const accepterProposition = (idx, proposition) => {
    touche();
    setTaches(arr => arr.map((l, i) => (i === idx ? lierLigneATache(l, proposition.tache, { proposee: true }) : l)));
    toast(`Ligne rattachée à « ${String(proposition.nom || "").slice(0, 50)} » : dis où elle en est`);
  };
  // ── CR-4 : dictée et préremplissage par l'IA ──────────────────────────────
  // L'IA reçoit le texte + les tâches du phasage déjà chargées sur le
  // téléphone ; sa réponse est revalidée ici (validerSortieDictee) avant
  // d'être montrée. Rien n'est appliqué sans « Utiliser et vérifier ».
  const appelerIADictee = async (entree, delaiMs = 25000) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error("La préparation automatique demande d'être connecté à ton espace.");
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const minuteur = setTimeout(() => ctrl?.abort(), delaiMs);
    try {
      const r = await fetch("/api/ai", {
        method: "POST", signal: ctrl?.signal,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ tache: TACHE_IA_DICTEE, entree, contexte: { branche: "renovation", entite_type: "rapport", entite_id: `${ouvrier.trim()}:${dateKey}` } }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.ok) throw new Error("La préparation automatique est indisponible pour le moment.");
      if (validerSortieDictee(data.resultat, entree) !== true) throw new Error("La préparation automatique n'a pas donné de réponse sûre.");
      return data.resultat;
    } finally { clearTimeout(minuteur); }
  };
  const chargerCandidatsDictee = async () => {
    const ids = [...new Set(taches.map(x => x.chantier_id).filter(Boolean))].slice(0, 6);
    const prevuesIds = taches.filter(estLignePrevue).map(x => String(x.tache_id ?? "")).filter(Boolean);
    const candidats = new Map();
    const chantiersEntree = [];
    for (const id of ids) {
      let data = phasageMemorise(id);
      if (!data && !horsConnexion) {
        try {
          const r = await supabase.rpc("ouvrier_mes_phases", { p_chantier_id: id, p_prenom: ouvrier.trim() || null, p_aujourdhui: todayISO });
          if (!r.error && r.data && !r.data.acces_refuse) { data = r.data; memoriserPhasage(id, data); }
        } catch { /* phasage indisponible : ce chantier n'est pas proposé */ }
      }
      if (!data) continue;
      const arbre = construireArbre(data, { lotsDefaut: LOTS_DEFAUT, tachesDuJourIds: prevuesIds });
      const ligne = taches.find(x => x.chantier_id === id);
      const chantier = chantiers.find(c => c.id === id) || { id, nom: ligne?.chantier_nom || id, couleur: ligne?.chantier_couleur };
      const nomsPieces = new Map(arbre.pieces.map(p => [p.id, p.nom]));
      arbre.taches.forEach(x => candidats.set(x.id, { tache: { ...x, nom: x.nomAffiche }, chantier }));
      chantiersEntree.push({ id, nom: chantier.nom, taches: arbre.taches.map(x => ({
        id: x.id, nom: x.nomAffiche, ouvrage: x.ouvrageLibelle, piece: nomsPieces.get(x.pieceId) || null,
        avancement: x.avancement, prevue: prevuesIds.includes(x.id),
      })) });
    }
    return { candidats, chantiersEntree };
  };
  const ouvrirDictee = () => { touche(); setEcran("dictee"); };
  const changerTexteDictee = (texte, source) => {
    touche();
    setDictee(d => ({ ...(d || {}), texte, source: source === "micro" || d?.source === "micro" ? "micro" : "clavier", remarqueReformulee: null, relue: false }));
    setAnalyseDictee(a => (a.etat === "ok" || a.etat === "erreur" ? { etat: "attente" } : a));
  };
  const analyserDictee = async () => {
    setAnalyseDictee({ etat: "encours" });
    try {
      const { candidats, chantiersEntree } = await chargerCandidatsDictee();
      setCandidatsDictee(candidats);
      const trajetMinutes = (parseInt(trajetMatin) || 0) + (parseInt(trajetSoir) || 0);
      const indirectesHeures = filtrerIndirectesRemplies(heuresIndirectes).reduce((s, h) => s + (parseFloat(h.heures) || 0), 0);
      const entree = preparerEntreeDictee({
        texte: dictee?.texte || "", chantiers: chantiersEntree,
        minutesJournee: minutesJourneeTaches({ cibleHeures, trajetMinutes, indirectesHeures }),
      });
      const sortie = await appelerIADictee(entree);
      setAnalyseDictee({ etat: "ok", sortie });
    } catch (e) {
      setAnalyseDictee({ etat: "erreur", message: e?.name === "AbortError" ? "La préparation a pris trop de temps." : e?.message || null });
    }
  };
  const appliquerDictee = ({ propositions, remarque: remarqueIA }) => {
    touche();
    const { taches: arr, indices } = appliquerPropositions(taches, propositions, { candidats: candidatsDictee, infosParTache });
    setTaches(arr);
    const propre = String(remarqueIA || "").trim();
    if (propre) setRemarque(r => (!r.trim() ? propre : r.includes(propre) ? r : `${r.trim()}\n${propre}`));
    setDictee(d => ({ ...(d || {}), remarqueReformulee: propre || null, relue: true, prerempli: indices.length }));
    setEcran("detail");
    setToastAjout(indices.length ? `${indices.length} tâche${indices.length > 1 ? "s" : ""} préremplie${indices.length > 1 ? "s" : ""} : vérifie et envoie` : "Choisis tes tâches, puis envoie");
    setTimeout(() => setToastAjout(null), 3500);
  };
  const commanderDepuisDictee = (m) => {
    const id = taches.find(x => x.chantier_id)?.chantier_id;
    if (!id) return;
    setBesoinRecherche(String(m?.recherche || m?.texte || "").trim());
    setBesoinDrawer(id);
  };
  const allerA = (id) => setTimeout(() => {
    const el = typeof document !== "undefined" ? document.getElementById(id) : null;
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 80);
  const allerALaTache = (idx) => {
    setMontrerManques(true);
    const t = taches[idx];
    if (t) setCollapsedChantiers(c => ({ ...c, [t.chantier_id || "_libres"]: false }));
    allerA(`cr-tache-${idx}`);
  };
  const allerAuxManques = () => {
    setMontrerManques(true);
    const ligne = manques.find(m => m.type === "ligne");
    if (ligne) return allerALaTache(ligne.idx);
    if (manques.some(m => m.type === "temps")) return allerA("cr-journee");
    if (manques.some(m => m.type === "indirectes")) return allerA("cr-indirectes");
  };

  // Helper format heures sans drift flottant
  const fmtH = (n) => (+n.toFixed(2)).toString();

  // Regroupement par chantier — quand l'ouvrier a 2+ chantiers dans la journée,
  // on rend une section par chantier (tâches + photos + besoins regroupés)
  // au lieu d'éclater photos/besoins en bas du formulaire. Si 1 seul chantier,
  // pas d'en-tête de section (visuel inchangé). Tâches libres sans chantier
  // sélectionné → groupe "Autres tâches" en bas. L'ordre des groupes suit
  // l'ordre d'apparition des tâches dans `taches`.
  const chantierGroups = (() => {
    const map = new Map();
    taches.forEach((t, idx) => {
      const key = t.chantier_id || "_libres";
      if (!map.has(key)) {
        map.set(key, {
          key,
          cId: t.chantier_id || null,
          chantier_nom: t.chantier_id ? (t.chantier_nom || "Chantier") : "Autres tâches",
          chantier_couleur: t.chantier_couleur || T.info,
          isLibres: !t.chantier_id,
          items: [],
        });
      }
      map.get(key).items.push({ t, idx });
    });
    return [...map.values()];
  })();
  const hasMultipleGroups = chantierGroups.length > 1;

  return (
    <div style={S.wrap}>
      <div style={S.header}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
          <div>
            <img src={LOGO_RENO_V} alt="Profero" style={{height:40,objectFit:"contain",objectPosition:"left",marginBottom:4}}/>
            <div style={{fontSize:FONT.sm.size+1,color:T.accent,fontWeight:700,marginBottom:1}}>Bonjour {ouvrier}</div>
            <div style={{fontSize:FONT.lg.size+1,fontWeight:800,color:"#fff",letterSpacing:-0.2}}>{dateStr}</div>
          </div>
          {!embedded && (
          <button onClick={()=>setStep("login")} style={{
            display:"inline-flex",alignItems:"center",gap:5,
            background:`${T.accent}1A`,border:`1px solid ${T.accent}4D`,
            borderRadius:RADIUS.md,padding:"6px 12px",color:T.accent,
            fontSize:FONT.sm.size+1,cursor:"pointer",fontFamily:"inherit",fontWeight:600,
          }}>
            <Icon as={LogOut} size={12}/>
            Changer
          </button>
          )}
        </div>
        {total>0 && (
          <div style={{marginTop:12}}>
            <div style={{display:"flex",gap:6,marginBottom:6,flexWrap:"wrap"}}>
              {faites>0 && (
                <span style={{display:"inline-flex",alignItems:"center",gap:4,
                  background:"rgba(80,200,120,0.20)",color:"#7ee8a2",
                  borderRadius:RADIUS.md,padding:"3px 9px",fontSize:FONT.sm.size+1,fontWeight:700}}>
                  <Icon as={Check} size={12} strokeWidth={2.5}/> {faites} faite{faites>1?"s":""}
                </span>
              )}
              {enCours>0 && (
                <span style={{display:"inline-flex",alignItems:"center",gap:4,
                  background:"rgba(245,166,35,0.20)",color:"#f5a623",
                  borderRadius:RADIUS.md,padding:"3px 9px",fontSize:FONT.sm.size+1,fontWeight:700}}>
                  <Icon as={RotateCw} size={12} strokeWidth={2.5}/> {enCours}
                </span>
              )}
              {nonFaite>0 && (
                <span style={{display:"inline-flex",alignItems:"center",gap:4,
                  background:"rgba(224,92,92,0.20)",color:"#ff8888",
                  borderRadius:RADIUS.md,padding:"3px 9px",fontSize:FONT.sm.size+1,fontWeight:700}}>
                  <Icon as={X} size={12} strokeWidth={2.5}/> {nonFaite}
                </span>
              )}
            </div>
            <div style={{background:"rgba(255,255,255,0.1)",borderRadius:4,height:4}}>
              <div style={{background:T.success,height:4,borderRadius:4,width:`${(progress/total)*100}%`,transition:"width .3s"}}/>
            </div>
          </div>
        )}
      </div>

      {/* ── Bandeau rattrapage : jour ouvré planifié sans compte rendu ── */}
      {!enRattrapage && rattrapageDispo && (
        <div style={{
          ...S.card,
          background:T.warningBg,
          borderLeft:`4px solid ${T.warning}`,
          padding:"12px 16px",
        }}>
          <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}>
            <div style={{display:"flex",alignItems:"flex-start",gap:8,flex:"1 1 200px"}}>
              <Icon as={AlertTriangle} size={16} color={T.warning} strokeWidth={2.2} style={{flexShrink:0,marginTop:2}}/>
              <div>
                <div style={{fontSize:FONT.base.size,fontWeight:700,color:T.text,marginBottom:2}}>
                  Compte rendu du {rattrapageDispo.label} jamais envoyé
                </div>
                <div style={{fontSize:FONT.sm.size,color:T.textSub,lineHeight:1.4}}>
                  Tu étais planifié ce jour-là mais aucun compte rendu n'a été reçu — tes heures ne sont pas comptées.
                </div>
              </div>
            </div>
            <button onClick={() => changerDateRapport(rattrapageDispo.dateISO)} style={{
              padding:"8px 12px",borderRadius:RADIUS.md,border:`1.5px solid ${T.warning}`,
              background:T.warning,color:"#fff",fontSize:FONT.sm.size,fontWeight:700,
              cursor:"pointer",fontFamily:"inherit",
              display:"inline-flex",alignItems:"center",gap:5,whiteSpace:"nowrap",
            }}>
              <Icon as={Calendar} size={12} strokeWidth={2.5}/>
              Le rattraper maintenant
            </button>
          </div>
        </div>
      )}
      {enRattrapage && (
        <div style={{
          ...S.card,
          background:T.warningBg,
          borderLeft:`4px solid ${T.warning}`,
          padding:"12px 16px",
        }}>
          <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}>
            <div style={{display:"flex",alignItems:"flex-start",gap:8,flex:"1 1 200px"}}>
              <Icon as={Calendar} size={16} color={T.warning} strokeWidth={2.2} style={{flexShrink:0,marginTop:2}}/>
              <div>
                <div style={{fontSize:FONT.base.size,fontWeight:700,color:T.text,marginBottom:2}}>
                  Rattrapage — compte rendu du {dateStr}
                </div>
                <div style={{fontSize:FONT.sm.size,color:T.textSub,lineHeight:1.4}}>
                  Si tu avais commencé à saisir ce jour-là, tes saisies ont été rechargées. Le compte rendu sera bien daté du {dateKey}.
                </div>
              </div>
            </div>
            <button onClick={() => changerDateRapport(null)} style={{
              padding:"8px 12px",borderRadius:RADIUS.md,border:`1.5px solid ${T.warning}`,
              background:"transparent",color:T.warning,fontSize:FONT.sm.size,fontWeight:700,
              cursor:"pointer",fontFamily:"inherit",
              display:"inline-flex",alignItems:"center",gap:5,whiteSpace:"nowrap",
            }}>
              <Icon as={RotateCw} size={11} strokeWidth={2.5}/>
              Revenir à aujourd'hui
            </button>
          </div>
        </div>
      )}

      {/* ── Bandeau brouillon repris ── */}
      {brouillonRepris && (
        <div style={{
          ...S.card,
          background:T.infoBg,
          borderLeft:`4px solid ${T.info}`,
          padding:"12px 16px",
        }}>
          <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}>
            <div style={{display:"flex",alignItems:"flex-start",gap:8,flex:"1 1 200px"}}>
              <Icon as={Sparkles} size={16} color={T.info} strokeWidth={2.2} style={{flexShrink:0,marginTop:2}}/>
              <div>
                <div style={{fontSize:FONT.base.size,fontWeight:700,color:T.text,marginBottom:2}}>Brouillon repris</div>
                <div style={{fontSize:FONT.sm.size,color:T.textSub,lineHeight:1.4}}>
                  On a récupéré ce que tu avais commencé à saisir {enRattrapage ? `le ${dateKey}` : "aujourd'hui"}. Continue là où tu en étais.
                </div>
              </div>
            </div>
            <button onClick={repartirDeZero} style={{
              padding:"8px 12px",borderRadius:RADIUS.md,border:`1.5px solid ${T.info}`,
              background:"transparent",color:T.info,fontSize:FONT.sm.size,fontWeight:700,
              cursor:"pointer",fontFamily:"inherit",
              display:"inline-flex",alignItems:"center",gap:5,whiteSpace:"nowrap",
            }}>
              <Icon as={RotateCw} size={11} strokeWidth={2.5}/>
              Repartir de zéro
            </button>
          </div>
        </div>
      )}

      {/* ── Brouillon du formulaire bêta relu par l'ancien formulaire ── */}
      {brouillonConverti && (
        <div style={{ ...S.card, background:T.warningBg, borderLeft:`4px solid ${T.warning}`, padding:"12px 16px" }}>
          <div style={{display:"flex",alignItems:"flex-start",gap:8}}>
            <Icon as={AlertTriangle} size={16} color={T.warning} strokeWidth={2.2} style={{flexShrink:0,marginTop:2}}/>
            <div>
              <div style={{fontSize:FONT.base.size,fontWeight:700,color:T.text,marginBottom:2}}>Ton brouillon vient du nouveau formulaire</div>
              <div style={{fontSize:FONT.sm.size,color:T.textSub,lineHeight:1.4}}>
                Tes motifs ont été recopiés dans la remarque de chaque tâche. Vérifie tes tâches avant d'envoyer.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Bandeau règles à respecter (masqué dans l'espace ouvrier pour alléger) ── */}
      {!embedded && (
      <div style={{
        ...S.card,
        background:"#fff8e1",
        borderLeft:`4px solid ${T.accent}`,
        padding:"14px 16px",
      }}>
        <div style={{...S.sectionTitle("#b88800")}}>
          <Icon as={ClipboardList} size={13} strokeWidth={2.2}/>
          Avant de valider ton compte rendu
        </div>
        <ul style={{margin:0,padding:0,listStyle:"none",display:"flex",flexDirection:"column",gap:10}}>
          <li style={{display:"flex",alignItems:"flex-start",gap:8,fontSize:FONT.base.size,color:T.text,lineHeight:1.45}}>
            <Icon as={Clock} size={16} color="#b88800" strokeWidth={2} style={{flexShrink:0,marginTop:1}}/>
            <span>
              Le total de tes heures (tâches + trajets) doit faire <strong style={{color:"#b88800"}}>{fmtHeures(cibleHeures)}</strong>
              {" "}aujourd'hui{libelleRythme(year, week) ? ` (${libelleRythme(year, week).toLowerCase()})` : ""}.
            </span>
          </li>
          <li style={{display:"flex",alignItems:"flex-start",gap:8,fontSize:FONT.base.size,color:T.text,lineHeight:1.45}}>
            <Icon as={MessageSquare} size={16} color="#b88800" strokeWidth={2} style={{flexShrink:0,marginTop:1}}/>
            <span>
              Si une tâche n'a pas été réalisée ou est en cours, <strong>explique pourquoi</strong> dans la remarque.
            </span>
          </li>
          <li style={{display:"flex",alignItems:"flex-start",gap:8,fontSize:FONT.base.size,color:T.text,lineHeight:1.45}}>
            <Icon as={Camera} size={16} color="#b88800" strokeWidth={2} style={{flexShrink:0,marginTop:1}}/>
            <span>
              Merci de prendre <strong>au moins une photo par tâche</strong> pour qu'on puisse suivre l'avancement.
            </span>
          </li>
          <li style={{display:"flex",alignItems:"flex-start",gap:8,fontSize:FONT.base.size,color:T.text,lineHeight:1.45}}>
            <Icon as={ListPlus} size={16} color="#b88800" strokeWidth={2} style={{flexShrink:0,marginTop:1}}/>
            <span>
              Si tu as fait une tâche qui <strong>n'apparaît pas dans la liste</strong>, ajoute-la avec le bouton « Ajouter une tâche » en bas.
            </span>
          </li>
        </ul>
      </div>
      )}

      {/* ── Jour non travaillé (vendredi de semaine 4 jours, férié…) ── */}
      {jourNonTravaille && (
        <div style={{
          ...S.card, border:`1.5px solid ${T.infoBd || T.border}`, padding:"14px 16px",
          display:"flex", alignItems:"flex-start", gap:10,
        }}>
          <Icon as={Clock} size={18} color={T.info} strokeWidth={2} style={{flexShrink:0, marginTop:1}}/>
          <div style={{fontSize:FONT.base.size, color:T.text, lineHeight:1.5}}>
            {cibleJour.journeeEntiere ? (
              <><strong>Absence enregistrée</strong> — {cibleJour.explication} </>
            ) : (
              <><strong>Jour non travaillé</strong> — aucune heure n'est attendue aujourd'hui
              {libelleRythme(year, week) === "Semaine de 4 jours" ? " (semaine de 4 jours : lundi → jeudi)" : ""}. </>
            )}
            Si tu as quand même travaillé, contacte ton conducteur de travaux.
          </div>
        </div>
      )}

      <>
      {/* Parcours unique (CR-6) : la journée attendue et la consigne ; la liste
          des tâches prévues suit directement (plus de « comme prévu »). */}
      {parcoursOn && (
        <EnteteParcours T={T} cibleHeures={cibleHeures} fmtH={(h) => fmtHeures(h)} journeeEtat={journeeEtat}
          nbPrevues={taches.filter(estLignePrevue).length} onDicter={ouvrirDictee} dicteeFaite={!!dictee?.texte}
          onAutreChose={ouvrirPhasage}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
            <button onClick={() => { if (window.confirm("Tout effacer et repartir du planning du jour ? Ce que tu as saisi sera perdu.")) repartirDeZero(); }} style={{ ...S.btn(T.textSub, "transparent"), width: "auto", marginTop: 0, padding: "10px 14px", fontSize: FONT.base.size, border: `1px solid ${T.border}` }}>
              Recommencer
            </button>
            {friseOption ? (
              <button onClick={() => setFriseOuverte(o => !o)} style={{ ...S.btn(T.text, T.bg), width: "auto", marginTop: 0, padding: "10px 14px", fontSize: FONT.base.size }}>
                <Icon as={Clock} size={15}/> Frise horaire
              </button>
            ) : null}
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, fontSize: FONT.sm.size + 1, color: T.textSub }}>
            <input type="checkbox" checked={friseOption} onChange={e => {
              setFriseOption(e.target.checked); if (!e.target.checked) setFriseOuverte(false);
              try { localStorage.setItem(`cr_frise::${ouvrier.trim()}`, e.target.checked ? "1" : "0"); } catch { /* privé */ }
            }}/> Option : saisir mes heures avec une frise horaire
          </label>
        </EnteteParcours>
      )}
      {parcoursOn && friseOption && friseOuverte && (
        <FriseHoraire T={T} cibleHeures={cibleHeures}
          lignes={taches.map((t, idx) => ({ t, idx })).filter(({ t }) => t.statut !== "non_faite" && String(t.planifie ?? "").trim()).map(({ t, idx }) => ({ idx, nom: t.planifie }))}
          onAppliquer={(durees) => { touche(); setTaches(arr => appliquerFrise(arr, durees)); setFriseOuverte(false); }}
          onFermer={() => setFriseOuverte(false)}/>
      )}
      {/* ── Compteur total journée ── */}
      {!jourNonTravaille && (() => {
        const col = matchCible ? T.success : Math.abs(ecartH) > 1 ? T.danger : T.warning;
        const bg  = matchCible ? T.successBg : Math.abs(ecartH) > 1 ? T.dangerBg : T.warningBg;
        const bdr = matchCible ? T.successBd : Math.abs(ecartH) > 1 ? T.dangerBd : T.warningBd;
        const pct = cibleHeures > 0 ? Math.min(100, (totalJourneeH / cibleHeures) * 100) : (totalJourneeH > 0 ? 100 : 0);
        return (
          <div style={{
            ...S.card,
            // Sticky → besoin d'un fond opaque, sinon la teinte sémantique à 12%
            // laisse passer le contenu en dessous quand on scrolle. On superpose
            // donc la teinte sur du blanc + on renforce le shadow pour détacher.
            background:`linear-gradient(${bg}, ${bg}), ${T.surface}`,
            border:`1.5px solid ${bdr}`, padding:"14px 16px",
            position:"sticky", top:8, zIndex:10,
            boxShadow:"0 4px 16px rgba(0,0,0,0.10)",
          }} id="cr-journee">
            <div style={{display:"flex",alignItems:"baseline",justifyContent:"space-between",gap:8,marginBottom:8}}>
              <div style={{...S.sectionTitle(col), marginBottom:0}}>
                <Icon as={Clock} size={13} strokeWidth={2.2}/>
                {estV2 ? "Ma journée" : "Total de ma journée"}
              </div>
              {estV2 ? (
                // v2 : « X h placées sur Y h · reste Z », en heures et minutes.
                <div style={{fontSize:FONT.lg.size+2,fontWeight:800,color:T.text,letterSpacing:-0.3,lineHeight:1.15,textAlign:"right"}}>
                  {fmtMinutes(Math.round(totalJourneeH*60))} <span style={{fontSize:FONT.base.size,color:T.textSub,fontWeight:600}}>placées sur {fmtMinutes(Math.round(cibleHeures*60))}</span>
                  {envoiV2.resteMin !== 0 && (
                    <span style={{fontSize:FONT.base.size,color:col,fontWeight:800}}> · {envoiV2.resteMin > 0 ? `reste ${fmtMinutes(envoiV2.resteMin)}` : `${fmtMinutes(-envoiV2.resteMin)} de trop`}</span>
                  )}
                </div>
              ) : (
              <div style={{fontSize:FONT.h2.size,fontWeight:800,color:col,letterSpacing:-0.5,lineHeight:1}}>
                {fmtHeures(totalJourneeH)}
                <span style={{fontSize:FONT.base.size,color:T.textMuted,fontWeight:600,marginLeft:4}}>/ {fmtHeures(cibleHeures)}</span>
              </div>
              )}
            </div>
            <div style={{height:6,background:"rgba(0,0,0,0.06)",borderRadius:RADIUS.sm,overflow:"hidden"}}>
              <div style={{height:"100%",width:`${pct}%`,background:col,borderRadius:RADIUS.sm,transition:"width .3s"}}/>
            </div>
            <div style={{fontSize:FONT.sm.size+1,color:col,marginTop:6,fontWeight:600,display:"flex",alignItems:"center",gap:5}}>
              {estV2
                ? (envoiV2.peutEnvoyer
                    ? <><Icon as={Check} size={13} strokeWidth={2.5}/> Tout est placé : tu peux envoyer</>
                    : <>
                        {envoiV2.phrase}
                        {manques.some(m => m.type === "ligne") && (
                          <button onClick={allerAuxManques} style={{
                            marginLeft:"auto", flexShrink:0, minHeight:32, padding:"0 10px", borderRadius:RADIUS.md,
                            border:`1.5px solid ${col}`, background:T.surface, color:col, fontFamily:"inherit",
                            fontSize:FONT.sm.size+1, fontWeight:800, cursor:"pointer",
                          }}>Voir ce qui manque</button>
                        )}
                      </>)
                : matchCible
                ? <><Icon as={Check} size={13} strokeWidth={2.5}/> Tu peux soumettre ton compte rendu</>
                : ecartH < 0
                  ? `Il manque ${fmtHeures(-ecartH)} pour atteindre la cible`
                  : `Tu dépasses de ${fmtHeures(ecartH)} — réduis tes heures de tâches ou de trajet`}
            </div>
            <div style={{fontSize:FONT.xs.size+1,color:T.textMuted,marginTop:4}}>
              {fmtH(totalTachesH)}h de tâches
              {totalTrajetMin > 0 && ` + ${totalTrajetMin} min de trajet (${fmtH(totalTrajetMin/60)}h)`}
              {totalIndirectesH > 0 && ` + ${fmtH(totalIndirectesH)}h indirectes`}
            </div>
            {cibleJour.explication && (
              <div style={{fontSize:FONT.xs.size+1,color:T.text,marginTop:4,fontWeight:600}}>
                Cible réduite : {cibleJour.explication}
              </div>
            )}
            {(absencesJour.etat === "indisponible" || absencesJour.etat === "sans_fiche") && (
              <div style={{fontSize:FONT.xs.size,color:T.textMuted,marginTop:4}}>
                Absences non vérifiées ({absencesJour.etat === "sans_fiche" ? "fiche ressource introuvable" : "lecture impossible"}) : cible du rythme de l'entreprise.
              </div>
            )}
            {lastSaved && (
              <div style={{
                fontSize:FONT.xs.size,color:T.textMuted,marginTop:6,
                display:"flex",alignItems:"center",gap:4,fontStyle:"italic",
              }}>
                <Icon as={Check} size={10} color={T.success} strokeWidth={2.5}/>
                Sauvegardé à {lastSaved.toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"})} — tu peux fermer la page sans perdre tes saisies
              </div>
            )}
          </div>
        );
      })()}

      {/* ── Heures indirectes (P7) ── */}
      {(() => {
        // Liste des chantiers proposés pour le rattachement : prioritairement ceux
        // déjà présents dans les tâches du jour (sans doublons), sinon tous les
        // chantiers actifs.
        const chantiersDuJour = Array.from(new Set(taches.map(t => t.chantier_id).filter(Boolean)));
        // Règle chantierNosEquipes.mjs (tâche 6 « Chantiers sous-traités ») :
        // pas d'heures indirectes sur un chantier sous-traité. Liste lue dans
        // la copie planning_config, qui porte mode_execution pour un chantier
        // sous-traité depuis la migration 20261212062423 (tâche 6b).
        const tousChantiers = (planData?.chantiersData || []).filter(c => estChantierNosEquipes(c, { inclureTermines: true }));
        const chantiersProposes = chantiersDuJour.length > 0
          ? tousChantiers.filter(c => chantiersDuJour.includes(c.id))
          : tousChantiers;
        const presets = ["Intempéries", "Nettoyage", "SAV", "Trajet supp.", "Préparation chantier"];
        const addIndirect = () => { touche(); setHeuresIndirectes(prev => [...prev, { motif: "", chantier_id: chantiersProposes[0]?.id || "", heures: "" }]); };
        const removeIndirect = (i) => setHeuresIndirectes(prev => prev.filter((_, idx) => idx !== i));
        const updateIndirect = (i, patch) => { touche(); setHeuresIndirectes(prev => prev.map((x, idx) => idx === i ? { ...x, ...patch } : x)); };
        // Embarqué : replié tant qu'il n'y a rien → un simple bouton "+".
        if (embedded && !showIndirectes && heuresIndirectes.length === 0) {
          return (
            <div style={{margin:"12px 16px"}}>
              <button onClick={()=>{ setShowIndirectes(true); addIndirect(); }} style={{
                width:"100%", padding:"12px", border:"1.5px dashed #b2741666", borderRadius:RADIUS.xl,
                background:"rgba(178,116,22,0.05)", color:"#b27416", fontFamily:"inherit",
                fontSize:FONT.base.size, fontWeight:700, cursor:"pointer",
                display:"flex", alignItems:"center", justifyContent:"center", gap:6,
              }}>
                <Icon as={Plus} size={14} strokeWidth={2.2}/>
                Heures indirectes (intempéries, SAV…)
              </button>
            </div>
          );
        }
        return (
          <div id="cr-indirectes" style={{...S.card, borderLeft:`4px solid #b27416`, padding:"14px 16px", scrollMarginTop:120}}>
            <div style={{...S.sectionTitle("#b27416")}}>
              <Icon as={AlertTriangle} size={13} strokeWidth={2.2}/>
              Heures indirectes (intempéries, SAV, nettoyage…)
            </div>
            {heuresIndirectes.length === 0 ? (
              <div style={{fontSize:FONT.xs.size+1, color:T.textMuted, marginBottom:8, lineHeight:1.4}}>
                Optionnel. Pour les heures qui ne tombent sur aucune tâche vendue.
              </div>
            ) : (
              <div style={{display:"flex", flexDirection:"column", gap:8, marginBottom:8}}>
                {heuresIndirectes.map((h, i) => (
                  <div key={i} style={{
                    background: T.surface, border:`1px solid ${T.border}`,
                    borderRadius: RADIUS.md, padding:"10px 12px",
                    display:"flex", flexDirection:"column", gap:8,
                  }}>
                    <div style={{display:"flex", flexWrap:"wrap", gap:4}}>
                      {presets.map(p => (
                        <button key={p} onClick={() => updateIndirect(i, { motif: p })} style={{
                          padding:"4px 8px", borderRadius:RADIUS.md, cursor:"pointer",
                          fontFamily:"inherit", fontSize:FONT.xs.size+1, fontWeight:600,
                          border: "1.5px solid",
                          borderColor: h.motif === p ? "#b27416" : T.border,
                          background: h.motif === p ? "rgba(178,116,22,0.10)" : T.bg,
                          color: h.motif === p ? "#b27416" : T.textMuted,
                        }}>{p}</button>
                      ))}
                    </div>
                    <input
                      type="text" placeholder="Motif (ou choisis ci-dessus)"
                      value={h.motif}
                      onChange={e => updateIndirect(i, { motif: e.target.value })}
                      style={{
                        width:"100%", padding:"8px 10px", borderRadius:RADIUS.md,
                        border:`1.5px solid ${T.border}`, background:T.bg, color:T.text,
                        fontSize:FONT.base.size, fontFamily:"inherit", outline:"none",
                      }}
                    />
                    <div style={{display:"grid", gridTemplateColumns:"1fr 90px 28px", gap:6, alignItems:"center"}}>
                      <select
                        value={h.chantier_id || ""}
                        onChange={e => updateIndirect(i, { chantier_id: e.target.value })}
                        style={{
                          padding:"8px 10px", borderRadius:RADIUS.md,
                          border:`1.5px solid ${T.border}`, background:T.bg, color:T.text,
                          fontSize:FONT.base.size, fontFamily:"inherit", outline:"none",
                        }}
                      >
                        <option value="">— Choisir chantier —</option>
                        {chantiersProposes.map(c => (
                          <option key={c.id} value={c.id}>{c.nom || c.id}</option>
                        ))}
                      </select>
                      <div style={{display:"flex", alignItems:"center", gap:4}}>
                        <input
                          type="number" min="0" max="12" step="0.25"
                          value={h.heures}
                          onChange={e => updateIndirect(i, { heures: e.target.value })}
                          placeholder="h"
                          style={{
                            width:60, padding:"8px 6px", borderRadius:RADIUS.md,
                            border:`1.5px solid ${T.border}`, background:T.bg, color:T.text,
                            fontSize:16, fontWeight:700, fontFamily:"inherit", outline:"none",
                            textAlign:"center",
                          }}
                        />
                        <span style={{fontSize:FONT.xs.size+1, color:T.textMuted, fontWeight:600}}>h</span>
                      </div>
                      <button onClick={() => removeIndirect(i)} style={{
                        background:"transparent", border:"none", cursor:"pointer",
                        color:T.danger, padding:4, display:"flex", alignItems:"center", justifyContent:"center",
                      }}>
                        <Icon as={X} size={14} strokeWidth={2.5}/>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <button onClick={addIndirect} style={{
              ...S.btn("#fff", T.text),
              fontSize: FONT.sm.size,
              padding: "8px 12px",
            }}>
              <Icon as={Plus} size={14} strokeWidth={2.2}/>
              Ajouter une heure indirecte
            </button>
          </div>
        );
      })()}

      {/* ── Mon temps de trajet ── */}
      <div style={{...S.card, borderLeft:`4px solid ${T.info}`, padding:"14px 16px"}}>
        <div style={{...S.sectionTitle(T.info)}}>
          <Icon as={Car} size={13} strokeWidth={2.2}/>
          Mon temps de trajet
        </div>
        {[
          { label:"Trajet matin (aller)", value:trajetMatin, setter:(v) => { touche(); setTrajetMatin(v); } },
          { label:"Trajet soir (retour)", value:trajetSoir,  setter:(v) => { touche(); setTrajetSoir(v); } },
        ].map(({label, value, setter}, i) => (
          <div key={i} style={{marginBottom: i===0 ? 10 : 0}}>
            <div style={{fontSize:FONT.xs.size,fontWeight:700,color:T.text,marginBottom:6,letterSpacing:0.3}}>{label}</div>
            <div style={{display:"flex",alignItems:"center",gap:5,flexWrap:"wrap"}}>
              {[15, 30, 45, 60].map(m => (
                <button key={m} onClick={()=>setter(String(m))} style={{
                  padding:"7px 10px",borderRadius:RADIUS.md,border:"1.5px solid",cursor:"pointer",
                  fontFamily:"inherit",fontSize:FONT.sm.size,fontWeight:700,transition:"all .1s",
                  borderColor: parseInt(value)===m ? T.info : T.border,
                  background:  parseInt(value)===m ? `${T.info}15` : T.surface,
                  color:       parseInt(value)===m ? T.info : T.textMuted,
                }}>{m} min</button>
              ))}
              <input type="number" min="0" max="600" step="5"
                value={value}
                onChange={e=>setter(e.target.value)}
                placeholder="Autre"
                style={{width:64,padding:"7px 6px",border:`1.5px solid ${T.border}`,
                  borderRadius:RADIUS.md,fontSize:16,fontWeight:700,fontFamily:"inherit",
                  outline:"none",textAlign:"center",color:T.text,background:T.surface}}
              />
              <span style={{fontSize:FONT.xs.size+1,color:T.textMuted,fontWeight:600}}>min</span>
            </div>
          </div>
        ))}
      </div>

      {/* Tâches */}
      {taches.length===0 && (
        <div style={{...S.card, textAlign:"center", padding:"32px 24px"}}>
          <div style={{
            width:64,height:64,borderRadius:"50%",margin:"0 auto 12px",
            background:T.bg, border:`1px solid ${T.border}`,
            display:"flex",alignItems:"center",justifyContent:"center",color:T.textMuted,
          }}>
            <Icon as={todayJour ? ClipboardList : Coffee} size={32} strokeWidth={1.5}/>
          </div>
          <div style={{fontSize:FONT.md.size+1,fontWeight:700,color:T.text,marginBottom:6}}>Aucune tâche planifiée</div>
          <div style={{fontSize:FONT.base.size,color:T.textMuted,marginBottom:16,lineHeight:1.5}}>
            {todayJour ? `Rien n'est planifié pour toi ce ${todayJour}.` : "Bon week-end !"}
          </div>
          <button onClick={parcoursOn ? ouvrirPhasage : estV2 ? () => setPanneauAutreChose(true) : addTacheLibre} style={S.btn("#fff", T.text)}>
            <Icon as={Plus} size={16} strokeWidth={2.2}/>
            {estV2 ? "J'ai fait autre chose" : "Ajouter une tâche manuellement"}
          </button>
        </div>
      )}

      {chantierGroups.map(group => (
        <div key={group.key} style={embedded ? {
          margin:"12px 12px", background:T.surface, border:`1px solid ${T.border}`,
          borderLeft:`5px solid ${group.isLibres ? T.borderHover : (group.chantier_couleur || T.info)}`,
          borderRadius:RADIUS.xl, boxShadow:"0 2px 8px rgba(16,24,40,0.06)", overflow:"hidden",
        } : { display:"contents" }}>
          {(embedded || hasMultipleGroups || group.isLibres) && (
            <div
              onClick={embedded ? () => setCollapsedChantiers(c => ({ ...c, [group.key]: !c[group.key] })) : undefined}
              style={embedded ? {
              padding:"12px 14px",
              background: group.isLibres ? T.bg : `${group.chantier_couleur}14`,
              borderBottom: collapsedChantiers[group.key] ? "none" : `1px solid ${T.border}`,
              display:"flex", alignItems:"center", gap:10, cursor:"pointer",
            } : {
              margin:"16px 16px 0",
              padding:"12px 14px",
              background: group.isLibres ? T.bg : `${group.chantier_couleur}1F`,
              borderRadius: RADIUS.lg,
              borderLeft: `4px solid ${group.isLibres ? T.borderHover : group.chantier_couleur}`,
              display:"flex", alignItems:"center", gap:10,
            }}>
              {!group.isLibres && (
                <span style={{
                  width:14, height:14, borderRadius:"50%",
                  background: group.chantier_couleur,
                  boxShadow: `0 0 0 3px ${group.chantier_couleur}33`,
                  flexShrink: 0,
                }}/>
              )}
              <div style={{flex:1, minWidth:0}}>
                <div style={{fontSize:FONT.xs.size,fontWeight:700,letterSpacing:1.5,textTransform:"uppercase",color:T.textMuted}}>
                  {group.isLibres ? "Tâches ajoutées" : "Chantier"}
                </div>
                <div style={{fontSize:FONT.md.size+1,fontWeight:800,color:T.text,letterSpacing:-0.2,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                  {group.chantier_nom}
                </div>
              </div>
              {embedded && (
                <>
                  <span style={{ flexShrink:0, background:T.bg, color:T.textSub, borderRadius:RADIUS.pill,
                    padding:"3px 9px", fontSize:FONT.xs.size, fontWeight:800 }}>
                    {group.items.filter(x=>x.t.statut).length}/{group.items.length}
                  </span>
                  <Icon as={ChevronRight} size={16} style={{ color:T.textMuted, flexShrink:0,
                    transform: collapsedChantiers[group.key] ? "none" : "rotate(90deg)", transition:"transform .2s" }}/>
                </>
              )}
            </div>
          )}
          {!collapsedChantiers[group.key] && (<>

      {group.items.map(({ t, idx }, gi) => {
        if (estV2) {
          // Formulaire bêta : une carte par tâche (TacheCarteV2), toutes ouvertes.
          const maj = (fn) => { touche(); setTaches(arr => arr.map((x, i) => i === idx ? fn(x) : x)); };
          return (
            <TacheCarteV2 key={idx} t={t} T={T}
              info={t.tache_id ? infosParTache[String(t.tache_id)] || null : null}
              infosEtat={infosEtat}
              resteMin={envoiV2 ? envoiV2.resteMin : 0}
              onMaj={maj}
              onSupprimer={carteRetirable(t) ? () => supprimerTache(idx) : null}
              onModifierNouvelle={t.origine === ORIGINE_NOUVELLE ? () => setEditionNouvelle({ idx, chantierId: t.chantier_id, ligne: t }) : null}
              chantiers={chantiers}
              onOuvrirCommande={embedded && onOuvrirCommande ? onOuvrirCommande : null}
              horsConnexion={horsConnexion}
              ancre={`cr-tache-${idx}`}
              aSignaler={montrerManques}
              vientDEtreAjoutee={surbrillance === idx}
              parcours={parcoursOn}
              prevuTexte={parcoursOn ? phrasePrevu(attendus[idx]) : null}
              liaison={(() => {
                const l = liaisonDe(t);
                return l ? {
                  ...l,
                  onAccepter: () => l.proposition && accepterProposition(idx, l.proposition),
                  onChoisir: () => ouvrirLiaison(idx, false),
                  onCreer: () => ouvrirLiaison(idx, true),
                } : null;
              })()}
              minutesJournee={minutesJourneeTaches({ cibleHeures, trajetMinutes: totalTrajetMin, indirectesHeures: totalIndirectesH })}
              declarationsCollegues={parcoursOn && t.tache_id ? declParTache[String(t.tache_id)] || null : null}
              onAccordCollegue={() => { const d = (declParTache[String(t.tache_id)] || []).slice(-1)[0]; const info = infoDe(t); maj(x => confirmerCollegue(x, d, { avancementActuel: info?.avancement ?? null, suivi: suiviDepuisInfo(info) })); }}
              onDesaccordCollegue={() => { const d = (declParTache[String(t.tache_id)] || []).slice(-1)[0]; maj(x => contesterCollegue(x, d)); }}
              champPhotosApres={(apres, onChange) => (
                <PhotosPicker photos={apres} onChange={onChange}
                  pathPrefix={`rapports/${ouvrier}/${dateKey}/tache-${idx}-apres`}
                  color={t.chantier_couleur || T.info} label="Photo après"/>
              )}
              photos={(
                <div style={{marginTop:12,paddingTop:12,borderTop:`1px dashed ${T.border}`}}>
                  {/* Les photos « après » ont leur propre bloc : ici, les autres. */}
                  <PhotosPicker
                    photos={photosAutres(t)}
                    onChange={(arr)=>{ maj(x => majPhotosAutres(x, arr)); }}
                    pathPrefix={`rapports/${ouvrier}/${dateKey}/tache-${idx}`}
                    color={t.chantier_couleur || T.info}
                    label="Photos de la tâche"
                  />
                </div>
              )}
            />
          );
        }
        const dureeOk    = t.statut==="non_faite" || (t.heures_reelles && parseFloat(t.heures_reelles)>0);
        const avRenseigne = !(t.avancement===""||t.avancement===undefined||t.avancement===null);
        const av100 = parseInt(t.avancement)===100;
        const expliRequise = t.statut==="en_cours"||t.statut==="non_faite";
        const explOk = !!t.remarque?.trim();
        const stLabel = !t.statut ? (t.aReprendre ? "À reprendre" : "À remplir") : t.statut==="faite" ? "Faite" : t.statut==="en_cours" ? "En cours" : "Non faite";
        const stColor = !t.statut ? (t.aReprendre ? "#c2410c" : "#c07800") : t.statut==="faite" ? T.success : t.statut==="en_cours" ? "#c07800" : T.danger;
        const ouverte = !embedded || openTache === idx;
        return (
        <div key={idx} style={embedded ? {
          padding:"12px 14px",
          ...(gi > 0 ? { borderTop:`1px solid ${T.border}` } : {}),
        } : {...S.card, borderLeft:`4px solid ${t.chantier_couleur||T.info}`}}>
          {embedded && (
            <button onClick={()=>setOpenTache(o => o===idx ? null : idx)} style={{
              width:"100%", display:"flex", alignItems:"center", gap:10, textAlign:"left",
              background:"transparent", border:"none", cursor:"pointer", fontFamily:"inherit", padding:0,
              marginBottom: ouverte ? 12 : 0,
            }}>
              <span style={{ width:9, height:9, borderRadius:"50%", background:stColor, flexShrink:0, boxShadow:`0 0 0 3px ${stColor}22` }}/>
              <span style={{ flex:1, minWidth:0, fontSize:FONT.md.size, fontWeight:700, color:T.text,
                overflow:"hidden", textOverflow:"ellipsis", whiteSpace: ouverte ? "normal" : "nowrap" }}>
                {t.planifie?.trim() || "Nouvelle tâche"}
              </span>
              <span style={{ flexShrink:0, background:`${stColor}1f`, color:stColor, borderRadius:RADIUS.pill,
                padding:"3px 9px", fontSize:FONT.xs.size, fontWeight:800 }}>{stLabel}</span>
              <Icon as={ChevronRight} size={16} style={{ color:T.textMuted, flexShrink:0,
                transform: ouverte ? "rotate(90deg)" : "none", transition:"transform .2s" }}/>
            </button>
          )}
          {ouverte && (<>
          <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:10,flexWrap:"wrap"}}>
            {t.chantier_nom && (
              <div style={{display:"inline-block",background:t.chantier_couleur+"33",color:T.text,
                borderRadius:RADIUS.sm,padding:"2px 8px",fontSize:FONT.xs.size,fontWeight:700,textTransform:"uppercase",
                letterSpacing:1}}>{t.chantier_nom}</div>
            )}
            {t.pourTout && (
              <span style={{display:"inline-flex",alignItems:"center",gap:4,
                background:T.infoBg,color:T.info,
                borderRadius:RADIUS.sm,padding:"2px 8px",fontSize:FONT.xs.size,fontWeight:700}}>
                <Icon as={Users} size={11} strokeWidth={2.2}/> Pour tous
              </span>
            )}
            {t.aReprendre && (
              <span style={{display:"inline-flex",alignItems:"center",gap:4,
                background:"#f9731622",color:"#c2410c",
                borderRadius:RADIUS.sm,padding:"2px 8px",fontSize:FONT.xs.size,fontWeight:700}}>
                <Icon as={RotateCw} size={11} strokeWidth={2.2}/>
                À reprendre{t.date_prevue ? ` — prévue le ${t.date_prevue.slice(8,10)}/${t.date_prevue.slice(5,7)}` : ""} · {t.avancement_actuel || 0}%
              </span>
            )}
            {t.duree && (
              <span style={{display:"inline-flex",alignItems:"center",gap:4,
                background:T.warningBg,color:"#c07800",
                borderRadius:RADIUS.sm,padding:"2px 8px",fontSize:FONT.xs.size,fontWeight:700}}>
                <Icon as={Hourglass} size={11} strokeWidth={2.2}/> {t.duree}h estimée{t.duree>1?"s":""}
              </span>
            )}
            {t.libre && (
              <button onClick={()=>supprimerTache(idx)} style={{
                marginLeft:"auto",
                display:"inline-flex",alignItems:"center",gap:4,
                background:T.dangerBg,border:`1px solid ${T.dangerBd}`,
                borderRadius:RADIUS.sm,padding:"4px 9px",
                color:T.danger,fontSize:FONT.xs.size,fontWeight:700,
                cursor:"pointer",fontFamily:"inherit",
              }}>
                <Icon as={Trash2} size={11} strokeWidth={2.2}/>
                Supprimer
              </button>
            )}
          </div>
          {t.libre && (
            <div style={{
              marginBottom:10,padding:"10px 12px",
              background: t.chantier_id ? `${t.chantier_couleur}14` : T.dangerBg,
              border:`1.5px solid ${t.chantier_id ? `${t.chantier_couleur}55` : T.dangerBd}`,
              borderRadius:RADIUS.lg,
            }}>
              <div style={{...S.sectionTitle(t.chantier_id ? T.text : T.danger), marginBottom:8, fontSize:FONT.xs.size}}>
                <Icon as={ClipboardList} size={12} strokeWidth={2.2}/>
                Chantier concerné
                {!t.chantier_id && (
                  <span style={{fontSize:9,background:T.danger,color:"#fff",borderRadius:RADIUS.sm,padding:"1px 5px",fontWeight:800,letterSpacing:0}}>OBLIGATOIRE</span>
                )}
              </div>
              <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
                {chantiers.map(c => {
                  const sel = t.chantier_id === c.id;
                  return (
                    <button key={c.id} onClick={()=>setTacheChantier(idx, c.id)} style={{
                      padding:"7px 12px",borderRadius:RADIUS.md,border:"1.5px solid",cursor:"pointer",
                      fontFamily:"inherit",fontSize:FONT.sm.size,fontWeight:700,transition:"all .1s",
                      borderColor: sel ? c.couleur : T.border,
                      background:  sel ? `${c.couleur}33` : T.surface,
                      color:       T.text,
                      display:"inline-flex",alignItems:"center",gap:5,
                    }}>
                      <span style={{width:10,height:10,borderRadius:"50%",background:c.couleur,
                        border:`1.5px solid ${sel ? c.couleur : T.border}`}}/>
                      {c.nom}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {t.libre ? (
            <textarea value={t.planifie} onChange={e=>setTachePlanifie(idx,e.target.value)}
              placeholder="Décris la tâche…"
              style={{...S.input,resize:"none",minHeight:60,marginBottom:10,fontSize:16}}/>
          ) : (
            <div style={{fontSize:FONT.md.size+1,fontWeight:600,color:T.text,marginBottom:12,lineHeight:1.4}}>{t.planifie}</div>
          )}

          {/* Boutons statut */}
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:8,marginBottom:12}}>
            {[
              ["faite",     Check,   "Faite",     T.success, T.successBg, T.successBd],
              ["en_cours",  RotateCw,"En cours",  T.warning, T.warningBg, T.warningBd],
              ["non_faite", X,       "Non faite", T.danger,  T.dangerBg,  T.dangerBd ],
            ].map(([val,IconComp,lb,col,bg,bdr])=>{
              const active = t.statut===val;
              return (
                <button key={val} onClick={()=>setStatut(idx,val)} style={{
                  padding:"10px 4px",borderRadius:RADIUS.lg,border:"2px solid",cursor:"pointer",
                  fontFamily:"inherit",fontSize:FONT.sm.size+1,fontWeight:700,transition:"all .12s",
                  borderColor: active ? bdr : T.border,
                  background:  active ? bg  : T.surface,
                  color:       active ? col : T.textMuted,
                  display:"flex",flexDirection:"column",alignItems:"center",gap:4,
                }}>
                  <Icon as={IconComp} size={20} strokeWidth={2.2}/>
                  <span style={{fontSize:FONT.xs.size}}>{lb}</span>
                </button>
              );
            })}
          </div>

          {/* Durée + Avancement — masqués pour non_faite (heures auto à 0, av auto à 0) */}
          {t.statut !== "non_faite" && (
          <div style={{display:"flex",gap:10,marginBottom:10,flexWrap:"wrap"}}>

            {/* Durée — OBLIGATOIRE */}
            <div style={{
              flex:"1 1 200px",
              background: dureeOk ? T.successBg : T.dangerBg,
              border:    `1.5px solid ${dureeOk ? T.successBd : T.dangerBd}`,
              borderRadius:RADIUS.lg, padding:"11px 12px",
            }}>
              <div style={{...S.sectionTitle(dureeOk ? T.success : T.danger), marginBottom:8, fontSize:FONT.xs.size}}>
                <Icon as={Clock} size={12} strokeWidth={2.2}/>
                Durée réelle
                <span style={{fontSize:9,background:T.danger,color:"#fff",borderRadius:RADIUS.sm,padding:"1px 5px",fontWeight:800,letterSpacing:0}}>OBLIGATOIRE</span>
              </div>
              <div style={{display:"flex",alignItems:"center",gap:5,flexWrap:"wrap"}}>
                {[0.5,1,1.5,2,3,4].map(h=>{
                  const sel = parseFloat(t.heures_reelles)===h;
                  return (
                    <button key={h} onClick={()=>setTacheHeures(idx,String(h))} style={{
                      padding:"7px 8px",borderRadius:RADIUS.md,border:"1.5px solid",cursor:"pointer",
                      fontFamily:"inherit",fontSize:FONT.sm.size,fontWeight:700,transition:"all .1s",
                      borderColor: sel ? T.successBd : T.border,
                      background:  sel ? T.successBg : T.surface,
                      color:       sel ? T.success : T.textMuted,
                    }}>{h}h</button>
                  );
                })}
                <input type="number" min="0.5" max="24" step="0.5"
                  value={t.heures_reelles||""}
                  onChange={e=>setTacheHeures(idx,e.target.value)}
                  placeholder="Autre"
                  style={{width:58,padding:"7px 6px",border:`1.5px solid ${T.border}`,
                    borderRadius:RADIUS.md,fontSize:16,fontWeight:700,fontFamily:"inherit",
                    outline:"none",textAlign:"center",color:T.text,background:T.surface}}
                />
              </div>
            </div>

            {/* Avancement % — affiché uniquement pour "en cours".
                Pour faite → 100% auto, pour non_faite → 0% auto (cf. setStatut). */}
            {t.statut === "en_cours" && (
            <div style={{
              flex:"1 1 200px",
              background: !avRenseigne ? T.dangerBg : av100 ? T.successBg : "rgba(139,92,246,0.06)",
              border:    `1.5px solid ${!avRenseigne ? T.dangerBd : av100 ? T.successBd : "rgba(139,92,246,0.30)"}`,
              borderRadius:RADIUS.lg, padding:"11px 12px",
            }}>
              <div style={{...S.sectionTitle(!avRenseigne ? T.danger : av100 ? T.success : "#8b5cf6"), marginBottom:8, fontSize:FONT.xs.size}}>
                <Icon as={BarChart3} size={12} strokeWidth={2.2}/>
                Avancement
                {!avRenseigne && (
                  <span style={{fontSize:9,background:T.danger,color:"#fff",borderRadius:RADIUS.sm,padding:"1px 5px",fontWeight:800,letterSpacing:0}}>OBLIGATOIRE</span>
                )}
              </div>
              <div style={{display:"flex",gap:5,flexWrap:"wrap",marginBottom:8}}>
                {[0,25,50,75,100].map(p=>{
                  const sel = parseInt(t.avancement)===p;
                  const colSel = p===100 ? T.success : "#8b5cf6";
                  const bgSel  = p===100 ? T.successBg : "rgba(139,92,246,0.15)";
                  const bdrSel = p===100 ? T.successBd : "rgba(139,92,246,0.35)";
                  return (
                    <button key={p} onClick={()=>setTacheAvancement(idx,String(p))} style={{
                      padding:"6px 8px",borderRadius:RADIUS.md,border:"1.5px solid",cursor:"pointer",
                      fontFamily:"inherit",fontSize:FONT.sm.size,fontWeight:700,transition:"all .1s",
                      borderColor: sel ? bdrSel : T.border,
                      background:  sel ? bgSel  : T.surface,
                      color:       sel ? colSel : T.textMuted,
                      display:"inline-flex",alignItems:"center",gap:3,
                    }}>
                      {p===100 && <Icon as={Check} size={11} strokeWidth={2.5}/>}
                      {p}%
                    </button>
                  );
                })}
              </div>
              <div style={{display:"flex",alignItems:"center",gap:8}}>
                <input type="range" min="0" max="100" step="5"
                  value={t.avancement||0}
                  onChange={e=>setTacheAvancement(idx,e.target.value)}
                  style={{flex:1,accentColor:av100 ? T.success : "#8b5cf6"}}
                />
                <span style={{fontSize:FONT.md.size,fontWeight:800,color:av100 ? T.success : "#8b5cf6",minWidth:36,textAlign:"right"}}>
                  {t.avancement||0}%
                </span>
              </div>
              <div style={{height:4,background:T.border,borderRadius:RADIUS.sm,marginTop:6,overflow:"hidden"}}>
                <div style={{height:"100%",borderRadius:RADIUS.sm,transition:"width .3s",
                  background: av100 ? T.success : "#8b5cf6",
                  width:`${t.avancement||0}%`}}/>
              </div>
            </div>
            )}
          </div>
          )}

          {/* Remarque tâche */}
          <div>
            {expliRequise && (
              <div style={{...S.sectionTitle(explOk ? T.success : T.danger), marginBottom:6, fontSize:FONT.xs.size}}>
                <Icon as={MessageSquare} size={12} strokeWidth={2.2}/>
                Explication
                {!explOk && <span style={{fontSize:9,background:T.danger,color:"#fff",borderRadius:RADIUS.sm,padding:"1px 5px",fontWeight:800,letterSpacing:0}}>OBLIGATOIRE</span>}
              </div>
            )}
            <textarea value={t.remarque} onChange={e=>setTacheRemarque(idx,e.target.value)}
              placeholder={t.statut==="en_cours"?"Qu'est-ce qui bloque ? Estimation de fin…":t.statut==="non_faite"?"Pourquoi non réalisé ?":"Remarque, précision… (optionnel)"}
              style={{...S.input,resize:"none",minHeight:52,fontSize:16,color:T.textSub,
                border: expliRequise && !explOk ? `1.5px solid ${T.dangerBd}` : `1.5px solid ${T.border}`}}/>
          </div>

          {/* Photos de la tâche */}
          <div style={{marginTop:12,paddingTop:12,borderTop:`1px dashed ${T.border}`}}>
            <PhotosPicker
              photos={t.photos || []}
              onChange={(arr)=>setTachePhotos(idx, arr)}
              pathPrefix={`rapports/${ouvrier}/${dateKey}/tache-${idx}`}
              color={t.chantier_couleur || T.info}
              label="Photos de la tâche"
            />
          </div>
          </>)}
        </div>
        );
      })}

      {/* Photos + besoins du chantier — affichés dans la section du chantier
          (pas pour le groupe "Autres tâches" qui n'a pas encore de chantier). */}
      {group.cId && parcoursOn && (
        <div style={{...S.card, margin: embedded ? "12px 14px 0" : S.card.margin, border:`1.5px solid ${group.chantier_couleur}55`}}>
          <span style={{...S.sectionTitle(T.text)}}>
            <Icon as={Camera} size={13} strokeWidth={2.2}/> Photo de fin de journée (recommandée)
          </span>
          <PhotosPicker
            photos={photosFin[group.cId] || []}
            onChange={(arr)=>{ touche(); setPhotosFin(p=>({...p,[group.cId]:arr})); }}
            pathPrefix={`rapports/${ouvrier}/${dateKey}/fin-${group.cId}`}
            color={group.chantier_couleur}
            label="Une vue d'ensemble de la zone où tu as travaillé"
          />
          <div style={{fontSize:FONT.xs.size+1,color:T.textMuted,marginTop:6,fontStyle:"italic"}}>
            Pas obligatoire. La photo « après » d'une tâche terminée reste possible sur la tâche.
          </div>
        </div>
      )}
      {group.cId && (embedded ? (
        /* Version condensée : Photos repliables + Besoins en bouton direct. */
        <div style={{padding:"12px 14px", borderTop:`1px solid ${T.border}`, display:"flex", flexDirection:"column", gap:10}}>
          {openChantierPhotos[group.cId] ? (
            <div style={{...S.card, margin:0, border:`1.5px solid ${group.chantier_couleur}55`, background:`${group.chantier_couleur}0A`}}>
              <button onClick={()=>setOpenChantierPhotos(p=>({...p,[group.cId]:false}))} style={{
                width:"100%", display:"flex", alignItems:"center", gap:6, background:"transparent",
                border:"none", cursor:"pointer", fontFamily:"inherit", padding:0, marginBottom:10,
              }}>
                <span style={{...S.sectionTitle(T.text), marginBottom:0}}>
                  <Icon as={Camera} size={13} strokeWidth={2.2}/> Photos du chantier
                </span>
                <Icon as={ChevronRight} size={15} style={{marginLeft:"auto", color:T.textMuted, transform:"rotate(90deg)"}}/>
              </button>
              <PhotosPicker
                photos={photosChantier[group.cId] || []}
                onChange={(arr)=>setPhotosChantier(p=>({...p,[group.cId]:arr}))}
                pathPrefix={`rapports/${ouvrier}/${dateKey}/chantier-${group.cId}`}
                color={group.chantier_couleur}
                label="Vue globale, avancement…"
              />
            </div>
          ) : (
            <button onClick={()=>setOpenChantierPhotos(p=>({...p,[group.cId]:true}))} style={{
              width:"100%", padding:"12px", border:`1.5px dashed ${group.chantier_couleur}66`, borderRadius:RADIUS.xl,
              background:`${group.chantier_couleur}0A`, color:T.text, fontFamily:"inherit",
              fontSize:FONT.base.size, fontWeight:700, cursor:"pointer",
              display:"flex", alignItems:"center", justifyContent:"center", gap:6,
            }}>
              <Icon as={Camera} size={14} strokeWidth={2.2}/>
              Photos du chantier{(photosChantier[group.cId]||[]).length ? ` · ${(photosChantier[group.cId]||[]).length}` : ""}
            </button>
          )}
          {(() => {
            const nb = Object.values(paniers[group.cId]||{}).filter(v=>v.qty>0).length;
            const VIOLET = "#9040c0";
            return (
              <button onClick={()=>setBesoinDrawer(group.cId)} style={{
                width:"100%", padding:"12px", border:"1.5px dashed rgba(176,96,255,0.4)", borderRadius:RADIUS.xl,
                background:"rgba(176,96,255,0.05)", color:VIOLET, fontFamily:"inherit",
                fontSize:FONT.base.size, fontWeight:700, cursor:"pointer",
                display:"flex", alignItems:"center", justifyContent:"center", gap:6,
              }}>
                <Icon as={nb > 0 ? Pencil : ShoppingCart} size={14} strokeWidth={2.2}/>
                Besoins commande{nb ? ` · ${nb} article${nb>1?"s":""}` : ""}
              </button>
            );
          })()}
        </div>
      ) : (
        <>
          <div style={{...S.card, border:`1.5px solid ${group.chantier_couleur}55`, background:`${group.chantier_couleur}0A`}}>
            <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:10,flexWrap:"wrap"}}>
              <span style={{...S.sectionTitle(T.text), marginBottom:0}}>
                <Icon as={Camera} size={13} strokeWidth={2.2}/>
                Photos du chantier
              </span>
            </div>
            <PhotosPicker
              photos={photosChantier[group.cId] || []}
              onChange={(arr)=>setPhotosChantier(p=>({...p,[group.cId]:arr}))}
              pathPrefix={`rapports/${ouvrier}/${dateKey}/chantier-${group.cId}`}
              color={group.chantier_couleur}
              label="Vue globale, avancement…"
            />
            <div style={{fontSize:FONT.xs.size+1,color:T.textMuted,marginTop:8,fontStyle:"italic"}}>
              Visibles dans la fiche chantier et dans le bilan d'équipe.
            </div>
          </div>

          {(() => {
            const nbArticles = Object.values(paniers[group.cId]||{}).filter(v=>v.qty>0).length;
            const VIOLET = "#9040c0";
            return (
              <div style={{...S.card, border:"1.5px solid rgba(176,96,255,0.3)", background:"rgba(176,96,255,0.04)"}}>
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8,flexWrap:"wrap",gap:6}}>
                  <span style={{...S.sectionTitle(VIOLET), marginBottom:0}}>
                    <Icon as={ShoppingCart} size={13} strokeWidth={2.2}/>
                    Besoins commande
                  </span>
                  {nbArticles > 0 && (
                    <span style={{background:"rgba(176,96,255,0.2)",color:VIOLET,borderRadius:RADIUS.pill,
                      padding:"2px 10px",fontSize:FONT.sm.size,fontWeight:700}}>
                      {nbArticles} article{nbArticles>1?"s":""}
                    </span>
                  )}
                </div>

                {nbArticles > 0 && (
                  <div style={{display:"flex",flexWrap:"wrap",gap:6,marginBottom:10}}>
                    {Object.values(paniers[group.cId]||{}).filter(v=>v.qty>0).map(({article,qty})=>(
                      <div key={article.id} style={{background:"rgba(176,96,255,0.12)",borderRadius:RADIUS.lg,
                        padding:"4px 10px",fontSize:FONT.sm.size,fontWeight:700,color:"#6020a0"}}>
                        {qty}× {article.nom}
                      </div>
                    ))}
                  </div>
                )}

                <button onClick={()=>setBesoinDrawer(group.cId)} style={{
                  width:"100%",padding:"12px",border:"1.5px dashed rgba(176,96,255,0.4)",
                  borderRadius:RADIUS.xl,fontSize:FONT.base.size,fontWeight:700,cursor:"pointer",
                  fontFamily:"inherit",background:"transparent",color:VIOLET,
                  display:"flex",alignItems:"center",justifyContent:"center",gap:6,
                }}>
                  <Icon as={nbArticles > 0 ? Pencil : ShoppingCart} size={14} strokeWidth={2.2}/>
                  {nbArticles > 0 ? "Modifier ma sélection" : "Choisir dans la bibliothèque"}
                </button>

                <div style={{fontSize:FONT.xs.size+1,color:VIOLET,marginTop:6,display:"flex",alignItems:"center",gap:5}}>
                  <Icon as={Zap} size={11} strokeWidth={2.2}/>
                  Sera transmis automatiquement dans l'onglet Commandes
                </div>
              </div>
            );
          })()}
        </>
      ))}
        </>)}
        </div>
      ))}

      {/* v2 : « J'ai fait autre chose » — choisir une tâche dans le phasage */}
      {estV2 && taches.length > 0 && (
        <div style={{padding:"0 12px 8px"}}>
          <button onClick={parcoursOn ? ouvrirPhasage : () => setPanneauAutreChose(true)} style={{
            width:"100%", minHeight:56, border:`2px dashed ${T.borderHover}`, borderRadius:RADIUS.xl,
            fontSize:FONT.md.size+1, fontWeight:800, cursor:"pointer", fontFamily:"inherit",
            background:T.surface, color:T.text, display:"flex", alignItems:"center", justifyContent:"center", gap:8,
          }}>
            <Icon as={Plus} size={18} strokeWidth={2.4}/>
            J'ai fait autre chose
          </button>
        </div>
      )}
      {estV2 && panneauAutreChose && (() => {
        const ids = [...new Set(taches.map(t => t.chantier_id).filter(Boolean))];
        const chantiersDuJour = ids.map(id => chantiers.find(c => c.id === id)
          || { id, nom: taches.find(t => t.chantier_id === id)?.chantier_nom || id, couleur: taches.find(t => t.chantier_id === id)?.chantier_couleur });
        return (
          <PanneauAutreChose
            taches={taches} chantiersDuJour={chantiersDuJour} tousChantiers={chantiers}
            prenom={ouvrier.trim()} aujourdhuiISO={todayISO} T={T} accent={T.accent}
            onAjouter={ajouterTachePhasage} onDecrireLibre={ajouterTacheLibreV2}
            champPhotos={champPhotosNouvelle} onAjouterNouvelle={ajouterNouvelleTache}
            onHeuresIndirectes={ouvrirHeuresIndirectes}
            onFermer={() => setPanneauAutreChose(false)}/>
        );
      })()}
      {estV2 && editionNouvelle && (
        <PanneauAutreChose
          taches={taches} chantiersDuJour={[]} tousChantiers={chantiers}
          prenom={ouvrier.trim()} aujourdhuiISO={todayISO} T={T} accent={T.accent}
          onAjouter={() => {}} onDecrireLibre={() => setEditionNouvelle(null)}
          champPhotos={champPhotosNouvelle} edition={editionNouvelle} onModifierNouvelle={modifierNouvelle}
          onFermer={() => setEditionNouvelle(null)}/>
      )}

      {/* Ajouter tâche libre — bouton global en bas de tous les groupes
          (ancien formulaire ; en v2, le texte libre passe par le panneau). */}
      {!estV2 && (
      <div style={{padding:"0 16px 8px"}}>
        <button onClick={()=>{ const n = taches.length; addTacheLibre(); if (embedded) setOpenTache(n); }} style={{
          width:"100%",padding:"12px",border:`1.5px dashed ${T.borderHover}`,borderRadius:RADIUS.xl,
          fontSize:FONT.base.size,fontWeight:600,cursor:"pointer",fontFamily:"inherit",
          background:"transparent",color:T.textMuted,marginBottom:4,
          display:"flex",alignItems:"center",justifyContent:"center",gap:6,
        }}>
          <Icon as={Plus} size={14} strokeWidth={2.2}/>
          Ajouter une tâche
        </button>
      </div>
      )}

      {/* Drawer bibliothèque */}
      {besoinDrawer && (() => {
        const ct = taches.find(t=>t.chantier_id===besoinDrawer);
        return (
          <BesoinCommandeDrawer
            chantierNom={ct?.chantier_nom}
            chantierCouleur={ct?.chantier_couleur}
            panier={paniers[besoinDrawer]||{}}
            onPanierChange={updater => setPaniers(prev => ({
              ...prev,
              [besoinDrawer]: typeof updater==="function" ? updater(prev[besoinDrawer]||{}) : updater,
            }))}
            onClose={()=>{ setBesoinDrawer(null); setBesoinRecherche(""); }}
            rechercheInitiale={besoinRecherche}
          />
        );
      })()}

      {/* Remarque générale */}
      <div style={{...S.card}}>
        <span style={{...S.sectionTitle()}}>
          <Icon as={MessageSquare} size={13} strokeWidth={2.2}/>
          Remarque générale de la journée
        </span>
        <div style={{display:"flex",gap:8,alignItems:"flex-start"}}>
          <textarea value={remarque} onChange={e=>setRemarque(e.target.value)}
            placeholder="Informations utiles…"
            style={{...S.input,resize:"none",minHeight:80,fontSize:16,flex:1}}/>
          {parcoursOn && <BoutonMicro T={T} valeur={remarque} onChange={setRemarque} taille={48}/>}
        </div>
        {parcoursOn && dictee?.texte && (
          <div style={{fontSize:FONT.sm.size+1,color:T.textSub,marginTop:6}}>
            Ton texte dicté d'origine est joint au compte rendu.
          </div>
        )}
      </div>

      {/* Bouton soumettre */}
      <div style={{padding:"8px 16px 32px"}}>
        {/* v2 : tant que l'envoi n'est pas possible, la liste de ce qui manque,
            chaque tâche touchable pour y aller. */}
        {estV2 && !preview && manques.length > 0 && (
          <div role="status" style={{
            marginBottom:10, padding:"12px 14px", borderRadius:RADIUS.lg, background:T.dangerBg,
            border:`2px solid ${montrerManques ? T.danger : T.dangerBd}`,
          }}>
            <div style={{ display:"flex", alignItems:"center", gap:6, fontSize:FONT.md.size, fontWeight:800, color:T.danger, marginBottom:6 }}>
              <Icon as={AlertTriangle} size={17} strokeWidth={2.4}/> Pour envoyer, il reste à faire :
            </div>
            {manques.map((m, k) => m.type === "ligne" ? (
              <button key={k} onClick={() => allerALaTache(m.idx)} style={{
                display:"flex", width:"100%", textAlign:"left", gap:8, alignItems:"flex-start", padding:"8px 0", minHeight:44,
                border:"none", borderTop: k > 0 ? `1px solid ${T.dangerBd}` : "none", background:"transparent", cursor:"pointer", fontFamily:"inherit",
              }}>
                <span style={{ flex:1, minWidth:0, fontSize:FONT.base.size, color:T.text, lineHeight:1.35 }}>
                  <strong>{m.nom.length > 60 ? `${m.nom.slice(0, 60)}…` : m.nom}</strong> : {m.texte}
                </span>
                <Icon as={ChevronRight} size={18} style={{ color:T.danger, flexShrink:0, marginTop:1 }}/>
              </button>
            ) : (
              <button key={k} onClick={() => allerA(m.type === "temps" ? "cr-journee" : "cr-indirectes")} style={{
                display:"flex", width:"100%", textAlign:"left", gap:8, alignItems:"flex-start", padding:"8px 0", minHeight:44,
                border:"none", borderTop: k > 0 ? `1px solid ${T.dangerBd}` : "none", background:"transparent", cursor:"pointer", fontFamily:"inherit",
              }}>
                <span style={{ flex:1, minWidth:0, fontSize:FONT.base.size, color:T.text, fontWeight:700, lineHeight:1.35 }}>
                  {m.texte.charAt(0).toUpperCase() + m.texte.slice(1)}
                </span>
                <Icon as={ChevronRight} size={18} style={{ color:T.danger, flexShrink:0, marginTop:1 }}/>
              </button>
            ))}
          </div>
        )}
        {/* Grisé tant que tout n'est pas complet, mais TOUCHABLE : il emmène
            alors à la première chose à compléter (au lieu de ne rien faire). */}
        <button onClick={estV2 && !envoiV2.peutEnvoyer ? allerAuxManques : soumettre} disabled={submitting || preview} style={{
          width:"100%",padding:"18px",border:"none",borderRadius:RADIUS.xl+2,fontSize:FONT.lg.size,
          fontWeight:800,cursor:(submitting||preview||(estV2 && !envoiV2.peutEnvoyer))?"not-allowed":"pointer",fontFamily:"inherit",letterSpacing:.4,
          background: (submitting||preview||(estV2 && !envoiV2.peutEnvoyer)) ? T.borderHover : T.accent, color: T.accentText,
          boxShadow: (preview||(estV2 && !envoiV2.peutEnvoyer)) ? "none" : `0 4px 20px ${T.accent}4D`,
          display:"flex",alignItems:"center",justifyContent:"center",gap:8,
          opacity: (submitting||preview||(estV2 && !envoiV2.peutEnvoyer)) ? 0.7 : 1,
        }}>
          <Icon as={submitting ? RotateCw : Check} size={18} strokeWidth={2.5}
            style={submitting ? {animation:"spin 1s linear infinite"} : {}}/>
          {preview ? "Aperçu — envoi désactivé" : submitting ? "Envoi en cours…" : "Valider mon compte rendu"}
        </button>
      </div>
      </>
      {/* Parcours unique : le phasage du chantier (« J'ai fait autre chose », ou
          rattacher une ligne du planning non liée). */}
      {parcoursOn && ecran === "phasage" && (() => {
        const ids = [...new Set(taches.map(t => t.chantier_id).filter(Boolean))];
        const chantierDe = (id) => chantiers.find(c => c.id === id)
          || { id, nom: taches.find(t => t.chantier_id === id)?.chantier_nom || id, couleur: taches.find(t => t.chantier_id === id)?.chantier_couleur };
        const chantiersDuJour = ids.map(chantierDe);
        // Toute tâche déjà dans la journée (prévue, ajoutée ou rattachée) :
        // affichée « déjà dans ta journée », jamais ajoutée deux fois.
        const dejaChoisies = new Set(taches.filter(t => t.tache_id).map(t => String(t.tache_id)));
        const ligneLiee = liaisonEnCours ? taches[liaisonEnCours.idx] : null;
        return (
          <PhasageMobileCR key={liaisonEnCours ? `liaison-${liaisonEnCours.idx}-${liaisonEnCours.creer ? "c" : "p"}` : "autre-chose"} T={T}
            chantiers={ligneLiee ? [chantierDe(ligneLiee.chantier_id)] : (chantiersDuJour.length ? chantiersDuJour : chantiers.slice(0, 1))}
            tousChantiers={ligneLiee ? [] : chantiers}
            prenom={ouvrier.trim()} aujourdhuiISO={todayISO} horsConnexion={horsConnexion}
            tachesDuJourIds={taches.filter(estLignePrevue).map(t => t.tache_id).filter(Boolean)}
            dejaChoisies={dejaChoisies} champPhotos={champPhotosNouvelle}
            modeLiaison={ligneLiee ? { texte: String(ligneLiee.planifie ?? "").trim() } : null}
            creerDirect={!!liaisonEnCours?.creer}
            onValider={validerPhasage} onCreer={creerDepuisPhasage}
            onFermer={() => { setLiaisonEnCours(null); setEcran("detail"); }}/>
        );
      })()}
      {parcoursOn && ecran === "dictee" && (
        <EcranDictee T={T} texte={dictee?.texte || ""} onTexte={changerTexteDictee} analyse={analyseDictee}
          candidats={candidatsDictee} horsConnexion={horsConnexion} onAnalyser={analyserDictee}
          onAppliquer={appliquerDictee} onCommander={commanderDepuisDictee}
          onFermer={() => setEcran("detail")}/>
      )}
      {/* v2 : confirmation d'ajout d'une tâche (quelques secondes) */}
      {estV2 && toastAjout && (
        <div role="status" style={{
          position:"fixed", left:12, right:12, top:12, zIndex:1200, padding:"12px 14px", borderRadius:RADIUS.xl,
          background:"#166534", color:"#fff", fontSize:FONT.md.size, fontWeight:800, lineHeight:1.3,
          display:"flex", alignItems:"center", gap:8, boxShadow:"0 8px 24px rgba(0,0,0,0.25)",
        }}>
          <Icon as={Check} size={18} strokeWidth={2.8}/> {toastAjout}
        </div>
      )}
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

export default PageRapportMobile;
