// src/SousTraitant/CadreSousTraitant.jsx — espace sous-traitant : CADRE (héro + feuille de style).
// (demande de François du 17/12/2026 : « même style que les pages de la partie Rénovation,
// avec le logo du groupe Profero, avec un héro en haut »)
//
// Aucun appel à la base : ce fichier ne fait que l'habillage. Il réutilise le langage visuel
// de la Rénovation au lieu de recopier des valeurs :
//   - le héro est le bandeau commun des pages Rénovation (MobileHero, src/mobileUI.jsx), avec
//     les couleurs de contraste retenues pour ses cases (HERO, src/contrasteHero.mjs) ;
//   - les cartes portent l'ombre commune (CARD_SHADOW) ;
//   - fond de page, bordures, encres et polices : charte Rénovation (charteDocProfero.mjs,
//     mêmes valeurs que l'espace ouvrier) ; jaune Profero pour l'accent et le bouton principal ;
//   - lien bleu : accent du thème clair (THEMES.light) ;
//   - vert / ambre / rouge des messages : couleurs AA des espaces externes (portailCharte.mjs).
// Logo : celui du GROUPE Profero (LOGO_GROUPE_H, public/logos/groupe-profero-h.png).
// Pensé pour le téléphone : une colonne, cibles tactiles de 44 px au moins, aucun débordement.
import React, { useEffect } from "react";
import { ChevronLeft, LogOut } from "lucide-react";
import { MobileHero, CARD_SHADOW, HERO } from "../mobileUI";
import { LOGO_GROUPE_H, THEMES } from "../constants";
import { OR, ENCRE, TEXTE_SECONDAIRE, BORDURE, FOND_DOUX, FOND_PAGE, POLICE_TEXTE, POLICE_TITRE } from "../Renovation/charteDocProfero.mjs";
import { C as ETATS } from "../Portail/portailCharte.mjs";

const BLEU = THEMES.light.accentSub;

