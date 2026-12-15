// src/PagePublique/PageOpportunitePublique.jsx — page publique d'une opportunité
// Profero Invest (`/o/:jeton`, tâche 17). Sans connexion, mobile d'abord.
//
// Elle ne lit QUE la route serveur `/api/opportunite-publique` : aucun accès à la
// base, aucun module du bureau (le visiteur ne reçoit pas le code de l'application
// collaborateurs). Ce qui s'affiche est exactement la réponse de la liste blanche
// côté serveur : ville et secteur (jamais d'adresse), chiffres clés avec leur
// nature, points forts, photos, mention prévisionnelle (toujours affichée).
// Boutons « Recevoir le dossier complet », « Prendre rendez-vous » et « Je suis
// intéressé » : ils ouvrent le formulaire d'intérêt (tâche 18), qui écrit dans la
// route serveur `/api/opportunite-publique` (table d'attente : rien n'entre dans le
// CRM sans un collaborateur). Sans e-mail de contact dans les coordonnées (donc sans
// moyen d'exercer ses droits), le formulaire n'est pas proposé : retour aux liens
// e-mail / téléphone.
// Tâche 3h réseaux : quand la version validée a figé la carte du CONSEILLER du
// bien (coordonnées de source « conseiller »), un bloc « Votre conseiller »
// montre sa photo (ou ses initiales), son nom, « Votre conseiller Profero
// Invest », et des boutons Appeler, WhatsApp et Prendre rendez-vous (page de
// réservation Google Agenda) — chacun seulement si sa valeur est valable, jamais
// un bouton mort. « Prendre rendez-vous » de la barre du bas ouvre alors cette
// page de réservation. Sans carte : page inchangée.
// Tâche 3l réseaux : les blocs retirés de l'opportunité ne sont pas renvoyés par
// le serveur (liste blanche) ; la carte de la ville suit `carte_ville`.
// Tâche 3m réseaux : la carte du conseiller suit la navigation (`ConseillerFlottant.jsx`) —
// barre en bas sur téléphone, bulle sur ordinateur ; logo et coordonnées générales si
// la carte n'est pas publiée. Elle ne lit que `rep.coordonnees` (liste blanche serveur),
// apparaît après le premier écran et se cache pendant le formulaire.
// Tâche 7 réseaux : le lien publié sur un réseau porte `?c=linkedin` (facebook,
// instagram, whatsapp, email). La page lit ce paramètre (liste fermée, inconnu ou
// absent → « page ») et l'envoie avec la demande ; le serveur le revalide. Rien
// d'autre ne change à l'affichage.
import React, { useEffect, useRef, useState } from "react";
import { htmlLogoGroupe, LOGO_SYMBOLE_DEFAUT } from "../Invest/logoGroupe.js";
import { urlCarteVille, cleGoogleMapsNavigateur } from "../Invest/opportunites/supports/carteVille.js";
import { lienTelephone, lienWhatsappPublic, lienRdvValide, photoValide, initiales, ROLE_PUBLIC, telephoneLisible } from "../Invest/opportunites/supports/carteConseiller.js";
import { lieuPublic, majusculesCommune } from "../Invest/opportunites/supports/lieuPublic.js";
import { validerDemande, resumeErreurs, LIBELLES_CHAMPS, MESSAGE_MERCI, MESSAGE_MERCI_CONFIRMATION, canalDepuisRecherche } from "../Invest/opportunites/demandePublique.js";
import { photosPagePublique, rapportSansBande, MENTION_PROJECTION } from "../Invest/opportunites/natureVisuel.js";
import ConseillerFlottant from "./ConseillerFlottant.jsx";

const LOGO_HTML = htmlLogoGroupe({ symboleUrl: LOGO_SYMBOLE_DEFAUT, variante: "clair", hauteur: 52 });
const C = { marine: "#071426", bleu: "#133477", or: "#d6a84c", orFonce: "#b8872c", creme: "#f7f1e5", encre: "#111827", doux: "#667085", bord: "rgba(15,23,42,.12)" };

