// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — formulaire de création / modification d'un niveau (onglet
// « Niveaux », décision de François du 17/12/2026).
//   1. Nom du niveau (obligatoire) ;
//   2. Étage, choisi dans une liste (sous-sol, rez-de-chaussée, 1er… étage,
//      raccourci « Combles ») — désactivé tant que la base n'a pas la colonne ;
//   3. Hauteur sous plafond : vide = « non mesurée ». Si la visite terrain du
//      bien a MESURÉ la hauteur d'un niveau du même nom, un lien propose de la
//      reprendre ; rien n'est écrit d'office ;
//   4. Altitude Z et épaisseur de plancher dans « Détails (facultatif) », replié.
// Sous la HSP (17/12/2026) : « Hauteurs différentes selon les pièces ? » avec
// un lien vers le bloc « Hauteurs par pièce » (onglet Plan › Contraintes) quand
// le niveau existe et a un plan (`onHauteursPieces`).
// Règles de saisie et textes : saisieNiveau.mjs (module pur).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState } from "react";
import { hspVisitePourNiveau, optionsEtage, MSG_ETAGE_EN_ATTENTE } from "../saisieNiveau.js";

export const DETAILS_NIVEAU = "Détails (facultatif)";
export const QUESTION_HAUTEURS = "Hauteurs différentes selon les pièces ?";
export const LIEN_HAUTEURS = "Réglez-les dans l'onglet Plan";
export const SANS_PLAN_HAUTEURS = "Réglez-les dans l'onglet Plan › Contraintes, une fois le relevé du niveau importé.";
const CIBLE = { minHeight: 44 };

export default function FormNiveau({ s, T, acc, initial, enCours, erreurs, onAnnuler, onValider, libelleBouton,
  etageDisponible = true, autresEtages = [], niveauxVisite = [], onHauteursPieces = null }) {
  const [f, setF] = useState(initial);
  const maj = (cle) => (e) => { const v = e.target.value; setF((x) => ({ ...x, [cle]: v })); };
  const champ = (cle, label, aide) => (
    <div><label style={s.label}>{label}</label>
      <input value={f[cle]} disabled={enCours} style={{ ...s.input, ...CIBLE }} placeholder={aide} inputMode={cle === "libelle" ? "text" : "decimal"}
        onChange={maj(cle)} data-plan-v2-champ-niveau={cle}/></div>
  );
  const modifie = Object.keys(initial).some((k) => String(f[k] ?? "") !== String(initial[k] ?? ""));
  const versHauteurs = () => { if (!modifie || window.confirm("Quitter le formulaire sans enregistrer vos modifications ?")) onHauteursPieces(); };
  const reprise = String(f.hsp || "").trim() === "" ? hspVisitePourNiveau(niveauxVisite, f.libelle) : null;
  return (
    <div style={{ padding: "12px 16px", borderRadius: 14, border: `1px solid ${acc.border}`, background: acc.bg10, margin: "8px 0" }} data-plan-v2-form-niveau="">
      <div style={s.grille}>
        {champ("libelle", "Nom du niveau *", "ex. Rez-de-chaussée, Combles")}
        <div><label style={s.label}>Étage</label>
          <select value={etageDisponible ? f.etage : ""} disabled={enCours || !etageDisponible} onChange={maj("etage")}
            style={{ ...s.input, ...CIBLE }} data-plan-v2-champ-niveau="etage">
            {optionsEtage(autresEtages).map((o) => <option key={o.valeur} value={o.valeur}>{o.libelle}</option>)}
          </select>
          {!etageDisponible && <div style={{ ...s.inconnu, fontSize: 12, marginTop: 4 }} data-plan-v2-etage-attente="">Étage : {MSG_ETAGE_EN_ATTENTE}</div>}
        </div>
        <div>
          {champ("hsp", "Hauteur sous plafond (m)", "vide = non mesurée")}
          {reprise && (
            <button type="button" onClick={() => setF((x) => ({ ...x, hsp: reprise.saisie }))} disabled={enCours}
              style={{ ...s.lien, ...CIBLE, fontSize: 13, textAlign: "left" }} data-plan-v2-reprendre-hsp="">{reprise.texte}</button>
          )}
          <div style={{ fontSize: 12, color: T.textSub, marginTop: 4 }} data-plan-v2-hauteurs-pieces-lien={onHauteursPieces ? "lien" : "texte"}>
            {QUESTION_HAUTEURS}{" "}
            {onHauteursPieces ? (
              <button type="button" onClick={versHauteurs} disabled={enCours} style={{ ...s.lien, ...CIBLE, fontSize: 12, textAlign: "left" }}>{LIEN_HAUTEURS}</button>
            ) : SANS_PLAN_HAUTEURS}
          </div>
        </div>
      </div>
      <details open={Boolean(initial.altitude || initial.epaisseur)} style={{ marginTop: 8 }} data-plan-v2-details-niveau="">
        <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 700, color: T.textSub, ...CIBLE, display: "flex", alignItems: "center" }}>{DETAILS_NIVEAU}</summary>
        <div style={{ ...s.grille, marginTop: 8 }}>
          {champ("altitude", "Altitude Z (m)", "vide = inconnue")}
          {champ("epaisseur", "Épaisseur plancher (m)", "vide = inconnue")}
        </div>
      </details>
      {erreurs.length > 0 && <div style={{ ...s.erreur, marginTop: 8 }}>{erreurs.map((m, i) => <div key={i}>{m}</div>)}</div>}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
        <button onClick={onAnnuler} disabled={enCours} style={{ ...s.bouton(!enCours), ...CIBLE }}>Annuler</button>
        <button onClick={() => onValider(f)} disabled={enCours} style={{ ...s.boutonPrincipal(!enCours), ...CIBLE }}>{enCours ? "Enregistrement…" : libelleBouton}</button>
      </div>
    </div>
  );
}