export const CSS_ESPACE_SOUS_TRAITANT = `
.st-racine{min-height:100vh;background:${FOND_PAGE};color:${ENCRE};font-family:${POLICE_TEXTE};font-size:16px;-webkit-text-size-adjust:100%;overflow-x:hidden}
.st-racine *,.st-racine *::before,.st-racine *::after{box-sizing:border-box}
.st-racine img{max-width:100%}
.st-main{max-width:640px;margin:0 auto;padding:calc(12px + env(safe-area-inset-top)) 12px calc(32px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:12px}
.st-hero-sous{margin:8px 0 0;color:${HERO.sous};font-size:15px;font-weight:600;line-height:1.35;overflow-wrap:anywhere}
.st-hero-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.st-btn-hero{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:8px 14px;border-radius:13px;background:${HERO.caseFond};border:1px solid ${HERO.caseBordure};color:#fff;font-family:${POLICE_TITRE};font-size:16px;font-weight:700;letter-spacing:.2px;cursor:pointer;flex-shrink:0}
.st-btn-hero:focus-visible{outline:2px solid #fff;outline-offset:2px}
.st-carte{background:#fff;border:1px solid ${BORDURE};border-radius:16px;padding:16px;box-shadow:${CARD_SHADOW};min-width:0}
.st-carte-accent{border-left:3px solid ${OR}}
.st-carte-archive{border-left:3px solid ${BORDURE};opacity:.9}
.st-h2{margin:0 0 10px;font-family:${POLICE_TITRE};font-size:22px;font-weight:800;line-height:1.15;color:${ENCRE};overflow-wrap:anywhere}
.st-h3{margin:12px 4px 0;font-family:${POLICE_TITRE};font-size:14px;font-weight:800;color:${TEXTE_SECONDAIRE};letter-spacing:.8px;text-transform:uppercase}
.st-meta{color:${TEXTE_SECONDAIRE};font-size:15px;line-height:1.45;margin:2px 0}
.st-texte{font-size:16px;line-height:1.5;margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
.st-lien{color:${BLEU};font-weight:700}
.st-valeur{color:${ENCRE};font-weight:800}
.st-a-confirmer{color:${ETATS.ambre};font-weight:800}
.st-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:10px 18px;border-radius:13px;border:none;font-family:${POLICE_TITRE};font-weight:800;font-size:17px;letter-spacing:.2px;line-height:1.2;cursor:pointer;text-align:center;text-decoration:none}
.st-btn-or{background:linear-gradient(135deg,${OR},${OR}cc);color:${ENCRE};box-shadow:0 6px 16px ${OR}55}
.st-btn-clair{background:${HERO.caseFond};border:1px solid ${HERO.caseBordure};color:#fff}
.st-btn-ligne{background:#fff;color:${ENCRE};border:1px solid ${BORDURE}}
.st-btn:disabled{opacity:.6;cursor:default;box-shadow:none}
.st-btn:focus-visible,.st-chantier:focus-visible,.st-plan:focus-visible{outline:2px solid ${BLEU};outline-offset:2px}
.st-chantier{display:block;width:100%;text-align:left;border:none;background:transparent;padding:0;font:inherit;color:inherit;cursor:pointer;min-height:44px}
.st-pastilles{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}
.st-pastille{display:inline-flex;align-items:center;font-size:13px;font-weight:800;line-height:1;white-space:nowrap;padding:6px 11px;border-radius:999px;border:1px solid transparent}
.st-ton-or{color:${ENCRE};background:${OR}33;border-color:${OR}88}
.st-ton-bleu{color:${BLEU};background:${BLEU}1f;border-color:${BLEU}33}
.st-ton-vert{color:${ETATS.vert};background:${ETATS.vert}1a;border-color:${ETATS.vert}33}
.st-ton-neutre{color:${TEXTE_SECONDAIRE};background:${FOND_DOUX};border-color:${BORDURE}}
.st-info{padding:12px 14px;border-radius:12px;background:${FOND_DOUX};color:${ENCRE};font-size:15px;line-height:1.45}
.st-erreur{padding:12px 14px;border-radius:12px;background:${ETATS.rouge}12;border:1px solid ${ETATS.rouge}33;color:${ETATS.rouge};font-size:15px;line-height:1.45;font-weight:600}
.st-ok{padding:10px 12px;border-radius:12px;background:${ETATS.vert}14;border:1px solid ${ETATS.vert}33;color:${ETATS.vert};font-size:15px;font-weight:600}
.st-ouvrage{border-top:1px solid ${BORDURE};padding:14px 0}
.st-ouvrage:first-of-type{border-top:none}
.st-ligne-envoi{border-top:1px solid ${BORDURE};padding:10px 0}
.st-ligne{display:flex;align-items:center;gap:10px}
.st-curseur{flex:1;min-width:0;height:44px;accent-color:${OR}}
.st-pct{width:76px;min-height:44px;font:inherit;font-size:16px;text-align:center;border:1px solid ${BORDURE};border-radius:10px;background:#fff;color:${ENCRE}}
.st-plan{display:flex;justify-content:space-between;align-items:center;gap:10px;width:100%;min-height:48px;padding:10px 12px;margin-top:8px;border:1px solid ${BORDURE};border-radius:12px;background:${FOND_PAGE};color:${ENCRE};font:inherit;font-size:16px;cursor:pointer;text-align:left}
.st-input{width:100%;min-height:48px;padding:10px 12px;font:inherit;font-size:16px;border:1px solid ${BORDURE};border-radius:12px;background:#fff;color:${ENCRE}}
.st-input:focus,.st-pct:focus{outline:none;border-color:${BLEU};box-shadow:0 0 0 3px ${BLEU}26}
.st-libelle{display:block;font-weight:700;font-size:15px;margin:0 0 6px;color:${ENCRE}}
.st-retirer-photo{position:absolute;top:0;right:0;width:44px;height:44px;padding:0;border:none;background:transparent;cursor:pointer;display:flex;align-items:flex-start;justify-content:flex-end}
.st-retirer-photo span{display:flex;align-items:center;justify-content:center;width:28px;height:28px;margin:4px;border-radius:14px;background:rgba(0,0,0,.6);color:#fff;font-size:16px}
`;

/**
 * Page de l'espace : héro Rénovation (logo du groupe Profero) puis le contenu en une colonne.
 * @param {{ titre?: string, surtitre?: string, sousTitre?: any, onRetour?: Function|null, onQuitter?: Function|null, children?: any }} p
 */
export function Cadre({ children, titre = "Espace sous-traitant", surtitre = "Profero Rénovation", sousTitre = null, onRetour = null, onQuitter = null }) {
  useEffect(() => {
    // Vue « téléphone » : pas de zoom automatique sur les champs.
    if (!document.querySelector('meta[name="viewport"]')) {
      const m = document.createElement("meta"); m.name = "viewport"; m.content = "width=device-width, initial-scale=1"; document.head.appendChild(m);
    }
  }, []);
  const droite = onQuitter ? (
    <button type="button" className="st-btn-hero" onClick={onQuitter}><LogOut size={15} aria-hidden="true" />Quitter</button>
  ) : null;
  return (
    <div className="st-racine">
      <style>{CSS_ESPACE_SOUS_TRAITANT}</style>
      <main className="st-main">
        <header className="st-hero" data-hero="espace-sous-traitant">
          <MobileHero accent={OR} logo={LOGO_GROUPE_H} right={droite} title={<h1 style={{ margin: 0, font: "inherit", overflowWrap: "anywhere" }}>{titre}</h1>}
            eyebrow={<span style={{ textTransform: "none" }}>{surtitre}</span>}>
            {sousTitre && <p className="st-hero-sous">{sousTitre}</p>}
            {onRetour && (
              <div className="st-hero-actions">
                <button type="button" className="st-btn-hero" onClick={onRetour} aria-label="Retour à mes chantiers"><ChevronLeft size={18} aria-hidden="true" />Mes chantiers</button>
              </div>
            )}
          </MobileHero>
        </header>
        {children}
      </main>
    </div>
  );
}
