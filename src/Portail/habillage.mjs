// src/Portail/habillage.mjs — habillage visuel de l'espace client : « Clarté Profero » (choix de Matthieu, 16/12/2026).
//
// Module PUR (aucune horloge, aucun effet) : une feuille de style ajoutée APRÈS les styles de mise en page de
// l'espace (CSS_ESPACE, PortailEcran.jsx). Elle ne change que l'apparence (couleurs, graisses, arrondis, ombres,
// espacements), jamais un texte, une rubrique ni une règle d'affichage. Mêmes styles pour le client et pour
// l'aperçu « Voir comme le client » du bureau : toutes les règles visent des classes pc-* (aucune règle globale).
//
// Clarté Profero : la clarté d'une application bancaire moderne (fond lumineux, cartes blanches arrondies,
// ombre douce, frise très lisible) dans les couleurs du Groupe : fond ivoire très pâle, bandeau bleu nuit à
// filet or, or pour l'étape en cours. Couleurs et polices : portailCharte.mjs (seule source). L'or clair
// (C.or) ne sert qu'en aplat ou en trait ; tout petit texte or est écrit en or foncé (C.orTexte).
import { C, POLICE_TITRES as T } from "./portailCharte.mjs";

const OMBRE = "0 1px 2px rgba(7,20,38,.05),0 14px 32px -14px rgba(7,20,38,.16)";
const HALO_OR = "rgba(214,168,76,.32)";
// Encadrés au fond sable (C.creme) qui peuvent contenir des boutons.
const SUR_SABLE = [".pc-rep", ".pc-acc-cons", ".pc-aide", ".pc-oe-suite", ".pc-actu-impact", '.pc-bien[data-statut="ecarte"]', '.pc-prop[data-echue="oui"]'];

