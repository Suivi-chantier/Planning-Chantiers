// src/Portail/PortailEcran.jsx — AFFICHAGE de l'espace client Profero Invest (/espace-client).
//
// Composants d'affichage purs : aucune connexion, aucun appel à la base, aucune fonction serveur.
// Toutes les données arrivent en paramètre (props) ; toute écriture passe par une fonction
// reçue dans `actions`, fournie par la partie chargement (PortailClient.jsx, MonDossier.jsx,
// MesPieces.jsx). Le même écran sert :
//   - au client connecté (lectureSeule = false) ;
//   - à l'aperçu « Voir comme le client » du bureau (lectureSeule = true) : aucun bouton
//     d'écriture, aucune saisie, aucun dépôt, pas de déconnexion ; aucune action n'est appelée.
//
// Une erreur de chargement n'est JAMAIS présentée comme « rien à afficher » : chaque section
// distingue chargement, erreur et vide (etatSection() dans portailVue.mjs).
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import MonDossierEcran from "./MonDossierEcran";
import MesPiecesEcran from "./MesPiecesEcran";
import CarteConseiller, { CSS_CONSEILLER, BoutonsContact, Portrait } from "./CarteConseillerEcran";
import { bonjour, tachesClient, dateFr, LETTRE } from "./portailVue";
import { C, TON, POLICE_TEXTE, POLICE_TITRES } from "./portailCharte";
// Habillage « Clarté Profero » (16/12/2026) : apparence seule, ajoutée après les styles ci-dessous.
import { CSS_HABILLAGE } from "./habillage";
import { ouEnEstLeProjet, repereParcours, texteRienAFaire, presentationInfos, infosOuvertes, TEXTES_INFOS } from "./ouEnEst";
import { rubriquesEspace, deuxColonnes, TEXTES_RUBRIQUES } from "./rubriquesVue";
import { friseEspace, TEXTES_FRISE } from "./friseVue";
import { carteConseiller, TEXTES_CONSEILLER } from "./conseillerVue";
// Tâche 4l du lancement (organisation validée par Matthieu le 17/12/2026) : en-tête personnalisé et date de mise à
// jour, « À faire de votre côté », « Votre avancement », « Préparé pour vous », bouton fixe « Contacter … ».
import { phraseSituation, derniereMiseAJour, aFaireClient, hierarchieEspace, prenomConseiller, TEXTES_HIERARCHIE as TH } from "./hierarchieVue";
import { criteresRecherche, TEXTES_RECHERCHE } from "./rechercheVue";
import { biensSelectionnes, TEXTES_BIENS } from "./biensVue";
import { propositionsRecues, TEXTES_PROPOSITIONS, MENTION_ESTIMATIONS } from "./propositionsVue";
import ReponseProposition, { CSS_REPONSE } from "./ReponsePropositionEcran";
import CarteMessages, { CSS_MESSAGES } from "./MessagesEcran";
import CarteActualites, { CSS_ACTUALITES } from "./ActualitesEcran";
// Lancement 4f (U2) : première connexion guidée, ouverte par la partie chargement (jamais en lecture seule).
import AccueilEcran, { CSS_ACCUEIL } from "./AccueilEcran";
import { TEXTES_ACCUEIL } from "./accueilVue";
// Lancement 4h (C5) : pastille « Nouveau » sur ce qui est arrivé depuis la visite précédente (date de référence
// fournie par la partie chargement ; jamais en lecture seule).
import { nouveautesEspace, elementNouveau, TEXTE_NOUVEAU } from "./nouveautesVue";
import { sectionMemorandums, etatMemorandum, etatPhotos, donneesMemorandumClient, adresseMemorandum, TEXTES_MEMORANDUM, TEXTES_PHOTOS } from "./memorandumVue";

// Symbole or du Groupe Profero (même image que les supports Opportunités), lisible sur le bleu nuit.
const SYMBOLE = "/logos/groupe-profero-symbole.png";
export { C };

