// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — écran Contraintes : « Que voulez-vous placer ? » (projet
// design, tâche 8). Choix directs en mots de chantier (chute EU/EV, arrivée
// d'eau, entrée, mur porteur…) et liste « Autre… » de tous les types du
// référentiel qui se dessinent ; le choix règle l'outil de dessin tout seul
// (placer.mjs). Un type qui admet plusieurs dessins (ex. Entrée : point ou
// ligne) propose la bascule « Dessin ». Bloc repliable, ouvert par défaut.
// Tâche 10b — téléphone (`etroit`) : seuls les éléments posés en un point et
// « Mur porteur » sont proposés (viseur.mjs) ; pas de bascule « Dessin ».
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState } from "react";
import { CHOIX_PLACER, legendeSymboles } from "../vocabulaire.js";
import { STYLE_CATEGORIE } from "../../contraintes/outilsSaisie.js";
import { BY_TYPE } from "../../regles/catalogue.js";
import { LIBELLE_DESSIN, nomChoix, outilsPourChoix, typesAPlacer } from "./placer.js";
import { CHOIX_TELEPHONE, typesPonctuels } from "./viseur.js";
import { champStyle } from "./uiContraintes.jsx";
import { couleurAffichee, themePlan } from "../couleursPlan.js";

export default function QuePlacer({ T, s, choix, outil, onChoisir, onOutil, onTerminer, desactive = false, etroit = false }) {
  const [ouvert, setOuvert] = useState(true);
  const outils = choix && !etroit ? outilsPourChoix(choix) : [];
  const directs = etroit ? CHOIX_TELEPHONE : CHOIX_PLACER;
  if (!ouvert) {
    return (
      <div style={{ marginBottom: 8 }}>
        <button type="button" data-plan-v2-que-placer-ouvrir="" aria-expanded={false} onClick={() => setOuvert(true)} style={s.bouton()}>Que voulez-vous placer ?</button>
      </div>
    );
  }
  return (
    <div data-plan-v2-que-placer={choix || ""} role="group" aria-label="Que voulez-vous placer ?"
      style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 8, padding: "8px 8px", border: `1px solid ${T.border}`, borderRadius: 10 }}>
      <b style={{ fontSize: 13, marginRight: 4 }}>Que voulez-vous placer ?</b>
      {directs.map((c) => {
        const bouton = (
          <button key={c.cle} type="button" data-plan-v2-placer={c.cle} aria-pressed={choix === c.cle} disabled={desactive}
            onClick={() => onChoisir(choix === c.cle ? null : c.cle)} style={s.choix(choix === c.cle, !desactive)}>{c.libelle}</button>
        );
        // Ligne d'aide sous le bouton (ex. « Passage existant entre pièces » : ce qui existe aujourd'hui, pas le projet).
        return c.aide ? (
          <span key={c.cle} style={{ display: "inline-flex", flexDirection: "column", gap: 2, maxWidth: 240 }}>
            {bouton}<span data-plan-v2-placer-aide={c.cle} style={{ fontSize: 12, color: T.textSub, lineHeight: 1.3 }}>{c.aide}</span>
          </span>
        ) : bouton;
      })}
      <select aria-label="Autre élément à placer" data-plan-v2-placer-autre="" disabled={desactive}
        value={choix && !directs.some((c) => c.cle === choix) ? choix : ""} onChange={(e) => onChoisir(e.target.value || null)}
        style={{ ...champStyle(T), width: "auto", padding: "4px 8px" }}>
        <option value="">Autre…</option>
        {(etroit ? typesPonctuels() : typesAPlacer()).map((g) => (
          <optgroup key={g.categorie} label={g.libelle}>{g.types.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}</optgroup>
        ))}
      </select>
      {outils.length > 1 && (
        <span style={{ display: "inline-flex", gap: 4, alignItems: "center", fontSize: 12 }}>Dessin :
          {outils.map((o) => <button key={o} type="button" data-plan-v2-dessin={o} aria-pressed={outil === o} onClick={() => onOutil(o)} style={s.choix(outil === o, true)}>{LIBELLE_DESSIN[o]}</button>)}
        </span>
      )}
      {choix && <button type="button" onClick={onTerminer} style={s.boutonDiscret} title={`Arrêter de placer : ${nomChoix(choix)}`}>Terminer</button>}
      <button type="button" onClick={() => setOuvert(false)} aria-expanded style={{ ...s.boutonDiscret, marginLeft: "auto" }}>Replier</button>
    </div>
  );
}

/** Légende des abréviations du plan (« EU : Colonne d'évacuation EU/EV »…), pour les seuls éléments dessinés. */
export function LegendeSymboles({ T, contraintes }) {
  const l = legendeSymboles(contraintes);
  if (!l.length) return null;
  // Même couleur que sur le plan (filtre du thème sombre compris : couleurAffichee).
  const couleur = (t) => couleurAffichee((STYLE_CATEGORIE[BY_TYPE[t]?.category] || STYLE_CATEGORIE.GEOMETRY).couleur, themePlan(T));
  return (
    <div data-plan-v2-legende-symboles={l.length} style={{ display: "flex", flexWrap: "wrap", gap: "2px 12px", marginTop: 8, fontSize: 12, color: T.textSub }}>
      <span style={{ fontWeight: 700 }}>Sur le plan :</span>
      {l.map((x) => (
        <span key={x.type}><b style={{ color: couleur(x.type) }}>{x.symbole}</b> {x.libelle} ({x.nombre})</span>
      ))}
      <span><b>?</b> non confirmée · 🔒 verrouillée</span>
    </div>
  );
}