export const CSS_HABILLAGE = `
  .pc-racine{font-variant-numeric:lining-nums}
  /* Bandeau bleu nuit fin à filet or (CSS_ESPACE) : la touche Profero, le reste de la page reste lumineux */
  .pc-entete-in{min-height:60px;padding-top:8px;padding-bottom:8px}
  .pc-logo img{height:32px}
  .pc-logo-nom{font-weight:800;font-size:18px;letter-spacing:.18em}
  .pc-logo-sous{font-weight:700;font-size:10px;letter-spacing:.4em;margin-top:4px}
  .pc-etiquette{font-size:12px;font-weight:700;letter-spacing:.1em}
  .pc-main{gap:14px}
  .pc-hero{padding:8px 2px 6px}
  .pc-surtitre{display:inline-block;margin:0 0 12px;font-size:12px;font-weight:800;letter-spacing:.08em;color:${C.orTexte};background:${C.orPale};border-radius:999px;padding:5px 12px}
  .pc-titre{font-weight:800;font-size:clamp(30px,8.6vw,42px);letter-spacing:-.025em;line-height:1.08}
  .pc-intro{line-height:1.55}
  .pc-filet{display:none}
  /* Cartes blanches, grands arrondis, ombre douce */
  .pc-carte{border:1px solid ${C.bord};border-radius:22px;padding:22px 20px;box-shadow:${OMBRE}}
  .pc-h2{font-weight:800;font-size:20px;letter-spacing:-.01em;line-height:1.25;margin-bottom:16px}
  .pc-libelle{font-size:14px;font-weight:700;color:${C.marine};margin-bottom:8px}
  .pc-input{border-radius:14px;border:1px solid ${C.bordChamp};background:${C.champ};min-height:52px}
  .pc-input:focus{outline:none;border-color:${C.marine};background:${C.carte};box-shadow:0 0 0 4px rgba(214,168,76,.25)}
  .pc-mdp-voir{background:transparent;border-left:1px solid ${C.bordChamp};border-radius:0 12px 12px 0;font-weight:700}
  .pc-mdp-voir:hover{color:${C.orTexte}}
  /* Boutons : principal bleu nuit souligné d'or, secondaires sable sans bordure */
  .pc-btn{border-radius:14px;border:1px solid transparent;background:${C.secondaire};font-weight:700;min-height:48px}
  .pc-btn:hover{border-color:transparent;background:${C.secondaireSurvol}}
  .pc-btn-or{background:${C.marine};border-color:${C.marine};color:${C.surMarine};box-shadow:inset 0 -3px 0 ${C.or},0 8px 18px -8px rgba(7,20,38,.55)}
  .pc-btn-or:hover{background:${C.bleu700};border-color:${C.bleu700}}
  .pc-aide,.pc-regles{border-radius:16px;border-left:0}
  /* Sur un encadré sable, un bouton secondaire passe en blanc : sable sur sable, il ne se verrait plus */
  ${SUR_SABLE.map((x) => `${x} .pc-btn:not(.pc-btn-or)`).join(",")}{background:${C.carte};border-color:${C.bord}}
  ${SUR_SABLE.map((x) => `${x} .pc-btn:not(.pc-btn-or):hover`).join(",")}{background:${C.secondaire}}
  .pc-aide-lien{color:${C.marine}}
  /* Petits titres en or foncé (lisible), jamais l'or clair en texte */
  .pc-oe-repere,.pc-rech-lib,.pc-bien-raison-lib,.pc-prop-lib,.pc-acc-etiquette,.pc-actu-meta,.pc-actu-impact-lib,.pc-etape-actuelle{color:${C.orTexte};font-weight:800;letter-spacing:.08em;font-size:12px}
  .pc-prop-mention{color:${C.orTexte}}
  .pc-prop details summary,.pc-actu details summary{color:${C.marine};font-weight:700}
  /* Frise d'avancement : large et contrastée ; bleu nuit = terminée, or = en cours */
  .pc-frise{border-bottom:0;margin:0 0 20px;padding:16px;border-radius:18px;background:${C.creme}}
  .pc-frise-compteur{font-weight:800;font-size:26px;letter-spacing:-.02em;margin-bottom:12px}
  .pc-frise-seg{height:12px;border-radius:999px;background:${C.rail}}
  .pc-frise-seg[data-marque="fait"]{background:${C.marine}}
  .pc-frise-seg[data-marque="en_cours"]{background:${C.or}}
  .pc-frise-seg[data-marque="actuelle"]{height:12px;background:${C.or};box-shadow:0 0 0 3px ${HALO_OR}}
  .pc-frise-seg[data-marque="attente"]{background:repeating-linear-gradient(135deg,${C.or} 0 3px,${C.orHachure} 3px 6px)}
  .pc-frise-legende{margin-top:12px;gap:6px 8px;font-size:13px;font-weight:600;color:${C.marine}}
  .pc-frise-legende li{background:${C.carte};border-radius:999px;padding:4px 10px 4px 8px}
  .pc-frise-legende li::before{border-radius:999px;width:10px;height:10px;background:${C.rail}}
  .pc-frise-legende li[data-marque="fait"]::before{background:${C.marine}}
  .pc-frise-legende li[data-marque="en_cours"]::before{background:${C.or}}
  .pc-frise-legende li[data-marque="attente"]::before{background:repeating-linear-gradient(135deg,${C.or} 0 2px,${C.orHachure} 2px 4px)}
  .pc-oe-etape{font-weight:800;font-size:24px;letter-spacing:-.02em}
  .pc-oe-texte{line-height:1.55}
  .pc-oe-suite{border-radius:16px;padding:14px 16px}
  .pc-oe-suite-titre{font-weight:800}
  .pc-oe-qui{border-radius:16px;border-left:1px solid ${C.bord};box-shadow:inset 4px 0 0 ${C.marine}}
  .pc-oe-qui[data-qui="client"]{border-left-color:${C.bord};box-shadow:inset 4px 0 0 ${C.or};background:${C.orFond}}
  .pc-oe-qui[data-qui="inconnu"]{border-left-color:${C.bord};box-shadow:inset 4px 0 0 ${C.rouge}}
  .pc-oe-qui-titre{font-weight:800}
  /* Étapes du projet : lignes blanches, étape actuelle cerclée d'or */
  .pc-etape{background:${C.carte};border:1px solid ${C.bord};border-radius:14px}
  .pc-etape[data-marque="actuelle"]{background:${C.orFond};box-shadow:none;border:2px solid ${C.or}}
  .pc-etape-num{border:0;background:${C.creme};color:${C.doux}}
  .pc-etape[data-marque="fait"] .pc-etape-num{background:${C.marine};color:${C.surMarine}}
  .pc-etape[data-marque="actuelle"] .pc-etape-num,.pc-etape[data-marque="en_cours"] .pc-etape-num{background:${C.or};border-color:${C.or};color:${C.marine}}
  .pc-etape-titre{font-weight:700;color:${C.marine}}
  /* Conseiller, recherche, biens, propositions */
  .pc-cons-rond{width:68px;height:68px;border:0;box-shadow:0 0 0 3px ${C.carte},0 0 0 5px ${C.or}}
  .pc-cons-nom{font-weight:800;font-size:19px;color:${C.marine}}
  .pc-cons-tel{font-weight:700;color:${C.marine}}
  .pc-cons-actions{gap:8px}
  .pc-rech-item,.pc-prop-chiffre{border-radius:14px}
  .pc-rech-val,.pc-prop-chiffre-val{font-weight:800;font-size:20px;letter-spacing:-.01em}
  .pc-bien,.pc-prop,.pc-actu{border-radius:16px;border-color:${C.bord}}
  .pc-bien-titre,.pc-prop-titre,.pc-actu-titre{font-family:${T};font-weight:800;font-size:18px;letter-spacing:-.01em;color:${C.marine}}
  .pc-pastille{font-weight:700}
  .pc-nouveau{background:${C.or};border-color:${C.or};color:${C.marine}}
  .pc-msg-engagement{background:${C.orPale};border:0;color:${C.orTexte};font-weight:800}
  .pc-msg{border-radius:18px}
  .pc-msg[data-de="client"]{background:${C.marine};color:${C.surMarine};border:0}
  .pc-msg[data-de="client"] .pc-msg-auteur,.pc-msg[data-de="client"] .pc-msg-texte{color:${C.surMarine}}
  .pc-msg[data-de="client"] .pc-msg-date{color:${C.surMarineDoux}}
  .pc-msg[data-de="profero"]{background:${C.creme};border:0}
  .pc-actu-impact,.pc-actu-bandeau,.pc-infos-texte[data-attendu="oui"],.pc-rep{border-radius:14px;background:${C.creme};border-left:0}
  .pc-bientot-titre{font-weight:800}
  .pc-acc{border-radius:24px;border-top:0}
  .pc-acc-titre{font-weight:800;letter-spacing:-.02em}
  .pc-pied-marque{font-weight:600}
  @media (min-width:600px){.pc-carte{padding:26px 28px}.pc-main{padding-top:40px}}
`;