// Charte de l'espace (portailCharte.mjs : couleurs et polices), pensée téléphone d'abord :
// une colonne, texte de 16 px, zones tactiles d'au moins 44 px, aucun débordement horizontal.
// Styles de l'espace (classes pc-*, sans règle globale) : partagés avec l'aperçu du bureau
// (ApercuClient.jsx), qui les injecte sans toucher à html/body ni occuper toute la hauteur.
// Ces règles posent la mise en page ; l'apparence finale (habillage « Clarté Profero ») vient de
// CSS_HABILLAGE (habillage.mjs), ajouté en dernier.
const TITRES = POLICE_TITRES;
export const CSS_ESPACE = `
  .pc-racine{min-height:100vh;background-color:${C.fond};background-image:radial-gradient(120% 340px at 50% -150px,${C.fondHaut} 0%,${C.fond} 70%);background-repeat:no-repeat;color:${C.texte};font-family:${POLICE_TEXTE};font-size:16px;line-height:1.5;-webkit-text-size-adjust:100%}
  .pc-racine *{box-sizing:border-box}
  .pc-entete{background:${C.marine};border-bottom:2px solid ${C.or}}
  .pc-entete-in{max-width:760px;margin:0 auto;padding:10px 16px;display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:64px}
  .pc-logo{display:flex;align-items:center;gap:10px;min-width:0}
  .pc-logo img{height:36px;width:auto;flex:none}
  .pc-logo-nom{font-family:${TITRES};font-weight:700;font-size:22px;letter-spacing:.08em;line-height:1;color:${C.surMarine}}
  .pc-logo-sous{font-size:11px;font-weight:600;letter-spacing:.3em;line-height:1;margin-top:5px;color:${C.or}}
  .pc-entete-droite{display:flex;align-items:center;gap:12px}
  .pc-etiquette{color:${C.or};font-size:13px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;white-space:nowrap}
  .pc-main{max-width:760px;margin:0 auto;padding:24px 16px 56px;display:flex;flex-direction:column;gap:16px}
  .pc-hero{padding:4px 2px 8px}
  .pc-surtitre{margin:0 0 6px;font-size:13px;font-weight:600;letter-spacing:.16em;text-transform:uppercase;color:${C.or}}
  .pc-titre{margin:0;font-family:${TITRES};font-weight:700;font-size:clamp(32px,8.5vw,44px);line-height:1.05;color:${C.marine};overflow-wrap:anywhere}
  .pc-intro{margin:10px 0 0;color:${C.doux};font-size:16px;max-width:560px}
  .pc-filet{width:56px;height:3px;border-radius:2px;background:${C.or};margin-top:16px}
  .pc-carte{background:${C.carte};color:${C.texte};border-radius:18px;border-top:3px solid ${C.or};padding:18px 16px;box-shadow:0 12px 32px rgba(0,0,0,.28);min-width:0}
  .pc-h2{margin:0 0 12px;font-family:${TITRES};font-size:23px;font-weight:700;line-height:1.15;color:${C.marine};overflow-wrap:anywhere}
  .pc-btn{font:inherit;font-weight:600;font-size:16px;line-height:1.2;border-radius:12px;border:1px solid rgba(7,20,38,.22);background:#fff;color:${C.marine};padding:10px 18px;cursor:pointer;min-height:44px;display:inline-flex;align-items:center;justify-content:center;text-align:center;text-decoration:none}
  .pc-btn:hover{border-color:${C.orFonce}}
  .pc-btn:disabled{opacity:.6;cursor:default}
  .pc-btn-or{background:${C.or};border-color:${C.or};color:${C.marine}}
  .pc-btn-or:hover{background:${C.orFonce};border-color:${C.orFonce}}
  .pc-btn-clair{background:${C.secondaire};border-color:transparent;color:${C.marine}}
  .pc-btn-clair:hover{background:${C.secondaireSurvol};border-color:transparent}
  .pc-btn:focus-visible,.pc-input:focus-visible,.pc-racine summary:focus-visible,.pc-racine [role="tab"]:focus-visible{outline:3px solid ${C.or};outline-offset:2px}
  .pc-input{font:inherit;font-size:16px;width:100%;min-height:48px;padding:11px 14px;border:1px solid rgba(7,20,38,.28);border-radius:12px;background:#fff;color:${C.texte}}
  .pc-input:disabled{background:${C.creme};color:${C.texte};opacity:1}
  .pc-mdp{position:relative}
  .pc-mdp .pc-input{padding-right:104px}
  .pc-mdp .pc-input::-ms-reveal,.pc-mdp .pc-input::-ms-clear{display:none}
  .pc-mdp-voir{position:absolute;top:2px;right:2px;bottom:2px;min-width:88px;min-height:44px;padding:0 14px;border:0;border-left:1px solid rgba(7,20,38,.14);border-radius:0 10px 10px 0;background:${C.creme};color:${C.marine};font:inherit;font-size:15px;font-weight:600;cursor:pointer}
  .pc-mdp-voir:hover{color:${C.orFonce}}
  .pc-mdp-voir:focus-visible{outline:3px solid ${C.or};outline-offset:2px}
  .pc-aide{margin-top:20px;padding:14px;border-radius:12px;background:${C.creme};border-left:4px solid ${C.or}}
  .pc-aide-titre{margin:0 0 4px;font-weight:700;color:${C.marine}}
  .pc-aide-texte{margin:0;font-size:15px;color:${C.texte}}
  .pc-aide-lien{display:inline-flex;align-items:center;min-height:44px;font-weight:600;font-size:16px;color:${C.bleu};text-decoration:underline;text-underline-offset:3px;overflow-wrap:anywhere}
  .pc-aide-lien:focus-visible{outline:3px solid ${C.or};outline-offset:2px;border-radius:4px}
  .pc-regles{margin:0 0 16px;padding:12px 14px;border-radius:12px;background:${C.creme};border-left:4px solid ${C.or}}
  .pc-regles-titre{margin:0 0 6px;font-weight:700;color:${C.marine}}
  .pc-regles ul{list-style:none;margin:0;padding:0}
  .pc-regles li{display:flex;align-items:flex-start;gap:8px;font-size:15px;color:${C.texte};padding:2px 0}
  .pc-regles li[data-ok="oui"]{color:${C.vert};font-weight:600}
  .pc-regles-coche{flex:none;width:20px;text-align:center;font-weight:700}
  .pc-regles-conseil{margin:8px 0 0;font-size:14px;color:${C.doux}}
  .pc-compte{margin:0 0 16px;font-size:15px;color:${C.doux};overflow-wrap:anywhere}
  .pc-compte strong{color:${C.texte};font-weight:600}
  .pc-actions-lien{display:flex;flex-direction:column;gap:10px;margin-top:4px}
  .pc-actions-lien .pc-btn{width:100%;min-height:50px}
  .pc-detail{margin:6px 0 0;font-size:14px;color:${C.doux}}
  .pc-pied{border-top:1px solid ${C.bord};background:${C.carte}}
  .pc-pied-in{max-width:760px;margin:0 auto;padding:14px 16px 24px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px}
  .pc-pied-marque{color:${C.doux};font-size:14px}
  .pc-pied .pc-btn-clair{font-size:15px;padding:8px 16px}
  .pc-libelle{display:block;font-size:15px;font-weight:600;margin:0 0 6px;color:${C.texte}}
  .pc-ligne{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 0;border-top:1px solid ${C.bord}}
  .pc-ligne:first-of-type{border-top:0}
  .pc-pastille{display:inline-block;font-size:13px;font-weight:600;border-radius:999px;padding:3px 10px;white-space:nowrap}
  .pc-meta{color:${C.doux};font-size:14px}
  .pc-info{color:${C.doux};font-size:15px}
  .pc-erreur{color:${C.rouge};font-size:15px;font-weight:500}
  .pc-etapes{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:8px}
  .pc-etape{background:${C.creme};border-radius:12px;padding:10px 14px;min-height:52px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px 10px}
  .pc-etape-titre{font-weight:600;overflow-wrap:break-word;min-width:0}
  .pc-etapes .pc-etape{flex-wrap:nowrap;padding:8px 12px;min-height:48px}
  .pc-etape .pc-pastille{flex:none}
  .pc-etape-gauche{display:flex;align-items:center;gap:10px;min-width:0;flex:1 1 auto}
  .pc-etape-num{flex:none;width:28px;height:28px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;line-height:1;border:2px solid rgba(7,20,38,.22);color:${C.doux};background:#fff}
  .pc-etape[data-marque="fait"] .pc-etape-num{background:${C.or};border-color:${C.or};color:${C.marine}}
  .pc-etape[data-marque="actuelle"]{background:#fff;box-shadow:inset 0 0 0 2px ${C.marine}}
  .pc-etape[data-marque="actuelle"] .pc-etape-num,.pc-etape[data-marque="en_cours"] .pc-etape-num{background:${C.marine};border-color:${C.marine};color:#fff}
  .pc-etape[data-marque="attente"] .pc-etape-num{border-color:${C.marine};color:${C.marine}}
  .pc-etape[data-marque="sans_objet"]{background:transparent;border:1px dashed ${C.bord}}
  .pc-etape[data-marque="sans_objet"] .pc-etape-titre{font-weight:500;color:${C.doux}}
  .pc-etape-actuelle{display:block;font-size:13px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:${C.orFonce}}
  .pc-frise{margin:0 0 18px;padding-bottom:16px;border-bottom:1px solid ${C.bord}}
  .pc-frise-compteur{margin:0 0 10px;font-family:${TITRES};font-size:21px;font-weight:700;line-height:1.15;color:${C.marine}}
  .pc-frise-barre{list-style:none;margin:0;padding:0;display:flex;align-items:center;gap:4px}
  .pc-frise-seg{flex:1 1 0;min-width:0;height:10px;border-radius:4px;background:rgba(7,20,38,.12)}
  .pc-frise-seg[data-marque="fait"]{background:${C.or}}
  .pc-frise-seg[data-marque="en_cours"]{background:${C.marine}}
  .pc-frise-seg[data-marque="actuelle"]{background:${C.marine};height:16px;box-shadow:0 0 0 2px #fff,0 0 0 4px ${C.or}}
  .pc-frise-seg[data-marque="attente"]{background:repeating-linear-gradient(135deg,${C.marine} 0 3px,rgba(7,20,38,.35) 3px 6px)}
  .pc-frise-seg[data-marque="inconnu"]{background:transparent;border:2px dashed rgba(7,20,38,.3)}
  .pc-frise-legende{list-style:none;margin:10px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:4px 14px;font-size:14px;color:${C.doux}}
  .pc-frise-legende li{display:inline-flex;align-items:center;gap:6px}
  .pc-frise-legende li::before{content:"";width:10px;height:10px;border-radius:3px;background:rgba(7,20,38,.12);flex:none}
  .pc-frise-legende li[data-marque="fait"]::before{background:${C.or}}
  .pc-frise-legende li[data-marque="en_cours"]::before{background:${C.marine}}
  .pc-frise-legende li[data-marque="attente"]::before{background:repeating-linear-gradient(135deg,${C.marine} 0 2px,rgba(7,20,38,.35) 2px 4px)}
  .pc-frise-legende li[data-marque="sans_objet"]::before,.pc-frise-legende li[data-marque="inconnu"]::before{background:transparent;border:1px dashed rgba(7,20,38,.4)}
  .pc-nouveau{display:inline-block;vertical-align:middle;margin-left:8px;font-size:13px;font-weight:700;letter-spacing:.02em;line-height:1.35;text-transform:none;color:${C.marine};background:${C.or};border:1px solid ${C.orFonce};border-radius:999px;padding:1px 9px;white-space:nowrap}
  .pc-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
  .pc-carte[id]{scroll-margin-top:16px}
  .pc-oe-bloc+.pc-oe-bloc{border-top:1px solid ${C.bord};margin-top:18px;padding-top:18px}
  .pc-oe-dossier{font-weight:600;color:${C.doux};font-size:15px;margin:0 0 10px;overflow-wrap:anywhere}
  .pc-oe-repere{margin:0 0 4px;font-size:13px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:${C.orFonce}}
  .pc-oe-etape{margin:0;font-family:${TITRES};font-size:26px;font-weight:700;line-height:1.1;color:${C.marine};overflow-wrap:anywhere}
  .pc-oe-texte{margin:8px 0 0;font-size:16px;color:${C.texte}}
  .pc-oe-suite{margin-top:16px;padding:12px 14px;border-radius:12px;background:${C.creme}}
  .pc-oe-suite-titre{font-weight:700;color:${C.marine};overflow-wrap:anywhere}
  .pc-rech{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,210px),1fr));gap:8px}
  .pc-rech-item{background:${C.creme};border-radius:12px;padding:10px 14px;min-width:0}
  .pc-rech-lib{font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${C.orFonce}}
  .pc-rech-val{font-weight:600;font-size:17px;color:${C.marine};overflow-wrap:anywhere}
  .pc-rech-pied{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;margin-top:16px}
  .pc-biens{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:10px}
  .pc-bien{border:1px solid ${C.bord};border-radius:14px;padding:12px 14px;min-width:0;display:flex;flex-direction:column;gap:6px}
  .pc-bien[data-statut="ecarte"]{background:${C.creme}}
  .pc-bien-tete{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:6px 10px}
  .pc-bien-titre{font-weight:700;font-size:17px;color:${C.marine};overflow-wrap:anywhere;min-width:0}
  .pc-bien-details{color:${C.texte};font-size:15px;overflow-wrap:anywhere}
  .pc-bien-raison{border-left:3px solid ${C.or};padding:4px 0 4px 10px}
  .pc-bien-raison-lib{font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${C.orFonce}}
  .pc-bien-motif{font-weight:600;color:${C.marine};overflow-wrap:anywhere}
  .pc-props{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px}
  .pc-prop{border:1px solid ${C.bord};border-radius:14px;padding:12px 14px;min-width:0}
  .pc-prop[data-echue="oui"]{background:${C.creme}}
  .pc-prop-titre{margin:0;font-family:${TITRES};font-weight:700;font-size:21px;line-height:1.15;color:${C.marine};overflow-wrap:anywhere}
  .pc-prop-accroche{margin:4px 0 0;font-weight:600;color:${C.texte};overflow-wrap:anywhere}
  .pc-prop-lieu{margin:6px 0 0;color:${C.doux};font-size:15px;overflow-wrap:anywhere}
  .pc-prop details summary{cursor:pointer;color:${C.orFonce};font-weight:600;font-size:15px;padding:10px 0;min-height:44px}
  .pc-prop-texte{margin:0 0 12px;white-space:pre-line;overflow-wrap:anywhere}
  .pc-prop-bloc{margin-top:14px}
  .pc-prop-lib{margin:0 0 6px;font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${C.orFonce}}
  .pc-prop-chiffres{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,200px),1fr));gap:8px}
  .pc-prop-chiffre{background:${C.creme};border-radius:12px;padding:10px 14px;min-width:0}
  .pc-prop-chiffre-lib{font-size:14px;color:${C.doux};overflow-wrap:anywhere}
  .pc-prop-chiffre-val{font-weight:700;font-size:18px;color:${C.marine};overflow-wrap:anywhere}
  .pc-prop-chiffre[data-a-confirmer="oui"] .pc-prop-chiffre-val{font-weight:600;font-size:15px;color:${C.doux};font-style:italic}
  .pc-prop-chiffre-nat{font-size:13px;color:${C.doux}}
  .pc-prop-mention{margin:8px 0 0;font-size:13px;font-weight:600;color:${C.orFonce}}
  .pc-prop-liste{margin:0;padding-left:20px}
  .pc-prop-liste li{margin:2px 0;overflow-wrap:anywhere}
  .pc-galerie{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0 0;padding:0;list-style:none}
  .pc-galerie li:first-child{grid-column:1 / -1}
  .pc-galerie img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:10px;background:${C.bord}}
  .pc-memo-voile{position:fixed;inset:0;z-index:50;background:rgba(7,20,38,.86);display:flex;flex-direction:column;padding:10px}
  .pc-memo-barre{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-bottom:8px}
  .pc-memo-cadre{flex:1;width:100%;border:0;border-radius:12px;background:${C.creme}}
  @media (min-width:900px){.pc-memo-voile{padding:24px 6vw}}
  .pc-prop-mentions{margin-top:14px;padding-top:10px;border-top:1px solid ${C.bord};font-size:13px;color:${C.doux}}
  .pc-details summary{cursor:pointer;color:${C.doux};font-size:15px;padding:10px 0;min-height:44px}
  .pc-infos-texte{margin:0 0 6px;color:${C.doux};font-size:15px}
  .pc-infos-texte[data-attendu="oui"]{color:${C.texte};font-weight:600;padding:12px 14px;border-radius:12px;background:${C.creme};border-left:4px solid ${C.or}}
  .pc-depliable>summary{list-style:none;margin-top:10px}
  .pc-depliable>summary::-webkit-details-marker{display:none}
  .pc-depliable[open]>summary{margin-bottom:16px}
  .pc-bientot-intro{margin:0 0 4px;color:${C.doux};font-size:15px}
  .pc-bientot{list-style:none;margin:0;padding:0}
  .pc-bientot-ligne{padding:12px 0;border-top:1px solid ${C.bord};min-width:0}
  .pc-bientot-ligne:first-child{border-top:0}
  .pc-bientot-titre{font-weight:700;color:${C.marine};overflow-wrap:anywhere}
  .pc-bientot-texte{margin:2px 0 0;color:${C.doux};font-size:15px;overflow-wrap:anywhere}
  .pc-bientot-ligne .pc-depliable>summary{margin-top:8px}
  .pc-maj{margin:8px 0 0;font-size:14px;color:${C.doux}}
  .pc-racine .pc-carte.pc-afaire{box-shadow:inset 5px 0 0 ${C.or},0 14px 34px -18px rgba(7,20,38,.35);background:${C.orFond}}
  .pc-afaire-liste{list-style:none;margin:0;padding:0}
  .pc-afaire-ligne{display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:12px 0;border-top:1px solid ${C.bord}}
  .pc-afaire-ligne:first-child{border-top:0;padding-top:0}
  .pc-main.pc-large .pc-afaire-ligne{flex-direction:row;align-items:center;justify-content:space-between;gap:16px}
  .pc-afaire-texte{font-weight:600;color:${C.texte};min-width:0;overflow-wrap:anywhere}
  .pc-afaire-note{margin-top:10px}
  .pc-afaire-rien{display:flex;align-items:center;gap:12px;margin:0;padding:12px 16px;border-radius:14px;background:${C.creme};color:${C.marine};font-weight:600;font-size:15px}
  .pc-afaire-rien::before{content:"";flex:none;width:22px;height:22px;border-radius:50%;background:${C.or} url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M6 12.5l4 4 8-9' fill='none' stroke='%23071426' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/14px no-repeat}
  .pc-avancement-etapes{margin-top:16px;border-top:1px solid ${C.bord};padding-top:4px}
  .pc-avancement-etapes>summary{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:44px;font-weight:600;color:${C.marine}}
  .pc-avancement-etapes>summary::-webkit-details-marker{display:none}
  .pc-avancement-etapes>summary::after{content:"";width:9px;height:9px;border-right:2px solid ${C.orFonce};border-bottom:2px solid ${C.orFonce};transform:rotate(45deg);margin:0 6px 4px 0;flex:none}
  .pc-avancement-etapes[open]>summary::after{transform:rotate(-135deg);margin-bottom:-4px}
  .pc-replier{display:none}
  details[open]>summary .pc-replier{display:inline}
  details[open]>summary .pc-deplier{display:none}
  .pc-racine .pc-groupe{margin:10px 2px -4px;font-family:inherit;font-size:13px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:${C.orTexte}}
  .pc-bientot-court>summary{list-style:none;margin-top:10px}
  .pc-bientot-court>summary::-webkit-details-marker{display:none}
  .pc-bientot-court[open]>summary{margin-bottom:8px}
  .pc-racine.pc-avec-fixe{padding-bottom:calc(76px + env(safe-area-inset-bottom))}
  .pc-fixe{position:fixed;left:0;right:0;bottom:0;z-index:40;padding:10px 16px calc(10px + env(safe-area-inset-bottom));background:linear-gradient(to top,${C.fond} 70%,rgba(250,247,241,0))}
  .pc-fixe-bouton{width:100%;min-height:52px;font-size:17px;box-shadow:0 8px 24px rgba(7,20,38,.25)}
  .pc-fixe-voile{position:fixed;inset:0;z-index:45;background:rgba(7,20,38,.55);display:flex;align-items:flex-end}
  .pc-fixe-feuille{width:100%;max-height:100%;overflow-y:auto;background:${C.carte};border-radius:20px 20px 0 0;border-top:3px solid ${C.or};padding:18px 16px calc(18px + env(safe-area-inset-bottom))}
  .pc-fixe-titre{margin:0;font-weight:700;font-size:19px;color:${C.marine};overflow-wrap:anywhere}
  .pc-fixe-feuille .pc-cons-petits{grid-template-columns:repeat(auto-fit,minmax(0,1fr))}
  .pc-fixe-fermer{width:100%;margin-top:12px}
  @media (min-width:600px){.pc-fixe,.pc-fixe-voile{display:none}.pc-racine.pc-avec-fixe{padding-bottom:0}}
${CSS_CONSEILLER}
${CSS_REPONSE}
${CSS_MESSAGES}
${CSS_ACTUALITES}
${CSS_ACCUEIL}
  @media (min-width:600px){.pc-carte{padding:22px 26px}.pc-main{padding-top:36px}}
  .pc-racine.pc-large .pc-entete-in,.pc-racine.pc-large .pc-pied-in,.pc-main.pc-large{max-width:1200px}
  .pc-colonnes{display:grid;grid-template-columns:minmax(0,1fr) clamp(300px,32%,380px);gap:20px;align-items:start}
  .pc-col{display:flex;flex-direction:column;gap:16px;min-width:0}
  @media (max-width:520px){.pc-ligne{flex-direction:column;align-items:stretch;gap:8px}.pc-ligne .pc-btn{width:100%}.pc-etiquette{display:none}}
${CSS_HABILLAGE}`;
// Écran plein du client : même styles + marge et fond du document (pas de bande claire en fin de page).
const CSS = `
  html,body{margin:0;background:${C.fond}}
${CSS_ESPACE}`;
export const Pastille = ({ ton, children }) => (
  <span className="pc-pastille" style={{ color: TON[ton] || C.doux, background: `${TON[ton] || C.doux}14`, border: `1px solid ${TON[ton] || C.doux}35` }}>{children}</span>
);
/**
 * Pastille « Nouveau » (lancement 4h, C5) : or sur bleu nuit, texte écrit (jamais la couleur seule), lue « nouveau »
 * par un lecteur d'écran (la virgule invisible la sépare du titre qu'elle suit).
 */
