// ─────────────────────────────────────────────────────────────────────────────
// BandeauControlesSituation — bandeau « À vérifier avant la réunion » au-dessus
// du tableau d'avancement des situations (projet « Tableau d'avancement des
// situations », tâche 2 ; docs/projets/tableau-avancement-situations.md).
//
// Aucun calcul ici : les alertes et la liste des contrôles viennent de
// controlesSituation.mjs. Chaque alerte est cliquable : elle amène à la ligne
// concernée du tableau (onAllerLigne) ou ouvre la liste des devis concernés
// (onOuvrirListe). Sans alerte, le bandeau dit ce qui a été contrôlé ; un
// contrôle impossible (pas de situation précédente…) reste affiché comme tel.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState } from "react";
import { Icon } from "../ui";
import { AlertTriangle, Info, CheckCircle2, ChevronDown, ChevronRight } from "lucide-react";
import { CONTROLES, NIVEAU_ALERTE } from "./controlesSituation.js";

const ORANGE = "#f5a623";
const BLEU = "#5b9cf6";
const VERT = "#22c55e";

function LigneAlerte({ T, a, onAllerLigne, onOuvrirListe }) {
  const cliquable = (a.cible === "ligne" && a.cle) || a.cible === "devis_non_rattaches" || a.cible === "devis_hors_tableau";
  const info = a.niveau === NIVEAU_ALERTE.INFORMATION;
  const aller = () => {
    if (a.cible === "ligne" && a.cle) onAllerLigne?.(a.cle);
    else if (a.cible) onOuvrirListe?.(a.cible);
  };
  return (
    <li style={{ margin: "3px 0" }}>
      <button type="button" onClick={cliquable ? aller : undefined} disabled={!cliquable}
        title={cliquable ? (a.cible === "ligne" ? "Aller à la ligne du tableau" : "Ouvrir la liste des devis") : "Pas de ligne dans le tableau"}
        style={{ all: "unset", cursor: cliquable ? "pointer" : "default", display: "flex", gap: 6, alignItems: "flex-start", fontSize: 12.5, lineHeight: 1.4, color: T.text }}>
        <span style={{ flex: "0 0 auto", marginTop: 1, color: info ? BLEU : ORANGE }}><Icon as={info ? Info : AlertTriangle} size={13} /></span>
        <span style={{ textDecoration: cliquable ? "underline dotted" : "none", textUnderlineOffset: 3 }}>
          {info && <strong style={{ color: BLEU, fontWeight: 700 }}>Information — </strong>}{a.message}
        </span>
      </button>
    </li>
  );
}

export default function BandeauControlesSituation({ T, controles, onAllerLigne, onOuvrirListe }) {
  const [ouvert, setOuvert] = useState(true);
  const [ouverts, setOuverts] = useState({});
  if (!controles) return null;
  const { alertes, nbAVerifier, nbInformation, mentions } = controles;
  const aucune = alertes.length === 0;
  const couleur = nbAVerifier > 0 ? ORANGE : aucune ? VERT : BLEU;
  const parType = CONTROLES.map((c) => ({ ...c, ...controles.controles.find((x) => x.type === c.type), alertes: alertes.filter((a) => a.type === c.type) }));
  const autres = alertes.filter((a) => !CONTROLES.some((c) => c.type === a.type));

  return (
    <div style={{ marginBottom: 16, background: T.surface, border: `1px solid ${couleur}66`, borderLeft: `4px solid ${couleur}`, borderRadius: 12, padding: "10px 14px" }}>
      <button type="button" onClick={() => setOuvert((o) => !o)} style={{ all: "unset", cursor: "pointer", display: "flex", alignItems: "center", gap: 8, width: "100%" }}>
        <Icon as={ouvert ? ChevronDown : ChevronRight} size={14} />
        <span style={{ color: couleur, display: "inline-flex" }}><Icon as={aucune ? CheckCircle2 : AlertTriangle} size={15} /></span>
        <span style={{ fontSize: 14, fontWeight: 900, color: T.text }}>À vérifier avant la réunion</span>
        <span style={{ fontSize: 12.5, color: T.textSub }}>
          {aucune ? "aucune alerte" : [
            nbAVerifier > 0 ? `${nbAVerifier} point${nbAVerifier > 1 ? "s" : ""} à vérifier` : null,
            nbInformation > 0 ? `${nbInformation} information${nbInformation > 1 ? "s" : ""}` : null,
          ].filter(Boolean).join(" · ")}
        </span>
      </button>

      {ouvert && (
        <div style={{ marginTop: 8 }}>
          {aucune && (
            <div style={{ fontSize: 12.5, color: T.text, marginBottom: 6 }}>
              Aucune alerte sur les {controles.nbChantiers} chantiers ({controles.nbLignes} lignes) du tableau au {controles.date.split("-").reverse().join("/")}. Ce qui a été contrôlé :
            </div>
          )}
          {(mentions || []).map((m) => (
            <div key={m} style={{ fontSize: 12, color: T.textSub, fontStyle: "italic", marginBottom: 4 }}>{m}</div>
          ))}
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {parType.map((c) => {
              const deplie = ouverts[c.type] ?? c.alertes.length > 0;
              const etat = c.statut === "impossible" ? `contrôle impossible : ${c.raison}`
                : c.statut === "sans_objet" ? `sans objet : ${c.raison}`
                  : c.alertes.length === 0 ? "rien à signaler" : `${c.alertes.length} alerte${c.alertes.length > 1 ? "s" : ""}`;
              const nc = c.nonControles?.length || 0;
              return (
                <div key={c.type} style={{ borderTop: `1px solid ${T.border}`, paddingTop: 4 }}>
                  <button type="button" onClick={() => setOuverts((o) => ({ ...o, [c.type]: !deplie }))} title={c.regle}
                    style={{ all: "unset", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
                    <Icon as={deplie ? ChevronDown : ChevronRight} size={12} />
                    <span style={{ fontWeight: 800, color: T.text }}>{c.libelle}</span>
                    <span style={{ color: c.statut === "impossible" ? ORANGE : c.alertes.length ? T.text : T.textSub, fontStyle: c.statut === "impossible" ? "italic" : "normal" }}>
                      — {etat}{c.detail ? ` (${c.detail})` : ""}{nc ? ` · ${nc} chantier${nc > 1 ? "s" : ""} non contrôlé${nc > 1 ? "s" : ""}` : ""}
                    </span>
                  </button>
                  {deplie && (
                    <div style={{ paddingLeft: 20 }}>
                      <div style={{ fontSize: 11.5, color: T.textSub, margin: "2px 0" }}>{c.regle}</div>
                      {c.alertes.length > 0 && (
                        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                          {c.alertes.map((a) => <LigneAlerte key={a.id} T={T} a={a} onAllerLigne={onAllerLigne} onOuvrirListe={onOuvrirListe} />)}
                        </ul>
                      )}
                      {nc > 0 && (
                        <div style={{ fontSize: 11.5, color: ORANGE, fontStyle: "italic", margin: "2px 0" }}>
                          Non contrôlé{nc > 1 ? "s" : ""} : {c.nonControles.join(" ; ")}.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {autres.length > 0 && (
              <ul style={{ listStyle: "none", margin: 0, padding: 0, borderTop: `1px solid ${T.border}`, paddingTop: 4 }}>
                {autres.map((a) => <LigneAlerte key={a.id} T={T} a={a} onAllerLigne={onAllerLigne} onOuvrirListe={onOuvrirListe} />)}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