const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap');
  html,body{margin:0;background:${C.creme}}
  .pp *{box-sizing:border-box}
  .pp{min-height:100vh;color:${C.encre};font-family:'Inter',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;-webkit-text-size-adjust:100%;padding-bottom:84px}
  .pp-titre,.pp h1,.pp h2,.pp-chiffre{font-family:'Barlow Condensed','Barlow',Arial,sans-serif}
  .pp-bandeau{background:#fff;border-bottom:3px solid ${C.or};padding:10px 16px}
  .pp-bandeau{display:flex;align-items:center}
  .pp-hero{background:${C.marine};color:#fff}
  .pp-photo{width:100%;aspect-ratio:4/3;max-height:420px;object-fit:cover;display:block;background:#0b1f3a}
  .pp-hero-txt{padding:18px 16px 22px;max-width:760px;margin:0 auto}
  .pp-lieu{display:inline-block;background:${C.or};color:${C.marine};font-weight:700;font-size:13px;border-radius:999px;padding:3px 12px}
  .pp-strat{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#c9d2e2;margin-left:8px}
  .pp h1{margin:12px 0 8px;font-size:38px;line-height:1.02;font-weight:700}
  .pp-acc{margin:0;font-size:16px;line-height:1.4;color:#e5eaf3}
  .pp-main{max-width:760px;margin:0 auto;padding:16px;display:flex;flex-direction:column;gap:14px}
  .pp-carte{background:#fff;border:1px solid ${C.bord};border-radius:16px;padding:16px}
  .pp h2{margin:0 0 10px;font-size:20px;letter-spacing:.02em;color:${C.marine}}
  .pp-grille{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .pp-kpi{background:${C.marine};color:#fff;border-radius:12px;padding:12px}
  .pp-chiffre{display:block;font-size:30px;line-height:1;font-weight:700;color:${C.or};white-space:nowrap}
  .pp-kpi i{display:block;font-style:normal;font-size:13px;margin-top:6px;color:#d3dbe9;line-height:1.25}
  .pp-nature{display:block;font-size:11px;color:#8e9bb3;margin-top:2px}
  .pp-nature-c{font-size:11px;color:${C.doux};margin-left:6px}
  .pp ul{margin:0;padding-left:20px;line-height:1.5}
  .pp li{margin:3px 0}
  .pp-ligne{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-top:1px solid ${C.bord};font-size:15px}
  .pp-ligne:first-of-type{border-top:0}
  .pp-ligne b{white-space:nowrap}
  .pp-galerie{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .pp-galerie img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:10px;display:block}
  .pp-pj{position:relative;display:block;min-width:0}
  .pp-hero-pj{position:relative;display:block}
  .pp-hero-pj .pp-pj-m{right:10px;bottom:calc(7% + 8px);font-size:13px;padding:5px 10px}
  .pp-pj-m{position:absolute;right:6px;bottom:6px;max-width:calc(100% - 12px);background:rgba(7,20,38,.84);color:#fff;font-size:11px;font-weight:600;line-height:1.2;padding:4px 8px;border-radius:6px;border:1px solid rgba(214,168,76,.75);pointer-events:none}
  .pp-rg{position:relative;display:block;overflow:hidden}
  .pp-vg{width:100%;aspect-ratio:4/3;border-radius:10px;background:#0b1f3a}
  .pp-rg-in{position:absolute;inset:0;overflow:hidden}
  .pp .pp-rg-in>img{display:block;width:100%;height:100%;max-height:none;aspect-ratio:auto;object-fit:cover;border-radius:0}
  @supports (width:1cqw){
    .pp-rg[data-rogne]{container-type:size}
    .pp-rg[data-rogne]>.pp-rg-in{inset:auto;left:50%;top:50%;width:max(100cqw,calc(100cqh * var(--pp-r)));height:auto;aspect-ratio:var(--pp-r);transform:translate(-50%,-50%)}
    .pp .pp-rg[data-rogne]>.pp-rg-in>img{height:auto}
    .pp-hero-pj .pp-rg[data-rogne]+.pp-pj-m{bottom:10px}
  }
  .pp-mention{font-size:12.5px;line-height:1.45;color:${C.doux}}
  .pp-carte-ville{display:block;width:100%;height:auto;margin-top:10px;border:1px solid ${C.bord};border-radius:10px}
  .pp-barre{position:fixed;left:0;right:0;bottom:0;background:#fff;border-top:3px solid ${C.or};padding:10px 12px;display:flex;gap:10px;justify-content:center;z-index:5}
  .pp-btn{flex:1;max-width:340px;text-align:center;text-decoration:none;cursor:pointer;font:700 15px 'Inter',system-ui,sans-serif;border-radius:12px;padding:13px 10px;min-height:46px;border:1px solid ${C.marine}}
  .pp-btn-or{background:linear-gradient(135deg,#fff0c8,${C.or});color:${C.marine};border-color:${C.or}}
  .pp-btn-out{background:#fff;color:${C.marine}}
  .pp-form-fond{position:fixed;inset:0;background:rgba(7,20,38,.62);z-index:20;overflow-y:auto;padding:16px 12px;-webkit-overflow-scrolling:touch}
  .pp-form{background:#fff;border-radius:16px;max-width:520px;margin:0 auto;padding:18px 16px 20px;border-top:4px solid ${C.or}}
  .pp-form h2{margin:0 0 4px;font-size:24px}
  .pp-form label{display:block;font-size:13px;font-weight:600;margin:12px 0 4px;color:${C.encre}}
  .pp-form input[type=text],.pp-form input[type=email],.pp-form input[type=tel],.pp-form input[inputmode],.pp-form textarea{width:100%;font:16px 'Inter',system-ui,sans-serif;padding:10px 12px;border:1px solid ${C.bord};border-radius:10px;background:#fff;color:${C.encre}}
  .pp-form textarea{resize:vertical;min-height:84px}
  .pp-form .pp-erreur-champ{border-color:#dc2626!important}
  .pp-form .pp-piege{position:absolute!important;left:-10000px;top:auto;width:1px;height:1px;overflow:hidden}
  .pp-conso{display:flex;gap:10px;align-items:flex-start;margin-top:14px;font-size:12.5px;line-height:1.45;color:${C.encre}}
  .pp-conso input{margin-top:3px;width:20px;height:20px;flex:none}
  .pp-msg-err{color:#b91c1c;font-size:13.5px;margin:10px 0 0}
  .pp-err-champ{color:#b91c1c;font-size:12.5px;line-height:1.35;margin:4px 0 0}
  .pp-manque{color:${C.doux};font-size:12.5px;line-height:1.4;margin:10px 0 0}
  .pp-msg-ok{background:#ecfdf3;border:1px solid #86efac;border-radius:12px;padding:14px;font-size:15px;color:#14532d;margin-top:12px}
  .pp-form-actions{display:flex;gap:10px;margin-top:16px}
  .pp-form-actions button{flex:1;font:700 15px 'Inter',system-ui,sans-serif;border-radius:12px;padding:13px 10px;min-height:46px;cursor:pointer}
  .pp-etat{max-width:520px;margin:0 auto;padding:64px 20px;text-align:center}
  .pp-etat h1{color:${C.marine};font-size:30px;margin:0 0 10px}
  .pp-cc{display:flex;align-items:center;gap:14px}
  .pp-cc-ph{flex:none;width:72px;height:72px;border-radius:50%;object-fit:cover;border:3px solid ${C.or};display:block}
  .pp-cc-in{display:flex;align-items:center;justify-content:center;background:${C.marine};color:${C.or};font:700 26px 'Barlow Condensed',Arial,sans-serif}
  .pp-cc-nom{display:block;font-family:'Barlow Condensed',Arial,sans-serif;font-size:24px;line-height:1.05;color:${C.marine}}
  .pp-cc-role{display:block;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:${C.orFonce};font-weight:600;margin-top:2px}
  .pp-cc-liens{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
  .pp-cc-liens .pp-btn{flex:1 1 140px;max-width:none}
  .pp-cc-liens .pp-btn-tel{flex:1 1 auto}
  .pp-tel{white-space:nowrap}
  .pp-cc-mail a{color:${C.bleu}}
  @media (min-width:700px){.pp h1{font-size:52px}.pp-grille{grid-template-columns:repeat(3,1fr)}.pp-galerie{grid-template-columns:repeat(3,1fr)}}
`;

const jetonDeLUrl = () => (window.location.pathname.match(/^\/o\/([^/]+)\/?$/) || [])[1] || "";
const canalDeLUrl = () => canalDepuisRecherche(window.location.search);
const dateFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");
const chiffresTel = (t) => String(t || "").replace(/[^\d+]/g, "");

export function lienDossier(rep) {
  const email = rep?.coordonnees?.email;
  if (!email) return null;
  const objet = `Dossier complet — ${[rep.titre, majusculesCommune(rep.ville)].filter(Boolean).join(" — ")}`;
  return `mailto:${email}?subject=${encodeURIComponent(objet)}`;
}
export function lienRendezVous(rep) {
  const tel = chiffresTel(rep?.coordonnees?.telephone);
  if (tel) return `tel:${tel}`;
  const email = rep?.coordonnees?.email;
  if (!email) return null;
  return `mailto:${email}?subject=${encodeURIComponent(`Demande de rendez-vous — ${[rep.titre, majusculesCommune(rep.ville)].filter(Boolean).join(" — ")}`)}`;
}

function Etat({ titre, texte }) {
  return (
    <div className="pp"><style>{CSS}</style>
      <div className="pp-bandeau" dangerouslySetInnerHTML={{ __html: LOGO_HTML }} />
      <div className="pp-etat"><h1>{titre}</h1><p style={{ color: C.doux, lineHeight: 1.5 }}>{texte}</p></div>
    </div>
  );
}

// Visuel de projection sans la bande dessinée dans son fichier (tâche 3o réseaux, retour de Matthieu du
// 15/12/2026 : bande coupée sous la photo). Le fichier n'est pas modifié : la page cache seulement le bas
// de l'image (`fractionBandeRognee`, calculée sur ses dimensions naturelles). Cadre extérieur = la taille
// voulue (photo principale ou vignette de galerie) ; cadre intérieur = la partie SANS bande, au rapport
// `rapportSansBande`, qui couvre le cadre extérieur comme `object-fit: cover`, centrée ; l'image y garde ses
// proportions et sa bande dépasse en bas, hors du cadre. Dimensions pas encore connues ou invalides : rien
// n'est rogné (image en `object-fit: cover`, comme avant). Dans tous les cas, la mention de la page est posée
// par l'appelant, à côté de ce cadre : un visuel de projection n'est jamais montré sans mention.
function VisuelSansBande({ className, photo, alt, loading }) {
  const [dims, setDims] = useState(null);
  const ref = useRef(null);
  const lire = (img) => { if (img && img.naturalWidth > 0 && img.naturalHeight > 0) setDims({ l: img.naturalWidth, h: img.naturalHeight }); };
  // Image déjà en cache : chargée avant que React ne branche onLoad.
  useEffect(() => { if (ref.current?.complete) lire(ref.current); }, [photo.url]);
  const r = dims ? rapportSansBande(dims.l, dims.h, photo) : null;
  return (
    <span className={`pp-rg ${className}`} data-rogne={r ? "" : undefined} style={r ? { "--pp-r": r } : undefined}>
      <span className="pp-rg-in"><img ref={ref} src={photo.url} alt={alt} loading={loading} onLoad={(e) => lire(e.currentTarget)} /></span>
    </span>
  );
}

const OBJETS = {
  dossier: "Je souhaite recevoir le dossier complet de cette opportunité.",
  rendez_vous: "Je souhaite prendre rendez-vous au sujet de cette opportunité.",
  interesse: "",
};
const TITRES_FORMULAIRE = { dossier: "Recevoir le dossier complet", rendez_vous: "Prendre rendez-vous", interesse: "Je suis intéressé" };
const VIDE = { nom: "", prenom: "", email: "", telephone: "", budget: "", message: "", site_web: "", consentement: false };

// Formulaire d'intérêt (tâche 18). Le navigateur ne décide de rien : la route serveur
// revalide tout, fabrique elle-même le texte de consentement et limite les envois.
// Tâche 3j réseaux : nom, prénom, e-mail ET téléphone obligatoires. La page applique
// la MÊME fonction de validation que le serveur (validerDemande) : message sous chaque
// champ, et la liste de ce qui manque à côté du bouton Envoyer.
function FormulaireInteret({ jeton, canal, rep, objet, onFermer }) {
  const [champs, setChamps] = useState({ ...VIDE, message: OBJETS[objet] || "" });
  const [acces, setAcces] = useState({ statut: "chargement", t: "", consentement: "" });
  const [envoi, setEnvoi] = useState({ statut: "repos", message: "", champs: [], messages: {} });
  const [tente, setTente] = useState(false); // messages sous les champs après un premier essai d'envoi
  const email = rep?.coordonnees?.email;

  const obtenirAcces = async () => {
    try {
      const r = await fetch(`/api/opportunite-publique?formulaire=1&jeton=${encodeURIComponent(jeton)}`, { headers: { Accept: "application/json" } });
      if (r.status === 404) return { statut: "introuvable", t: "", consentement: "" };
      if (!r.ok) return { statut: "erreur", t: "", consentement: "" };
      const j = await r.json();
      return { statut: "pret", t: j.t, consentement: j.consentement };
    } catch { return { statut: "erreur", t: "", consentement: "" }; }
  };
  useEffect(() => { let a = false; obtenirAcces().then((x) => { if (!a) setAcces(x); }); return () => { a = true; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const maj = (k) => (e) => {
    const v = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setChamps((c) => ({ ...c, [k]: v }));
    // Le message du serveur sur ce champ s'efface dès qu'on le corrige.
    setEnvoi((x) => (x.messages?.[k] ? { ...x, messages: { ...x.messages, [k]: "" } } : x));
  };
  // Validation recalculée à chaque frappe : même règle que le serveur.
  const verif = validerDemande(champs);
  const erreursPage = verif.ok ? {} : verif.messages;
  // Après un essai : erreurs de la page ; sinon celles renvoyées par le serveur.
  const messageChamp = (k) => (tente && erreursPage[k]) || envoi.messages?.[k] || "";
  const enErreur = (k) => (messageChamp(k) ? "pp-erreur-champ" : "");
  const sousChamp = (k) => (messageChamp(k) ? <p className="pp-err-champ" id={`pp-err-${k}`}>{messageChamp(k)}</p> : null);
  // Message général : ce qui manque encore (après un essai), sinon l'erreur de l'envoi.
  // Une erreur de champ du serveur disparaît quand tous les champs en cause sont corrigés.
  const erreurChampsRestante = (envoi.champs || []).some((k) => envoi.messages?.[k]);
  const messageGeneral = envoi.statut !== "erreur" ? ""
    : tente && !verif.ok ? resumeErreurs(verif.champs)
      : (envoi.champs || []).length && !erreurChampsRestante ? "" : envoi.message;
  const aria = (k) => (messageChamp(k) ? { "aria-invalid": true, "aria-describedby": `pp-err-${k}` } : {});

  const envoyer = async (e) => {
    e.preventDefault();
    setTente(true);
    if (!verif.ok) return setEnvoi({ statut: "erreur", champs: verif.champs, messages: {}, message: resumeErreurs(verif.champs) });
    setEnvoi({ statut: "envoi", message: "", champs: [], messages: {} });
    try {
      const r = await fetch("/api/opportunite-publique", {
        method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ jeton, t: acces.t, ...champs, canal }),
      });
      let j = {}; try { j = await r.json(); } catch { /* corps vide */ }
      // Tâche 3k réseaux : « Un e-mail de confirmation vous a été envoyé. » seulement si le serveur l'a réellement envoyé.
      if (r.status === 200) return setEnvoi({ statut: "ok", message: j.message === MESSAGE_MERCI_CONFIRMATION ? MESSAGE_MERCI_CONFIRMATION : MESSAGE_MERCI, champs: [] });
      if (r.status === 404) return setEnvoi({ statut: "erreur", champs: [], message: "Cette page n'est plus disponible." });
      if (r.status === 429) return setEnvoi({ statut: "erreur", champs: [], message: "Trop de demandes pour le moment. Réessayez plus tard" + (email ? ` ou écrivez-nous à ${email}.` : ".") });
      if (j.erreur === "trop_rapide") return setEnvoi({ statut: "erreur", champs: [], message: "Merci de patienter quelques secondes, puis d'appuyer de nouveau sur Envoyer." });
      if (j.erreur === "formulaire_expire") { obtenirAcces().then(setAcces); return setEnvoi({ statut: "erreur", champs: [], message: "Le formulaire avait expiré. Il est rechargé : appuyez de nouveau sur Envoyer." }); }
      if (j.erreur === "invalide" && Array.isArray(j.champs) && j.champs.length) {
        const champsServeur = j.champs.filter((k) => LIBELLES_CHAMPS[k]);
        return setEnvoi({ statut: "erreur", champs: champsServeur, messages: j.messages && typeof j.messages === "object" ? j.messages : {}, message: resumeErreurs(champsServeur) || "Merci de vérifier le formulaire." });
      }
      return setEnvoi({ statut: "erreur", champs: [], message: "Envoi impossible pour le moment. Réessayez dans quelques minutes" + (email ? ` ou écrivez-nous à ${email}.` : ".") });
    } catch { return setEnvoi({ statut: "erreur", champs: [], message: "Envoi impossible : vérifiez votre connexion et réessayez." }); }
  };

  return (
    <div className="pp-form-fond" role="dialog" aria-modal="true" aria-label={TITRES_FORMULAIRE[objet] || "Je suis intéressé"} onClick={(e) => { if (e.target === e.currentTarget) onFermer(); }}>
      <div className="pp-form">
        <h2>{TITRES_FORMULAIRE[objet] || "Je suis intéressé"}</h2>
        <p className="pp-mention" style={{ margin: 0 }}>{[rep.titre, majusculesCommune(rep.ville)].filter(Boolean).join(" — ")}</p>
        {envoi.statut === "ok" ? (
          <>
            <div className="pp-msg-ok" role="status">{envoi.message}</div>
            <div className="pp-form-actions"><button type="button" className="pp-btn-out" style={{ border: `1px solid ${C.marine}`, background: "#fff", color: C.marine }} onClick={onFermer}>Fermer</button></div>
          </>
        ) : acces.statut === "chargement" ? <p className="pp-mention" style={{ marginTop: 14 }}>Chargement du formulaire…</p>
          : acces.statut !== "pret" ? (
            <>
              <p className="pp-msg-err" role="alert">{acces.statut === "introuvable" ? "Cette page n'est plus disponible." : "Le formulaire est momentanément indisponible. Réessayez dans quelques minutes" + (email ? ` ou écrivez-nous à ${email}.` : ".")}</p>
              <div className="pp-form-actions"><button type="button" style={{ border: `1px solid ${C.marine}`, background: "#fff", color: C.marine }} onClick={onFermer}>Fermer</button></div>
            </>
          ) : (
            <form onSubmit={envoyer} noValidate>
              <p className="pp-mention" style={{ margin: "10px 0 0" }}>Les champs marqués * sont obligatoires.</p>
              <label htmlFor="pp-nom">Nom *</label>
              <input id="pp-nom" type="text" autoComplete="family-name" maxLength={100} required className={enErreur("nom")} {...aria("nom")} value={champs.nom} onChange={maj("nom")} />
              {sousChamp("nom")}
              <label htmlFor="pp-prenom">Prénom *</label>
              <input id="pp-prenom" type="text" autoComplete="given-name" maxLength={100} required className={enErreur("prenom")} {...aria("prenom")} value={champs.prenom} onChange={maj("prenom")} />
              {sousChamp("prenom")}
              <label htmlFor="pp-email">E-mail *</label>
              <input id="pp-email" type="email" autoComplete="email" maxLength={200} required className={enErreur("email")} {...aria("email")} value={champs.email} onChange={maj("email")} />
              {sousChamp("email")}
              <label htmlFor="pp-tel">Téléphone *</label>
              <input id="pp-tel" type="tel" autoComplete="tel" maxLength={30} required className={enErreur("telephone")} {...aria("telephone")} value={champs.telephone} onChange={maj("telephone")} />
              {sousChamp("telephone")}
              <label htmlFor="pp-budget">Budget envisagé (€, facultatif)</label>
              <input id="pp-budget" type="text" inputMode="decimal" maxLength={15} className={enErreur("budget")} {...aria("budget")} value={champs.budget} onChange={maj("budget")} />
              {sousChamp("budget")}
              <label htmlFor="pp-message">Message (facultatif)</label>
              <textarea id="pp-message" maxLength={2000} className={enErreur("message")} {...aria("message")} value={champs.message} onChange={maj("message")} />
              {sousChamp("message")}
              {/* Champ piège : invisible pour une personne, rempli par les robots. */}
              <div className="pp-piege" aria-hidden="true">
                <label htmlFor="pp-site">Ne pas remplir</label>
                <input id="pp-site" type="text" tabIndex={-1} autoComplete="off" value={champs.site_web} onChange={maj("site_web")} />
              </div>
              <label className="pp-conso" htmlFor="pp-consent" style={{ fontWeight: 400 }}>
                <input id="pp-consent" type="checkbox" required checked={champs.consentement} onChange={maj("consentement")} {...aria("consentement")} />
                <span className={enErreur("consentement")}>{acces.consentement} *</span>
              </label>
              {sousChamp("consentement")}
              {messageGeneral && <p className="pp-msg-err" role="alert" id="pp-manque">{messageGeneral}</p>}
              {/* Le bouton Envoyer explique ce qui manque encore, avant même un essai. */}
              {!messageGeneral && !verif.ok && <p className="pp-manque" id="pp-manque">{resumeErreurs(verif.champs)}</p>}
              <div className="pp-form-actions">
                <button type="button" style={{ border: `1px solid ${C.marine}`, background: "#fff", color: C.marine }} onClick={onFermer}>Annuler</button>
                <button type="submit" disabled={envoi.statut === "envoi"} aria-describedby={!verif.ok ? "pp-manque" : undefined} style={{ border: `1px solid ${C.or}`, background: `linear-gradient(135deg,#fff0c8,${C.or})`, color: C.marine }}>{envoi.statut === "envoi" ? "Envoi…" : "Envoyer"}</button>
              </div>
            </form>
          )}
      </div>
    </div>
  );
}

export default function PageOpportunitePublique() {
  const [etat, setEtat] = useState({ statut: "chargement", rep: null });
  const [formulaire, setFormulaire] = useState(null); // null, ou l'objet : "dossier" | "rendez_vous" | "interesse"
  const [carteKo, setCarteKo] = useState(false); // la carte de la ville n'a pas chargé : on la retire

  useEffect(() => {
    const jeton = jetonDeLUrl();
    let annule = false;
    // Page non indexable, même si l'en-tête serveur manquait.
    const meta = document.createElement("meta"); meta.name = "robots"; meta.content = "noindex, nofollow"; document.head.appendChild(meta);
    (async () => {
      try {
        const r = await fetch(`/api/opportunite-publique?jeton=${encodeURIComponent(jeton)}`, { headers: { Accept: "application/json" } });
        if (annule) return;
        if (r.status === 404) return setEtat({ statut: "introuvable", rep: null });
        if (r.status === 429) return setEtat({ statut: "limite", rep: null });
        if (!r.ok) return setEtat({ statut: "erreur", rep: null });
        const rep = await r.json();
        document.title = [rep.titre || "Opportunité", majusculesCommune(rep.ville)].filter(Boolean).join(" — ") + " · Profero Invest";
        setEtat({ statut: "ok", rep });
      } catch { if (!annule) setEtat({ statut: "erreur", rep: null }); }
    })();
    return () => { annule = true; meta.remove(); };
  }, []);

  if (etat.statut === "chargement") return <Etat titre="Chargement…" texte="" />;
  if (etat.statut === "introuvable") return <Etat titre="Cette page n'est pas disponible" texte="Le lien est peut-être périmé. Contactez votre interlocuteur Profero Invest pour recevoir le lien à jour." />;
  if (etat.statut === "limite") return <Etat titre="Un instant" texte="Trop de consultations en peu de temps. Réessayez dans une minute." />;
  if (etat.statut === "erreur") return <Etat titre="Page momentanément indisponible" texte="Impossible de charger la page pour l'instant. Réessayez dans quelques minutes." />;

  const rep = etat.rep;
  // Visuels de projection (tâches P2 / P2b réseaux) : mention incrustée sur chacun, y compris en photo principale.
  const { principale, autres } = photosPagePublique(rep.photos);
  // Secteur identique à la ville (casse, accents, espaces) : une seule fois (tâche 3j réseaux).
  const lieu = lieuPublic(rep.ville, rep.secteur);
  // Le formulaire n'est proposé qu'avec un e-mail de contact (droits d'accès et de suppression).
  const avecFormulaire = !!rep.coordonnees?.email;
  const dossier = avecFormulaire ? null : lienDossier(rep), rdv = avecFormulaire ? null : lienRendezVous(rep);
  const Nature = ({ n }) => (n ? <span className="pp-nature-c">({n})</span> : null);
  // En-tête : « {Stratégie} · Opportunité investisseur · {référence du bien} » (référence absente : rien).
  const bandeau = [rep.strategie, "Opportunité investisseur", rep.reference_bien].filter(Boolean).join(" · ");
  // Carte Google de la VILLE seulement (jamais l'adresse ni des coordonnées). Sans clé, sans ville
  // ou image qui ne charge pas : la carte n'apparaît pas.
  // Carte retirée des informations publiées (tâche 3l réseaux) : `carte_ville` vaut false dans la réponse serveur.
  // Centrée sur la commune (tâche 3n réseaux) : à l'échelle France, l'image large montrait l'Europe.
  const carte = carteKo || rep.carte_ville === false ? "" : urlCarteVille(rep.ville, { cle: cleGoogleMapsNavigateur(), largeur: 600, hauteur: 420, echelle: "commune" });
  // Carte du conseiller figée dans la version validée (tâche 3h réseaux) : liens revérifiés ici aussi.
  const cc = rep.coordonnees || {};
  const conseiller = cc.source === "conseiller";
  const telConseiller = conseiller ? lienTelephone(cc.telephone) : null;
  const waConseiller = conseiller ? lienWhatsappPublic(cc.whatsapp) : "";
  const rdvConseiller = conseiller ? lienRdvValide(cc.lien_rdv) : "";
  const photoConseiller = conseiller ? photoValide(cc.photo) : "";

  return (
    <div className="pp" data-page="opportunite-publique">
      <style>{CSS}</style>
      <div className="pp-bandeau" dangerouslySetInnerHTML={{ __html: LOGO_HTML }} />
      {/* Mention d'un rendu en photo principale (tâche 3n réseaux) : coin bas-droit de la photo, comme sur
          tous les supports, au-dessus de la bande déjà dessinée dans le fichier (environ 6 % du bas de l'image) ;
          tâche 3o : cette bande est rognée à l'affichage (VisuelSansBande), la mention descend alors à 10 px du bas ;
          la photo est sous le bandeau du logo : elle ne peut pas le recouvrir, même sur téléphone. */}
      <div className="pp-hero">
        {principale && (principale.projection
          ? <span className="pp-hero-pj" data-nature="projection"><VisuelSansBande className="pp-photo" photo={principale} alt={`${rep.titre || "Opportunité"} — ${MENTION_PROJECTION}`} /><b className="pp-pj-m">{MENTION_PROJECTION}</b></span>
          : <img className="pp-photo" src={principale.url} alt={rep.titre || "Photo du bien"} />)}
        <div className="pp-hero-txt">
          {lieu && <span className="pp-lieu">{lieu}</span>}
          <span className="pp-strat">{bandeau}</span>
          <h1>{rep.titre || "Opportunité d'investissement"}</h1>
          {rep.accroche && <p className="pp-acc">{rep.accroche}</p>}
        </div>
      </div>

      <div className="pp-main">
        {rep.indicateurs.length > 0 && (
          <div className="pp-carte"><h2>Chiffres clés</h2>
            <div className="pp-grille">
              {rep.indicateurs.map((i) => (
                <div className="pp-kpi" key={i.libelle}><span className="pp-chiffre">{i.texte}</span><i>{i.libelle}</i>{i.nature && <span className="pp-nature">{i.nature}</span>}</div>
              ))}
            </div>
          </div>
        )}

        {carte && (
          <div className="pp-carte"><h2>Localisation</h2>
            <p style={{ margin: 0, fontWeight: 700 }}>{lieu}</p>
            <p className="pp-mention" style={{ margin: "2px 0 0" }}>Adresse exacte communiquée aux investisseurs qualifiés</p>
            <img className="pp-carte-ville" src={carte} alt={`Carte : ${majusculesCommune(rep.ville)}, France`} loading="lazy" onError={() => setCarteKo(true)} />
          </div>
        )}

        {rep.points_forts.length > 0 && <div className="pp-carte"><h2>Points forts</h2><ul>{rep.points_forts.map((p) => <li key={p}>{p}</li>)}</ul></div>}

        {rep.description && <div className="pp-carte"><h2>Le projet</h2><p style={{ margin: 0, lineHeight: 1.55, whiteSpace: "pre-line" }}>{rep.description}</p></div>}

        {rep.financement.length > 0 && (
          <div className="pp-carte"><h2>Plan de financement estimé</h2>
            {rep.financement.map((l) => <div className="pp-ligne" key={l.libelle}><span>{l.libelle}</span><b>{l.texte}<Nature n={l.nature} /></b></div>)}
          </div>
        )}

        {rep.logements.length > 0 && (
          <div className="pp-carte"><h2>Logements</h2>
            {rep.logements.map((l) => <div className="pp-ligne" key={l.libelle}><span>{l.libelle}{l.type ? ` · ${l.type}` : ""}</span><b>{l.loyer}<Nature n={l.nature} /></b></div>)}
          </div>
        )}

        {autres.length > 0 && <div className="pp-carte"><h2>Photos</h2><div className="pp-galerie">{autres.map((p) => (p.projection
          ? <span className="pp-pj" key={p.url} data-nature="projection"><VisuelSansBande className="pp-vg" photo={p} alt={MENTION_PROJECTION} loading="lazy" /><b className="pp-pj-m">{MENTION_PROJECTION}</b></span>
          : <img key={p.url} src={p.url} alt="" loading="lazy" />))}</div></div>}

        {rep.risques.length > 0 && <div className="pp-carte"><h2>Points d'attention</h2><ul>{rep.risques.map((p) => <li key={p}>{p}</li>)}</ul></div>}

        {conseiller && (
          <div className="pp-carte" data-contact="conseiller"><h2>Votre conseiller</h2>
            <div className="pp-cc">
              {photoConseiller ? <img className="pp-cc-ph" src={photoConseiller} alt={cc.nom ? `Photo de ${cc.nom}` : "Photo du conseiller"} /> : <span className="pp-cc-ph pp-cc-in" aria-hidden="true">{initiales(cc.nom)}</span>}
              <div><b className="pp-cc-nom">{cc.nom || "Profero Invest"}</b><span className="pp-cc-role">{ROLE_PUBLIC}</span></div>
            </div>
            {(telConseiller || waConseiller || rdvConseiller) && (
              <div className="pp-cc-liens">
                {telConseiller && <a className="pp-btn pp-btn-out pp-btn-tel" href={telConseiller}>Appeler · <span className="pp-tel">{telephoneLisible(cc.telephone)}</span></a>}
                {waConseiller && <a className="pp-btn pp-btn-out" href={waConseiller} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                {rdvConseiller && <a className="pp-btn pp-btn-or" href={rdvConseiller} target="_blank" rel="noopener noreferrer">Prendre rendez-vous</a>}
              </div>
            )}
            {cc.email && <p className="pp-mention pp-cc-mail" style={{ margin: "12px 0 0" }}>E-mail : <a href={`mailto:${cc.email}`}>{cc.email}</a></p>}
            {rdvConseiller && <p className="pp-mention" style={{ margin: "6px 0 0" }}>Choisissez vous-même votre créneau : rendez-vous par téléphone.</p>}
          </div>
        )}

        <div className="pp-carte">
          {rep.mentions.map((m) => <p className="pp-mention" key={m} style={{ margin: "0 0 6px" }}>{m}</p>)}
          {rep.validite.jusquau && <p className="pp-mention" style={{ margin: 0 }}>Informations valables jusqu'au {dateFr(rep.validite.jusquau)}. L'adresse exacte est communiquée aux investisseurs qualifiés, après engagement de confidentialité.</p>}
        </div>
      </div>

      {avecFormulaire && (
        <div className="pp-main" style={{ paddingTop: 0 }}>
          <div className="pp-carte" id="pp-interesse">
            <h2>Cette opportunité vous intéresse ?</h2>
            <p style={{ margin: "0 0 12px", lineHeight: 1.5 }}>Laissez vos coordonnées : un conseiller Profero Invest vous recontacte.</p>
            <button type="button" className="pp-btn pp-btn-or" style={{ width: "100%", maxWidth: "none" }} onClick={() => setFormulaire("interesse")}>Je suis intéressé</button>
          </div>
        </div>
      )}

      {avecFormulaire && (
        <div className="pp-barre">
          <button type="button" className="pp-btn pp-btn-or" onClick={() => setFormulaire("dossier")}>Recevoir le dossier complet</button>
          {rdvConseiller
            ? <a className="pp-btn pp-btn-out" href={rdvConseiller} target="_blank" rel="noopener noreferrer">Prendre rendez-vous</a>
            : <button type="button" className="pp-btn pp-btn-out" onClick={() => setFormulaire("rendez_vous")}>Prendre rendez-vous</button>}
        </div>
      )}
      {!avecFormulaire && (dossier || rdv || rdvConseiller) && (
        <div className="pp-barre">
          {dossier && <a className="pp-btn pp-btn-or" href={dossier}>Recevoir le dossier complet</a>}
          {rdvConseiller
            ? <a className="pp-btn pp-btn-out" href={rdvConseiller} target="_blank" rel="noopener noreferrer">Prendre rendez-vous</a>
            : rdv && <a className="pp-btn pp-btn-out" href={rdv}>Prendre rendez-vous</a>}
        </div>
      )}
      <ConseillerFlottant coordonnees={rep.coordonnees} formulaireOuvert={!!formulaire} selecteurInteret={avecFormulaire ? "#pp-interesse" : ""} />
      {formulaire && <FormulaireInteret key={formulaire} jeton={jetonDeLUrl()} canal={canalDeLUrl()} rep={rep} objet={formulaire} onFermer={() => setFormulaire(null)} />}
    </div>
  );
}