export const Nouveau = () => <span className="pc-nouveau" data-nouveau=""><span className="pc-sr">, </span>{TEXTE_NOUVEAU}</span>;
export const Carte = ({ titre, id, nouveau = false, children }) => <section className="pc-carte" id={id}><h2 className="pc-h2">{titre}{nouveau && <Nouveau />}</h2>{children}</section>;
export const Erreur = ({ children }) => <div role="alert" className="pc-erreur">{children}</div>;
export const Info = ({ children }) => <div className="pc-info">{children}</div>;

/**
 * Lancement 4g (C1) : deux colonnes quand la place réellement disponible le permet. On mesure la largeur du
 * cadre de l'espace (.pc-racine) et non celle de la fenêtre : l'aperçu « Voir comme le client » s'affiche
 * dans la fiche client du bureau, plus étroite que l'écran. Seuil et répartition : rubriquesVue.mjs.
 * Sans mesure possible (rendu serveur, navigateur ancien) : une colonne, comme sur téléphone.
 * Pendant une saisie (curseur dans un champ, ou message / réponse commencé et pas encore envoyé), la mise en
 * page ne bascule pas : un texte en cours n'est jamais perdu parce qu'une tablette a été tournée ; elle
 * bascule à la sortie du champ ou une fois le texte envoyé ou effacé.
 * `largeurForcee` (nombre) remplace la mesure (contrôles automatiques).
 */
