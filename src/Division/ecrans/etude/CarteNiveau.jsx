// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — carte d'un niveau dans l'onglet « Niveaux » (projet
// design-profero-plan, tâche 5, constats A2 et F2 de l'audit : le tableau des
// niveaux sortait de l'écran sur téléphone).
// Nom du niveau, étage (« étage inconnu » quand vide), hauteurs (« inconnue »,
// hauteur sous plafond « non mesurée » quand vide), état du plan (version et
// statut de la géométrie en pastille), résumé de la version courante, puis UNE
// action principale pleine (44 px) : « Importer le relevé » ou « Ouvrir le
// plan » ; « Modifier » en secondaire. Contenu rangé par etatCarteNiveau
// (carteNiveau.mjs, module pur) : rien n'est recalculé ici.
// ─────────────────────────────────────────────────────────────────────────────
import React from "react";
import { Pencil, Map as IconePlan, Upload } from "lucide-react";
import { Icon } from "../../../ui";
import { Pastille } from "../plan/ValidationGeometrie.jsx";
import { etatCarteNiveau, etageCarte, hauteursNiveau } from "./carteNiveau.js";

export const GRILLE_CARTES = { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 250px), 1fr))", gap: 8, marginTop: 8 };
const GRAND = { minHeight: 44, width: "100%", justifyContent: "center", boxSizing: "border-box" };

export default function CarteNiveau({ T, s, niveau, plans, statuts, lectureSeule = false, actif = false, onOuvrirPlan = null, onModifier = null }) {
  const c = etatCarteNiveau({ niveau, plans, statuts, lectureSeule });
  const a = c.action;
  const etage = etageCarte(niveau);
  return (
    <div data-plan-v2-carte-niveau={niveau.id} data-plan-v2-carte-plan={c.plan.etat}
      style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0, padding: "12px 12px 8px", borderRadius: 12,
        border: `1px solid ${actif ? s.accent.texte : T.border}`, background: T.surface }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div style={{ fontWeight: 800, fontSize: 15, minWidth: 0, overflowWrap: "anywhere" }}>{niveau.libelle}</div>
        {onModifier && (
          <button onClick={onModifier} style={{ ...s.bouton(), minHeight: 44, flexShrink: 0 }} data-plan-v2-modifier-niveau={niveau.id}>
            <Icon as={Pencil} size={13}/> Modifier
          </button>
        )}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", columnGap: 8, rowGap: 2, fontSize: 13 }}>
        <span style={{ color: T.textSub }}>Étage</span>
        <span data-plan-v2-etage={niveau.id} style={etage.inconnu ? s.inconnu : { fontWeight: 700 }}>{etage.valeur}</span>
        {hauteursNiveau(niveau).map((h) => (
          <React.Fragment key={h.cle}>
            <span style={{ color: T.textSub }}>{h.libelle}</span>
            <span data-plan-v2-hauteur={h.cle} style={h.inconnue ? s.inconnu : { fontWeight: 700 }}>{h.valeur}</span>
          </React.Fragment>
        ))}
      </div>
      <div data-plan-v2-plan-niveau={niveau.id} style={{ fontSize: 13, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <span style={c.plan.etat === "present" ? { fontWeight: 700 } : s.inconnu}>{c.plan.texte}</span>
        {c.geometrie?.etat === "statut" && <Pastille statut={c.geometrie.statut} prefixe="Géométrie "/>}
        {c.geometrie?.etat === "inconnu" && <span style={s.inconnu}>géométrie : statut inconnu</span>}
        {c.geometrie?.etat === "lecture" && <span style={s.inconnu}>géométrie : lecture…</span>}
      </div>
      {c.resume && <div style={{ fontSize: 12, color: T.textSub }}>{c.resume}</div>}
      {onOuvrirPlan && (
        <button onClick={() => onOuvrirPlan(niveau)} data-plan-v2-ouvrir-plan={niveau.id} data-plan-v2-action-niveau={a.cle}
          style={{ ...(a.principal ? s.boutonPrincipal() : s.bouton()), ...GRAND, marginTop: "auto" }}>
          <Icon as={a.cle === "importer" ? Upload : IconePlan} size={15}/> {a.libelle}
        </button>
      )}
    </div>
  );
}