const useMesureAvantAffichage = typeof window === "undefined" ? useEffect : useLayoutEffect;
function enSaisie(cadre) {
  if (!cadre) return false;
  const a = typeof document !== "undefined" ? document.activeElement : null;
  if (a && cadre.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
  // Texte libre commencé (message au conseiller, réponse à une proposition) : on ne le perd pas.
  return [...cadre.querySelectorAll("textarea")].some((t) => t.value.trim() !== "");
}
export function useDeuxColonnes(refCadre, largeurForcee) {
  const [large, setLarge] = useState(() => deuxColonnes(largeurForcee));
  useMesureAvantAffichage(() => {
    if (typeof largeurForcee === "number") { setLarge(deuxColonnes(largeurForcee)); return undefined; }
    const cadre = refCadre.current;
    if (!cadre) return undefined;
    const mesurer = () => { if (!enSaisie(cadre)) setLarge(deuxColonnes(cadre.clientWidth)); };
    mesurer();
    if (typeof ResizeObserver === "undefined") return undefined;
    const obs = new ResizeObserver(mesurer);
    obs.observe(cadre);
    cadre.addEventListener("focusout", mesurer);
    cadre.addEventListener("input", mesurer);
    return () => { obs.disconnect(); cadre.removeEventListener("focusout", mesurer); cadre.removeEventListener("input", mesurer); };
  }, [refCadre, largeurForcee]);
  return large;
}

/**
 * En-tête, fond et bas de page de l'espace client.
 * Lancement 4e (C2) : « Se déconnecter » quitte l'en-tête (il y prenait la place à côté du logo, en gros
 * sur téléphone) pour le bas de page, discret mais toujours au même endroit, sur téléphone comme sur
 * ordinateur. Il n'existe jamais en lecture seule.
 */
export function CadrePortail({ children, onDeconnexion, onRevoirAccueil, lectureSeule = false }) {
  // Lancement 4g : en-tête et bas de page s'élargissent avec le contenu (même mesure, même seuil).
  const ref = useRef(null);
  const large = useDeuxColonnes(ref);
  return (
    <div className={large ? "pc-racine pc-large" : "pc-racine"} ref={ref}>
      <style>{CSS}</style>
      <header className="pc-entete"><div className="pc-entete-in">
        <div className="pc-logo" role="img" aria-label="Profero Invest">
          <img src={SYMBOLE} alt="" />
          <div><div className="pc-logo-nom">PROFERO</div><div className="pc-logo-sous">INVEST</div></div>
        </div>
        <div className="pc-entete-droite">
          <span className="pc-etiquette">Espace client</span>
        </div>
      </div></header>
      {children}
      {onDeconnexion && !lectureSeule && (
        <footer className="pc-pied"><div className="pc-pied-in">
          <span className="pc-pied-marque">Profero Invest</span>
          <div className="pc-pied-actions">
            {/* Lancement 4f : rouvre la présentation de la première connexion (rien n'est écrit). */}
            {onRevoirAccueil && <button type="button" className="pc-pied-revoir" onClick={onRevoirAccueil}>{TEXTES_ACCUEIL.revoir}</button>}
            <button type="button" className="pc-btn pc-btn-clair" onClick={onDeconnexion}>Se déconnecter</button>
          </div>
        </div></footer>
      )}
    </div>
  );
}

/** Ligne d'un document partagé. `telecharger(doc)` (partie chargement) rend true si le document a pu être ouvert. */
function Document({ doc, telecharger, lectureSeule, nouveau = false }) {
  const [etat, setEtat] = useState("");
  const avecBouton = !lectureSeule && typeof telecharger === "function";
  const lancer = async () => {
    setEtat("…");
    const ok = await telecharger(doc);
    setEtat(ok ? "" : "Téléchargement indisponible pour le moment. Réessayez ou contactez votre conseiller.");
  };
  return (
    <div className="pc-ligne">
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{doc.libelle}{nouveau && <Nouveau />}</div>
        <div className="pc-meta">Partagé le {dateFr(doc.partage_le)}</div>
        {etat && etat !== "…" && <Erreur>{etat}</Erreur>}
      </div>
      {avecBouton && <button className="pc-btn" onClick={lancer} disabled={etat === "…"} aria-label={`Télécharger ${doc.libelle}`}>{etat === "…" ? "Ouverture…" : "Télécharger"}</button>}
    </div>
  );
}

/**
 * Lien vers une rubrique de l'espace (« Nous avons besoin de vous »). Simple navigation dans la page,
 * sans changer l'adresse : identique pour le client et dans l'aperçu en lecture seule, aucune écriture.
 */
function LienRubrique({ ancre, children, or = false }) {
  const aller = (ev) => {
    const cible = typeof document !== "undefined" ? document.getElementById(ancre) : null;
    if (!cible) return;
    ev.preventDefault();
    const repliee = cible.querySelector("details[data-depliable]"); // rubrique repliée (« Vos informations ») : on la déplie
    if (repliee && !repliee.open) repliee.open = true;
    cible.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return <a className={or ? "pc-btn pc-btn-or" : "pc-btn"} href={`#${ancre}`} onClick={aller} style={{ fontSize: 15, padding: "8px 14px" }}>{children}</a>;
}

/**
 * Frise d'avancement (tâche 4c du lancement, U1) : « Étape N sur M », une barre segmentée (une case par étape comptée,
 * or = terminée, bleu nuit = en cours, rayée = en attente, grise = à venir) et sa légende. Calcul : friseDuBloc()
 * de friseVue.mjs, à partir du MÊME bloc que le haut de page. Sans frise (null) : rien n'est rendu.
 */
function Frise({ f }) {
  if (!f) return null;
  const libelle = { fait: "terminée", actuelle: "étape actuelle", en_cours: "en cours", attente: "en attente", a_venir: "à venir", inconnu: "à préciser" };
  return (
    <div className="pc-frise" data-frise={f.numero ?? "sans-numero"}>
      <p className="pc-frise-compteur">{f.compteur}</p>
      {f.barre && <ol className="pc-frise-barre" aria-label="Avancement de votre accompagnement">{f.segments.map((s) => (
        <li key={s.id} className="pc-frise-seg" data-marque={s.marque} aria-current={s.marque === "actuelle" ? "step" : undefined}>
          <span className="pc-sr">{`Étape ${s.numero} : ${s.titre}, ${libelle[s.marque] || "à préciser"}`}</span></li>))}</ol>}
      {f.legende.length > 0 && <ul className="pc-frise-legende">{f.legende.map((l) => <li key={l.marque} data-marque={l.marque}>{l.texte}</li>)}</ul>}
    </div>
  );
}

/**
 * Un bloc de « Votre avancement » (voir ouEnEst.mjs : étape en cours, prochaine étape). « Qui agit » n'y est plus
 * (tâche 4l) : ce que le client doit faire est en tête de page, dans « À faire de votre côté » (mêmes blocs).
 */
function BlocOuEnEst({ b, plusieurs, frise }) {
  if (b.etat === "indisponible") return <div className="pc-oe-bloc" data-ou-en-est="indisponible"><Erreur>{b.texte}</Erreur></div>;
  const enCours = b.etat === "en_cours" || b.etat === "inconnu";
  return (
    <div className="pc-oe-bloc" data-ou-en-est={b.etat}>
      {plusieurs && <p className="pc-oe-dossier">{b.dossierLibelle || "Votre accompagnement Profero Invest"}</p>}
      <Frise f={frise} />
      <p className="pc-oe-repere">{enCours ? "En ce moment" : "Votre projet"}</p>
      <h3 className="pc-oe-etape">{b.titre}</h3>
      {b.depuis && <div className="pc-meta" style={{ marginTop: 4 }}>{b.depuis}</div>}
      <p className="pc-oe-texte">{b.texte}</p>
      {b.enAttente && <p className="pc-info" style={{ margin: "8px 0 0" }}>{b.enAttente}</p>}
      {b.paralleles.length > 0 && <p className="pc-info" style={{ margin: "8px 0 0" }}>En parallèle : {b.paralleles.join(", ")}.</p>}
      {b.prochaine
        ? <div className="pc-oe-suite"><p className="pc-oe-repere">Prochaine étape</p><div className="pc-oe-suite-titre">{b.prochaine.titre}</div><div style={{ fontSize: 15, color: C.doux }}>{b.prochaine.texte}</div></div>
        : enCours && b.derniere && <div className="pc-oe-suite"><p className="pc-oe-repere">Prochaine étape</p><div style={{ fontSize: 15, color: C.doux }}>{TH.derniereEtape}</div></div>}
    </div>
  );
}

/**
 * Carte « Votre recherche » : critères définis avec le conseiller, en LECTURE SEULE (aucun champ,
 * aucun bouton d'écriture, identique pour le client et dans l'aperçu). Un critère absent n'est pas
 * affiché ; une erreur de lecture est annoncée comme telle, jamais comme une carte vide.
 * Le renvoi vers la carte du conseiller n'existe que si elle affiche un conseiller (jamais un lien mort).
 */
function CarteRecherche({ section, conseiller, repere }) {
  const r = criteresRecherche(section, repere);
  const avecConseiller = carteConseiller(conseiller).etat === "pret";
  return (
    <section className="pc-carte" id="pc-recherche" data-recherche={r.etat}>
      <h2 className="pc-h2">{TEXTES_RECHERCHE.titre}</h2>
      {r.etat === "erreur" && <Erreur>{r.texte}</Erreur>}
      {(r.etat === "chargement" || r.etat === "vide") && <Info>{r.texte}</Info>}
      {r.etat === "pret" && (
        <>
          <p className="pc-info" style={{ margin: "0 0 12px" }}>{TEXTES_RECHERCHE.intro}</p>
          <ul className="pc-rech" aria-label="Vos critères de recherche">
            {r.criteres.map((c) => (
              <li key={c.cle} className="pc-rech-item" data-critere={c.cle}>
                <div className="pc-rech-lib">{c.libelle}</div>
                <div className="pc-rech-val">{c.valeur}</div>
              </li>))}
          </ul>
          <div className="pc-rech-pied">
            <span className="pc-info">{TEXTES_RECHERCHE.changement}</span>
            {avecConseiller && <LienRubrique ancre="pc-conseiller">{TEXTES_RECHERCHE.lienConseiller}</LienRubrique>}
          </div>
        </>
      )}
    </section>
  );
}

/**
 * Carte « Les biens sélectionnés pour vous » : seulement les biens que Profero a choisi de montrer
 * (vue portail_biens), en LECTURE SEULE, identique pour le client et dans l'aperçu. Aucun compteur,
 * jamais d'adresse (la ville seulement), pas de photo. Un bien écarté affiche toujours sa raison.
 * Une erreur de lecture est annoncée comme telle, jamais comme « aucun bien ».
 */
function CarteBiens({ section, repere, nouveautes = null }) {
  const r = biensSelectionnes(section, repere);
  return (
    <section className="pc-carte" id="pc-biens" data-biens={r.etat}>
      <h2 className="pc-h2">{TEXTES_BIENS.titre}{nouveautes?.rubriques.biens && <Nouveau />}</h2>
      {r.etat === "erreur" && <Erreur>{r.texte}</Erreur>}
      {(r.etat === "chargement" || r.etat === "vide") && <Info>{r.texte}</Info>}
      {r.etat === "pret" && (
        <>
          <p className="pc-info" style={{ margin: "0 0 12px" }}>{TEXTES_BIENS.intro}</p>
          <ul className="pc-biens" aria-label={TEXTES_BIENS.titre}>
            {r.biens.map((b) => (
              <li key={b.id} className="pc-bien" data-statut={b.statut.cle}>
                <div className="pc-bien-tete">
                  <span className="pc-bien-titre">{b.titre}{elementNouveau(nouveautes, "biens", b.id) && <Nouveau />}</span>
                  <Pastille ton={b.statut.ton}>{b.statut.libelle}</Pastille>
                </div>
                {b.details.length > 0 && <div className="pc-bien-details">{b.details.join(" · ")}</div>}
                {b.raison && (
                  <div className="pc-bien-raison">
                    <div className="pc-bien-raison-lib">{TEXTES_BIENS.raison}</div>
                    <div className="pc-bien-motif">{b.raison.motif}</div>
                    {b.raison.precision && <div className="pc-bien-details">{b.raison.precision}</div>}
                  </div>)}
                {b.date && <div className="pc-meta">Sélectionné le {dateFr(b.date)}</div>}
              </li>))}
          </ul>
        </>
      )}
    </section>
  );
}

/** Liste de chiffres figés de la version envoyée (libellé + valeur déjà mise en forme), avec la mention obligatoire. */
function ChiffresProposition({ titre, lignes }) {
  if (!lignes.length) return null;
  return (
    <div className="pc-prop-bloc">
      <p className="pc-prop-lib">{titre}</p>
      <ul className="pc-prop-chiffres" aria-label={titre}>
        {lignes.map((x, i) => (
          <li key={`${x.libelle}-${i}`} className="pc-prop-chiffre" data-a-confirmer={x.aConfirmer ? "oui" : "non"}>
            <div className="pc-prop-chiffre-lib">{x.libelle}</div>
            <div className="pc-prop-chiffre-val">{x.valeur}</div>
            {x.nature && <div className="pc-prop-chiffre-nat">{x.nature}</div>}
          </li>))}
      </ul>
      <p className="pc-prop-mention">{MENTION_ESTIMATIONS}</p>
    </div>
  );
}

/** Galerie des photos présentables d'une proposition (liens temporaires ; jamais un chemin). */
export function PhotosProposition({ envoiId, lecture, initial = undefined }) {
  const [reponse, setReponse] = useState(initial);
  useEffect(() => {
    let actif = true;
    if (initial !== undefined) return undefined; // état fourni (contrôle de rendu) : rien à charger
    if (!lecture || typeof lecture.photos !== "function") { setReponse({ indisponible: true }); return undefined; }
    setReponse(undefined);
    lecture.photos(envoiId).then((r) => { if (actif) setReponse(r); }, () => { if (actif) setReponse({ error: { message: "lecture" } }); });
    return () => { actif = false; };
  }, [envoiId, lecture, initial]);
  const e = etatPhotos(reponse);
  return (
    <div className="pc-prop-bloc" data-photos={e.etat}>
      <p className="pc-prop-lib">{TEXTES_PHOTOS.titre}</p>
      {e.etat === "erreur" && <Erreur>{e.texte}</Erreur>}
      {e.etat !== "erreur" && e.etat !== "pret" && <Info>{e.texte}</Info>}
      {e.etat === "pret" && (
        <ul className="pc-galerie" aria-label={TEXTES_PHOTOS.titre}>
          {e.photos.map((x, i) => <li key={i}><img src={x.url} alt={`${TEXTES_PHOTOS.alt} ${i + 1}`} loading="lazy" /></li>)}
        </ul>)}
    </div>
  );
}

/**
 * Bouton « Voir le mémorandum » : le mémorandum FIGÉ de la version validée envoyée, mis en page par le module du
 * bureau (option client). Lecture seule, identique dans l'aperçu. Absent : « mémorandum non disponible ».
 */
export function MemorandumProposition({ envoiId, section, proposition, lecture }) {
  const [ouvert, setOuvert] = useState(false);
  const [html, setHtml] = useState(null);
  const [panne, setPanne] = useState(false);
  const e = etatMemorandum(section, envoiId);
  const indisponible = e.etat === "disponible" && (!lecture || typeof lecture.memorandum !== "function");
  async function ouvrir() {
    setOuvert(true); setPanne(false);
    if (html) return;
    try {
      const photos = typeof lecture.photos === "function" ? etatPhotos(await lecture.photos(envoiId).catch(() => null)).photos : [];
      const m = donneesMemorandumClient({ proposition, ligne: e.ligne, photos });
      setHtml(await lecture.memorandum(m, { adresse: adresseMemorandum(proposition) }));
    } catch { setPanne(true); }
  }
  let cadre = null;
  const imprimer = () => { try { cadre?.contentWindow?.print(); } catch { /* impression indisponible */ } };
  return (
    <div className="pc-prop-bloc" data-memorandum={indisponible ? "indisponible" : e.etat}>
      {e.etat === "erreur" && <Erreur>{e.texte}</Erreur>}
      {(e.etat === "chargement" || e.etat === "indisponible") && <Info>{e.texte}</Info>}
      {indisponible && <Info>{TEXTES_MEMORANDUM.indisponible}</Info>}
      {e.etat === "disponible" && !indisponible && <button type="button" className="pc-btn" onClick={ouvrir}>{TEXTES_MEMORANDUM.bouton}</button>}
      {ouvert && (
        <div className="pc-memo-voile" role="dialog" aria-modal="true" aria-label={TEXTES_MEMORANDUM.titre}>
          <div className="pc-memo-barre">
            {html && <button type="button" className="pc-btn" onClick={imprimer}>{TEXTES_MEMORANDUM.imprimer}</button>}
            <button type="button" className="pc-btn" onClick={() => setOuvert(false)}>{TEXTES_MEMORANDUM.fermer}</button>
          </div>
          {panne && <div className="pc-carte"><Erreur>{TEXTES_MEMORANDUM.erreur}</Erreur></div>}
          {!panne && !html && <div className="pc-carte"><Info>{TEXTES_MEMORANDUM.chargement}</Info></div>}
          {!panne && html && <iframe ref={(n) => { cadre = n; }} className="pc-memo-cadre" title={TEXTES_MEMORANDUM.titre} srcDoc={html} />}
        </div>)}
    </div>
  );
}

/** Photos + mémorandum, chargés seulement quand le client déplie le détail. */
function DetailProposition({ envoiId, ouvert, memorandums, proposition, lecture }) {
  if (!ouvert) return null;
  return (
    <>
      <PhotosProposition envoiId={envoiId} lecture={lecture} />
      <MemorandumProposition envoiId={envoiId} section={memorandums} proposition={proposition} lecture={lecture} />
    </>
  );
}

/**
 * Carte « Vos propositions d'investissement » (tâche 9) : les opportunités VALIDÉES que le conseiller a envoyées
 * au client (vue portail_propositions), en LECTURE SEULE, identique pour le client et dans l'aperçu du bureau.
 * Chiffres repris tels que figés à la validation, toujours avec « Estimations prévisionnelles, non garanties ».
 * Adresse exacte seulement quand la base la donne (mission signée), sinon la ville.
 * Le détail se déplie (élément details) ; il montre les photos présentables et le bouton « Voir le mémorandum »
 * (tâche 9b), chargés à l'ouverture. Une erreur de lecture est annoncée comme telle.
 * Sous chaque proposition, le bloc « Votre réponse » (tâche 10) : trois boutons puis une confirmation pour le client ;
 * l'état seul (sans bouton) dans l'aperçu admin.
 */
function CartePropositions({ section, aujourdhui, memorandums, lecture, lectureSeule = false, onRepondre, conseiller, repere, nouveautes = null }) {
  const r = propositionsRecues(section, aujourdhui, repere);
  const [ouverts, setOuverts] = useState({});
  const memos = sectionMemorandums(memorandums);
  const brute = (id) => (Array.isArray(section?.lignes) ? section.lignes.find((l) => l && l.id === id) : null) || {};
  return (
    <section className="pc-carte" id="pc-propositions" data-propositions={r.etat}>
      <h2 className="pc-h2">{TEXTES_PROPOSITIONS.titre}{nouveautes?.rubriques.propositions && <Nouveau />}</h2>
      {r.etat === "erreur" && <Erreur>{r.texte}</Erreur>}
      {(r.etat === "chargement" || r.etat === "vide") && <Info>{r.texte}</Info>}
      {r.etat === "pret" && (
        <>
          <p className="pc-info" style={{ margin: "0 0 12px" }}>{TEXTES_PROPOSITIONS.intro}</p>
          <ul className="pc-props" aria-label={TEXTES_PROPOSITIONS.titre}>
            {r.propositions.map((p) => (
              <li key={p.id} className="pc-prop" data-echue={p.validite && p.validite.depassee ? "oui" : "non"}>
                <h3 className="pc-prop-titre">{p.titre}{elementNouveau(nouveautes, "propositions", p.id) && <Nouveau />}</h3>
                {p.accroche && <p className="pc-prop-accroche">{p.accroche}</p>}
                {p.lieu && <p className="pc-prop-lieu">{p.lieu.libelle} : {p.lieu.texte}</p>}
                <div className="pc-meta" style={{ marginTop: 4 }}>
                  {[p.recueLe && `Reçue le ${dateFr(p.recueLe)}`, p.validite && p.validite.texte].filter(Boolean).join(" · ")}
                </div>
                <details onToggle={(ev) => { const o = ev.currentTarget.open; setOuverts((x) => ({ ...x, [p.id]: o })); }}>
                  <summary>{TEXTES_PROPOSITIONS.detail}</summary>
                  <DetailProposition envoiId={p.id} ouvert={!!ouverts[p.id]} memorandums={memos} proposition={brute(p.id)} lecture={lecture} />
                  {p.description && <p className="pc-prop-texte">{p.description}</p>}
                  <ChiffresProposition titre={TEXTES_PROPOSITIONS.chiffres} lignes={p.chiffres} />
                  <ChiffresProposition titre={TEXTES_PROPOSITIONS.financement} lignes={p.financement} />
                  <ChiffresProposition titre={TEXTES_PROPOSITIONS.logements} lignes={p.logements} />
                  {p.pointsForts.length > 0 && (
                    <div className="pc-prop-bloc"><p className="pc-prop-lib">{TEXTES_PROPOSITIONS.pointsForts}</p>
                      <ul className="pc-prop-liste">{p.pointsForts.map((x, i) => <li key={i}>{x}</li>)}</ul></div>)}
                  {p.risques.length > 0 && (
                    <div className="pc-prop-bloc"><p className="pc-prop-lib">{TEXTES_PROPOSITIONS.risques}</p>
                      <ul className="pc-prop-liste">{p.risques.map((x, i) => <li key={i}>{x}</li>)}</ul></div>)}
                  <div className="pc-prop-mentions">{p.mentions.map((m, i) => <p key={i} style={{ margin: "4px 0" }}>{m}</p>)}</div>
                  <p className="pc-info" style={{ margin: "10px 0 0" }}>{TEXTES_PROPOSITIONS.questions}</p>
                </details>
                {/* Réponse du client (tâche 10) : état lu dans la base ; boutons seulement pour le client, jamais dans l'aperçu. */}
                {/* Tâche 11 : après « Intéressé », lien de réservation de la carte « Votre conseiller » (même section). */}
                <ReponseProposition ligne={brute(p.id)} lectureSeule={lectureSeule} onRepondre={lectureSeule ? undefined : onRepondre} conseiller={conseiller} />
              </li>))}
          </ul>
        </>
      )}
    </section>
  );
}

/**
 * Rubrique « Vos informations » (tâche 4a du lancement, I2) : une phrase qui suit l'étape et le haut de page
 * (presentationInfos() dans ouEnEst.mjs) — mise en avant quand « Nous avons besoin de vous » le demande,
 * présentée comme facultative sinon. Erreur et chargement restent visibles sans rien déplier. Même rendu dans
 * l'aperçu (lecture seule : champs désactivés, aucun envoi).
 * Tâche 4i (décision de Matthieu) : formulaire OUVERT d'office pendant la collecte (cas « attendu »), replié sinon
 * (infosOuvertes()). Le choix ouvert / replié est gardé par EspaceClientEcran (`choix`), pas par cette carte : il
 * survit au passage une / deux colonnes (4g) et au déplacement de la rubrique dans la page. Le défaut est figé au
 * premier affichage du formulaire : la rubrique ne se rouvre ni ne se referme jamais toute seule pendant que le
 * client lit. Replier ne perd rien : le formulaire reste monté, seulement masqué.
 */
function CarteInfos({ infos, blocs, lectureSeule, actions, choix = null, setChoix }) {
  const p = presentationInfos({ infos, blocs });
  const avecFormulaire = p.etat === "attendu" || p.etat === "facultatif";
  const ouvert = infosOuvertes(choix, p);
  useEffect(() => { if (avecFormulaire && choix === null && setChoix) setChoix(ouvert); }, [avecFormulaire, choix, ouvert, setChoix]);
  const basculer = (ev) => { const o = ev.currentTarget.open; if (o !== ouvert && setChoix) setChoix(o); };
  return (
    <section className="pc-carte" id="pc-infos" data-infos={p.etat}>
      <h2 className="pc-h2">Vos informations</h2>
      {p.etat === "erreur" && <Erreur>{p.texte}</Erreur>}
      {p.etat === "chargement" && <Info>{p.texte}</Info>}
      {avecFormulaire && (
        <>
          <p className="pc-infos-texte" data-attendu={p.etat === "attendu" ? "oui" : "non"}>{p.texte}</p>
          {!ouvert && <div className="pc-meta">{p.progression}</div>}
          <details className="pc-depliable" data-depliable="" open={ouvert} onToggle={basculer}>
            <summary className={`pc-btn${p.etat === "attendu" ? " pc-btn-or" : ""}`}>{ouvert ? TEXTES_INFOS.replier : p.bouton}</summary>
            <MonDossierEcran {...infos} lectureSeule={lectureSeule}
              onEnregistrer={actions.enregistrerReponse} onMajTelephone={actions.majTelephone} onRecharger={actions.rechargerInfos} />
          </details>
        </>)}
    </section>
  );
}

/**
 * B. « À faire de votre côté » (tâche 4l) : tout ce qui attend le client, chaque ligne avec un bouton vers l'endroit
 * voulu (aucune écriture : simple navigation dans la page, identique dans l'aperçu). Rien : une ligne compacte.
 * On ne sait pas (lecture impossible, vérification en cours) : le texte d'incertitude, jamais « rien à faire ».
 */
function AFaire({ r }) {
  if (r.etat === "aucun") return null;
  if (r.etat === "rien") return <p className="pc-afaire-rien" id="pc-a-faire" data-a-faire="rien">{r.texte}</p>;
  return (
    <section className="pc-carte pc-afaire" id="pc-a-faire" data-a-faire={r.etat}>
      <h2 className="pc-h2">{TH.aFaireTitre}</h2>
      {r.etat === "inconnu" && <Erreur>{r.texte}</Erreur>}
      {r.etat === "verification" && <Info>{r.texte}</Info>}
      {r.etat === "a_faire" && (
        <ul className="pc-afaire-liste">
          {r.lignes.map((x) => (
            <li key={x.cle} className="pc-afaire-ligne" data-besoin={x.cle}>
              <span className="pc-afaire-texte">{x.texte}</span>
              {x.ancre && <LienRubrique ancre={x.ancre} or>{x.lien}</LienRubrique>}
            </li>))}
        </ul>)}
      {r.etat === "a_faire" && r.note && (
        <div className="pc-afaire-note">{r.note.etat === "inconnu" ? <Erreur>{r.note.texte}</Erreur> : <Info>{r.note.texte}</Info>}</div>)}
    </section>
  );
}

/**
 * C. « Votre avancement » (tâche 4l) : frise, « En ce moment », « Prochaine étape » (mêmes blocs que le haut de page),
 * puis, repliés derrière « Voir toutes les étapes », le dossier (référence, ouverture, lettre de mission) et la liste
 * de ses étapes, avec les repères de la frise (ex-rubrique « Votre projet »). Une erreur de lecture du dossier ou des
 * étapes reste affichée, avec son message.
 */
function CarteAvancement({ blocs, frises, dossiers, etapes, reperes, nouveautes = null }) {
  const lignes = dossiers.etat === "ok" ? dossiers.lignes : [];
  return (
    <section className="pc-carte" id="pc-ou-en-est">
      <h2 className="pc-h2">{TH.avancementTitre}</h2>
      {blocs.map((b, i) => <BlocOuEnEst key={b.dossierId || i} b={b} plusieurs={blocs.length > 1} frise={b.dossierId ? frises[b.dossierId] : null} />)}
      {dossiers.etat === "erreur" && <Erreur>Impossible d'afficher votre projet pour le moment. Réessayez dans quelques instants ou contactez votre conseiller.</Erreur>}
      {lignes.map((d) => {
        const nouveau = (nouveautes?.elements.projet || []).some((id) => reperes(d.id).some((e) => String(e.id) === id));
        return (
          <details key={d.id} className="pc-avancement-etapes" id={lignes.length > 1 ? `pc-projet-${d.id}` : "pc-projet"} data-projet={d.id}>
            <summary><span><span className="pc-deplier">{TH.toutesEtapes}</span><span className="pc-replier">{TH.replierEtapes}</span>{nouveau && <Nouveau />}</span></summary>
            <div className="pc-meta" style={{ margin: "4px 0 12px" }}>
              {[d.libelle || "Votre accompagnement Profero Invest", d.reference && `Référence ${d.reference}`, d.date_ouverture && `Ouvert le ${dateFr(d.date_ouverture)}`,
                LETTRE[d.lettre_mission_statut] && `Lettre de mission : ${LETTRE[d.lettre_mission_statut].toLowerCase()}${d.lettre_mission_signee_le && d.lettre_mission_statut === "signee" ? ` le ${dateFr(d.lettre_mission_signee_le)}` : ""}`]
                .filter(Boolean).join(" · ")}
            </div>
            {etapes.etat === "erreur"
              ? <Erreur>Impossible d'afficher les étapes de votre projet pour le moment.</Erreur>
              : <ol className="pc-etapes" aria-label="Étapes de votre accompagnement">{reperes(d.id).map((e) => (
                  // Tâche 4c : mêmes repères que la frise (numéro de l'étape comptée, coche or si terminée, étape actuelle encadrée).
                  <li key={e.id} className="pc-etape" data-marque={e.marque} aria-current={e.marque === "actuelle" ? "step" : undefined}>
                    <span className="pc-etape-gauche">
                      <span className="pc-etape-num" aria-hidden="true">{e.marque === "fait" ? "✓" : e.numero ?? "–"}</span>
                      <span style={{ minWidth: 0 }}>
                        {e.marque === "actuelle" && <span className="pc-etape-actuelle">{TEXTES_FRISE.actuelle}</span>}
                        <span className="pc-etape-titre">{e.titre}{elementNouveau(nouveautes, "projet", e.id) && <Nouveau />}</span>
                      </span>
                    </span>
                    <Pastille ton={e.ton}>{e.statut}</Pastille>
                  </li>))}</ol>}
          </details>);
      })}
    </section>
  );
}

/**
 * H. « Bientôt dans votre espace » (tâche 4b, repliée en dernier depuis la tâche 4l) : titre et phrase d'intro, puis
 * une ligne courte par rubrique VIDE derrière « Voir les N rubriques à venir ». Jamais une erreur ni un chargement
 * (rubriquesEspace() les laisse à leur place). « Documents à nous transmettre » garde, pour le client seulement,
 * l'envoi d'un document sur sa propre initiative (replié) ; dans l'aperçu en lecture seule, la ligne seule.
 */
function Bientot({ lignes, pieces, lectureSeule, actions }) {
  if (!lignes.length) return null;
  return (
    <section className="pc-carte" id="pc-bientot" data-bientot={lignes.map((l) => l.cle).join(" ")}>
      <h2 className="pc-h2">{TEXTES_RUBRIQUES.bientotTitre}</h2>
      <p className="pc-bientot-intro">{TEXTES_RUBRIQUES.bientotIntro}</p>
      <details className="pc-bientot-court">
        <summary className="pc-btn pc-btn-clair"><span className="pc-deplier">{TH.bientotVoir(lignes.length)}</span><span className="pc-replier">{TH.bientotMasquer}</span></summary>
        <ul className="pc-bientot" aria-label={TEXTES_RUBRIQUES.bientotTitre}>
          {lignes.map((l) => (
            <li key={l.cle} className="pc-bientot-ligne" id={`pc-${l.cle}`} data-rubrique={l.cle}>
              <div className="pc-bientot-titre">{l.titre}</div>
              <p className="pc-bientot-texte">{l.texte}</p>
              {l.cle === "pieces" && !lectureSeule && typeof actions.deposer === "function" && (
                <details className="pc-depliable">
                  <summary className="pc-btn">{TEXTES_RUBRIQUES.piecesEnvoyer}</summary>
                  <MesPiecesEcran {...pieces} onDeposer={actions.deposer} onRecharger={actions.rechargerPieces} />
                </details>)}
            </li>))}
        </ul>
      </details>
    </section>
  );
}

/**
 * Bouton fixe « Contacter <prénom> » en bas de l'écran du téléphone (tâche 4l, validé par Matthieu le 17/12/2026).
 * Il ouvre une feuille : Prendre rendez-vous, Appeler, WhatsApp, Écrire, Fermer (mêmes boutons que la carte du
 * conseiller). Rendu seulement quand un conseiller est affiché avec au moins un moyen de contact (jamais un bouton
 * mort), jamais en lecture seule ni sur ordinateur (choix de l'écran ; caché aussi au-delà de 600 px par la feuille
 * de style). Il se masque pendant une saisie (le clavier du téléphone ne doit rien cacher du champ).
 * Accessibilité : fenêtre de dialogue (role="dialog", aria-modal, titre), le focus va au premier choix à
 * l'ouverture, reste dans la feuille (Tab), Échap ferme et le focus revient au bouton.
 */
function ContactFixe({ section, ecrire }) {
  const [ouvert, setOuvert] = useState(false);
  const [saisie, setSaisie] = useState(false);
  const refBouton = useRef(null);
  const refFeuille = useRef(null);
  const c = carteConseiller(section);
  const brut = Array.isArray(section?.lignes) ? section.lignes[0] : null;
  const texte = TH.contacter(prenomConseiller(brut?.nom_complet));
  const titreId = "pc-fixe-titre";
  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    const suivre = () => { const a = document.activeElement; setSaisie(!!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
    document.addEventListener("focusin", suivre);
    document.addEventListener("focusout", suivre);
    return () => { document.removeEventListener("focusin", suivre); document.removeEventListener("focusout", suivre); };
  }, []);
  useEffect(() => {
    if (!ouvert) return undefined;
    const feuille = refFeuille.current;
    const elements = () => (feuille ? [...feuille.querySelectorAll("a[href],button:not([disabled])")] : []);
    elements()[0]?.focus();
    const clavier = (ev) => {
      if (ev.key === "Escape") { ev.preventDefault(); setOuvert(false); return; }
      if (ev.key !== "Tab") return;
      const l = elements();
      if (!l.length) return;
      const premier = l[0], dernier = l[l.length - 1];
      if (ev.shiftKey && document.activeElement === premier) { ev.preventDefault(); dernier.focus(); }
      else if (!ev.shiftKey && document.activeElement === dernier) { ev.preventDefault(); premier.focus(); }
    };
    document.addEventListener("keydown", clavier);
    return () => { document.removeEventListener("keydown", clavier); refBouton.current?.focus({ preventScroll: true }); };
  }, [ouvert]);
  if (c.etat !== "pret" || !(c.rdv || c.telephone || c.whatsapp || ecrire)) return null;
  return (
    <>
      {!saisie && (
        <div className="pc-fixe" data-contact-fixe="">
          <button type="button" ref={refBouton} className="pc-btn pc-btn-or pc-fixe-bouton" aria-haspopup="dialog" onClick={() => setOuvert(true)}>{texte}</button>
        </div>)}
      {ouvert && (
        <div className="pc-fixe-voile" onClick={(ev) => { if (ev.target === ev.currentTarget) setOuvert(false); }}>
          <div className="pc-fixe-feuille" role="dialog" aria-modal="true" aria-labelledby={titreId} ref={refFeuille}>
            <div className="pc-cons pc-cons-compact">
              <Portrait photo={c.photo} nom={c.nom} initiales={c.initiales} />
              <div style={{ minWidth: 0 }}>
                <h2 className="pc-fixe-titre" id={titreId}>{texte}</h2>
                <div className="pc-cons-role">{c.nom === TEXTES_CONSEILLER.role ? TEXTES_CONSEILLER.role : `${c.nom} · ${TEXTES_CONSEILLER.role}`}</div>
                {c.telephone && <div className="pc-cons-tel">{c.telephone.texte}</div>}
              </div>
            </div>
            <BoutonsContact c={c} ecrire={ecrire} onChoix={() => setOuvert(false)} />
            {c.rdv && <p className="pc-info" style={{ margin: "10px 0 0", fontSize: 14 }}>{TEXTES_CONSEILLER.rdv}</p>}
            <button type="button" className="pc-btn pc-btn-clair pc-fixe-fermer" onClick={() => setOuvert(false)}>{TH.fermer}</button>
          </div>
        </div>)}
    </>
  );
}

/** Phrase d'accueil : « Votre projet avance » seulement quand un projet est réellement affiché. */
function introAccueil(dossiers) {
  if (dossiers.etat === "ok") return "Votre projet avance : retrouvez ici chaque étape de votre accompagnement, vos documents et ce que votre conseiller attend de vous.";
  if (dossiers.etat === "vide") return "Bienvenue dans votre espace. Vous y suivrez pas à pas l'avancement de votre projet avec votre conseiller.";
  return "Bienvenue dans votre espace client Profero Invest.";
}

/**
 * Contenu de l'espace client (sans l'en-tête).
 *
 * @param espace   null pendant le chargement, sinon { client, dossiers, etapes, taches, documents, evenements, conseiller, recherche, biens, propositions,
 *                 memorandums, messages, actualites } où chaque section est le résultat d'etatSection() ({ etat: "ok"|"vide"|"erreur", lignes }).
 *                 `messages` : undefined = chargement, { etat: "indisponible" } = base pas encore à jour.
 *                 `actualites` : résultat de sectionActualites() ; absent ou « masque » (interrupteur fermé) = rien n'est rendu.
 *                 Organisation (tâche 4l du lancement, validée par Matthieu le 17/12/2026) : hierarchieEspace() de
 *                 hierarchieVue.mjs, à partir du classement de rubriquesEspace() (rubriquesVue.mjs).
 * @param infos    « Vos informations » : { etat: "chargement"|"pret"|"erreur", reponses, connu, telephone }.
 * @param pieces   « Documents à nous transmettre » : { etat: "chargement"|"pret"|"erreur", demandees, depots }.
 * @param aujourdhui  date du jour "AAAA-MM-JJ" (sert aux tâches en retard).
 * @param lectureSeule  vrai pour l'aperçu du bureau : aucune action d'écriture n'est affichée ni appelée.
 * @param actions  fonctions de la partie chargement (ignorées en lecture seule) :
 *                 telecharger(doc), enregistrerReponse(section, donnees, soumettre), majTelephone(tel),
 *                 rechargerInfos(), deposer(fichier, pieceCle, libelle), rechargerPieces(), envoyerMessage(texte).
 * @param lecture  lectures sans écriture de la partie chargement (tâche 9b), honorées aussi en lecture seule :
 *                 photos(envoiId) → { data, error } (liens temporaires), memorandum(donnees, { adresse }) → HTML.
 * @param nouveautesDepuis  lancement 4h : date de la visite précédente sur ce téléphone (partie chargement) ; null =
 *                 aucune pastille « Nouveau » (première visite, mémoire indisponible). Ignorée en lecture seule.
 * @param accueilOuvert  tâche 4l : la présentation de première connexion est ouverte (pas de bouton fixe).
 */
export function EspaceClientEcran({ espace, infos, pieces, aujourdhui, lectureSeule = false, actions = {}, lecture = null, largeurForcee, nouveautesDepuis = null, accueilOuvert = false }) {
  const a = lectureSeule ? {} : actions;
  // Lancement 4g : la place disponible est celle du cadre qui contient l'espace (écran du client ou aperçu du bureau).
  const refCadre = useRef(null);
  const refMain = useRef(null);
  // Tâche 4i : « Vos informations » ouverte ou repliée (null = pas encore tranché, voir CarteInfos).
  const [choixInfos, setChoixInfos] = useState(null);
  useMesureAvantAffichage(() => { refCadre.current = refMain.current ? refMain.current.parentElement : null; });
  const large = useDeuxColonnes(refCadre, largeurForcee) && !!espace;
  // Tâche 4l : bouton fixe « Contacter … » sur téléphone seulement, jamais en lecture seule (aperçu du bureau) ni
  // pendant la présentation de première connexion. Le cadre reçoit un espace en bas de page pour qu'il ne cache rien.
  const ecrire = !lectureSeule && !!espace?.messages && !["indisponible", "erreur"].includes(espace.messages.etat);
  const c = espace ? carteConseiller(espace.conseiller) : null;
  const avecFixe = !lectureSeule && !large && !accueilOuvert && c?.etat === "pret" && !!(c.rdv || c.telephone || c.whatsapp || ecrire);
  useEffect(() => {
    const cadre = refCadre.current;
    if (!cadre || !avecFixe) return undefined;
    cadre.classList.add("pc-avec-fixe");
    return () => cadre.classList.remove("pc-avec-fixe");
  }, [avecFixe]);
  if (!espace) return <main className="pc-main" ref={refMain}><div className="pc-carte"><Info>Chargement de votre espace…</Info></div></main>;
  const { dossiers, etapes, taches, documents, evenements } = espace;
  const t = tachesClient(taches.lignes, aujourdhui);
  // conseiller : « Nous avons besoin de vous » renvoie à la carte « Votre conseiller » quand elle en affiche un (tâche 5b).
  const blocs = ouEnEstLeProjet({ dossiers: espace.dossiers, etapes: espace.etapes, taches: espace.taches, pieces, infos, aujourdhui, conseiller: espace.conseiller });
  // Repère d'étape commun : les textes des rubriques vides suivent l'étape affichée en haut de page (tâche 4a, I3).
  const repere = repereParcours(blocs);
  const rienAFaire = texteRienAFaire(blocs);
  const plan = rubriquesEspace({ espace, infos, pieces, aujourdhui, blocs });
  // Frise d'avancement et repères de « Votre projet » (tâche 4c) : mêmes blocs, donc même étape actuelle.
  const parcours = friseEspace({ blocs, etapes });
  // Lancement 4h : pastilles « Nouveau ». Jamais en lecture seule (l'aperçu du bureau ne lit aucune mémoire de visite).
  const nouveautes = nouveautesEspace({ espace, depuis: lectureSeule ? null : nouveautesDepuis });
  const CARTES = {
    conseiller: () => <CarteConseiller section={espace.conseiller} ecrire={ecrire} />,
    recherche: () => <CarteRecherche section={espace.recherche} conseiller={espace.conseiller} repere={repere} />,
    biens: () => <CarteBiens section={espace.biens} repere={repere} nouveautes={nouveautes} />,
    // `lecture` (photos, mémorandum) ne fait que lire : honorée aussi dans l'aperçu en lecture seule.
    propositions: () => <CartePropositions section={espace.propositions} aujourdhui={aujourdhui} memorandums={espace.memorandums} lecture={lecture}
      lectureSeule={lectureSeule} repere={repere} onRepondre={a.repondreProposition} conseiller={espace.conseiller} nouveautes={nouveautes} />,
    // Fil de messages avec le conseiller (tâche 12) : en lecture seule (aperçu admin), le fil sans saisie.
    messages: () => <CarteMessages section={espace.messages} lectureSeule={lectureSeule} onEnvoyer={a.envoyerMessage}
      nouveau={!!nouveautes.rubriques.messages} nouveaux={nouveautes.elements.messages} />,
    taches: () => (
      <Carte titre="Ce qui vous concerne" id="pc-taches">
        {taches.etat === "erreur" ? <Erreur>Impossible d'afficher vos prochaines actions pour le moment.</Erreur>
          : taches.etat === "vide" ? <Info>{rienAFaire}</Info>
          : <>
              {t.aFaire.length === 0 && <Info>{rienAFaire}</Info>}
              {t.aFaire.map((x) => (
                <div className="pc-ligne" key={x.id}>
                  <div style={{ minWidth: 0 }}><div style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{x.titre}</div>{x.etape && <div className="pc-meta">{x.etape}</div>}</div>
                  <div style={{ fontSize: 14, fontWeight: 500, color: x.enRetard ? C.rouge : C.doux }}>{x.echeance ? `${x.enRetard ? "Attendu depuis le " : "Pour le "}${dateFr(x.echeance)}` : "À faire"}</div>
                </div>))}
              {t.terminees.length > 0 && <details className="pc-details" style={{ marginTop: 4 }}><summary>Déjà fait ({t.terminees.length})</summary>
                {t.terminees.map((x) => <div className="pc-ligne" key={x.id}><div style={{ minWidth: 0, overflowWrap: "anywhere" }}>{x.titre}</div><Pastille ton="fait">Terminée</Pastille></div>)}</details>}
            </>}
      </Carte>),
    infos: () => <CarteInfos infos={infos} blocs={blocs} lectureSeule={lectureSeule} actions={a} choix={choixInfos} setChoix={setChoixInfos} />,
    pieces: () => (
      <Carte titre={TEXTES_RUBRIQUES.piecesTitre} id="pc-pieces">
        <MesPiecesEcran {...pieces} lectureSeule={lectureSeule} onDeposer={a.deposer} onRecharger={a.rechargerPieces} />
      </Carte>),
    documents: () => (
      <Carte titre={TEXTES_RUBRIQUES.documentsTitre} id="pc-documents" nouveau={!!nouveautes.rubriques.documents}>
        {documents.etat === "erreur" ? <Erreur>Impossible d'afficher vos documents pour le moment.</Erreur>
          : documents.etat === "vide" ? <Info>{TEXTES_RUBRIQUES.documentsVide}</Info>
          : documents.lignes.map((doc) => <Document key={doc.id} doc={doc} telecharger={a.telecharger} lectureSeule={lectureSeule} nouveau={elementNouveau(nouveautes, "documents", doc.id)} />)}
      </Carte>),
    evenements: () => (
      <Carte titre={TEXTES_RUBRIQUES.evenementsTitre} id="pc-evenements" nouveau={!!nouveautes.rubriques.evenements}>
        {evenements.etat === "erreur" ? <Erreur>Impossible d'afficher les nouvelles de votre dossier pour le moment.</Erreur>
          : evenements.etat === "vide" ? <Info>{TEXTES_RUBRIQUES.evenementsVide}</Info>
          : evenements.lignes.map((e) => <div className="pc-ligne" key={e.id}><div style={{ minWidth: 0, overflowWrap: "anywhere" }}>{e.resume}{elementNouveau(nouveautes, "evenements", e.id) && <Nouveau />}</div><div className="pc-meta" style={{ whiteSpace: "nowrap" }}>{dateFr(e.survenu_le)}</div></div>)}
      </Carte>),
    // Actualités immobilières (tâche 17) : articles validés seulement ; rien du tout tant que l'interrupteur est fermé.
    actualites: () => <CarteActualites section={espace.actualites} nouveau={!!nouveautes.rubriques.actualites} nouveaux={nouveautes.elements.actualites} />,
  };
  const rubrique = (cle) => (CARTES[cle] ? CARTES[cle]() : null);
  const rubriques = (cles) => cles.map((cle) => <React.Fragment key={cle}>{rubrique(cle)}</React.Fragment>);
  // Tâche 4l : organisation validée par Matthieu le 17/12/2026 (hierarchieVue.mjs).
  //   A. en-tête personnalisé et date de mise à jour ; B. « À faire de votre côté » ; C. « Votre avancement »
  //   (étapes repliées), puis les cartes où le client a une action ; D. « Préparé pour vous » ; E. conseiller et
  //   messages ; F. « Vos informations » ; G. actualités courtes ; H. « Bientôt dans votre espace », replié.
  const h = hierarchieEspace(plan);
  const phrase = phraseSituation(blocs);
  const maj = derniereMiseAJour(etapes, blocs);
  const aFaire = aFaireClient({ blocs, propositions: espace.propositions, messages: espace.messages });
  const entete = (
    <section className="pc-hero">
      <p className="pc-surtitre">Votre espace client</p>
      <h1 className="pc-titre">{bonjour(espace.client)}</h1>
      <p className="pc-intro">{phrase || introAccueil(dossiers)}</p>
      {maj && <p className="pc-maj" data-maj="">{maj}</p>}
      <div className="pc-filet" />
    </section>
  );
  const debut = (
    <>
      <AFaire r={aFaire} />
      <CarteAvancement blocs={blocs} frises={parcours.frises} dossiers={dossiers} etapes={etapes} reperes={parcours.reperes} nouveautes={nouveautes} />
      {rubriques(h.actions)}
      {h.prepare.length > 0 && <h2 className="pc-groupe">{TH.prepareTitre}</h2>}
      {rubriques(h.prepare)}
      {rubriques(h.autres)}
    </>
  );
  const actualites = h.actualites ? rubrique("actualites") : null;
  const bientot = <Bientot lignes={plan.bientot} pieces={pieces} lectureSeule={lectureSeule} actions={a} />;
  if (large) {
    // Lancement 4g (C1) : deux colonnes. Le document suit l'ordre visuel (colonne principale, puis colonne
    // latérale) : un lecteur d'écran ou la touche Tab ne sautent jamais d'une colonne à l'autre.
    return (
      <main className="pc-main pc-large" ref={refMain}>
        {entete}
        <div className="pc-colonnes">
          <div className="pc-col pc-col-principale">
            {debut}
            {actualites}
          </div>
          <aside className="pc-col pc-col-laterale" aria-label="Votre conseiller, vos messages et vos informations">
            {rubrique("conseiller")}
            {rubrique("messages")}
            {rubriques(h.infos)}
            {bientot}
          </aside>
        </div>
      </main>
    );
  }
  return (
    <main className="pc-main" ref={refMain}>
      {entete}
      {debut}
      {rubrique("conseiller")}
      {rubrique("messages")}
      {rubriques(h.infos)}
      {actualites}
      {bientot}
      {avecFixe && <ContactFixe section={espace.conseiller} ecrire={ecrire} />}
    </main>
  );
}

/**
 * Écran complet de l'espace client (en-tête + contenu), tel que le client le voit.
 * Mêmes paramètres qu'EspaceClientEcran ; `actions.deconnexion` affiche « Se déconnecter » (jamais en lecture seule).
 * Lancement 4f : `accueil` = { ouvert, appareil, pleinEcran } ouvre la première connexion guidée ;
 * `actions.revoirAccueil` ajoute « Revoir la présentation » en bas de page ; `actions.fermerAccueil` la ferme.
 * Rien de tout cela en lecture seule.
 */
export default function EcranPortail(props) {
  const { lectureSeule = false, actions = {}, accueil = null, espace = null } = props;
  // Lancement 4f : l'accueil n'existe que pour le client connecté, une fois son espace chargé.
  const avecAccueil = !lectureSeule && accueil?.ouvert === true && espace !== null;
  return (
    <CadrePortail onDeconnexion={lectureSeule ? undefined : actions.deconnexion} onRevoirAccueil={lectureSeule ? undefined : actions.revoirAccueil} lectureSeule={lectureSeule}>
      <EspaceClientEcran {...props} accueilOuvert={avecAccueil} />
      {avecAccueil && <AccueilEcran espace={espace} appareil={accueil.appareil} pleinEcran={accueil.pleinEcran} onFermer={actions.fermerAccueil} />}
    </CadrePortail>
  );
}
