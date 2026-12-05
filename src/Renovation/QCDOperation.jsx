// ─────────────────────────────────────────────────────────────────────────────
// Voyants QCD de la page Opération (projet refonte-page-operation-fiche-
// chantier, tâche 2). AFFICHAGE SEULEMENT :
//   - chaque logement : le même QCD que sa fiche chantier (qcdLogement) ;
//   - l'opération : le plus mauvais des logements (agregerQCDOperation).
// Couleurs et libellés : qcdAffichage.js, les mêmes que le bandeau QCD de la
// fiche chantier.
// ─────────────────────────────────────────────────────────────────────────────
import React from "react";
import { FONT, RADIUS } from "../constants";
import { Icon } from "../ui";
import { CARD_SHADOW } from "../mobileUI";
import { QCD_COULEURS, qcdStatutLabel } from "./qcdAffichage.js";
import { ShieldCheck, Wallet, Clock, Gauge } from "lucide-react";

const AXES = [
  { id: "qualite", label: "Qualité", lettre: "Q", icon: ShieldCheck },
  { id: "cout", label: "Coût", lettre: "C", icon: Wallet },
  { id: "delai", label: "Délai", lettre: "D", icon: Clock },
];

const MOT_STATUT = { rouge: "Rouge", orange: "Orange", vert: "Vert", gris: "Indéterminé" };

// Libellé d'un voyant d'opération. Gris : « Incomplet » quand une partie des
// logements est connue, le libellé de la fiche quand aucun ne l'est.
function libelleOperation(axeId, resume, nbPris) {
  if (resume.statut !== "gris") return qcdStatutLabel(axeId, { statut: resume.statut });
  if (resume.incomplets.length < nbPris) return "Incomplet";
  return axeId === "qualite" ? qcdStatutLabel("qualite", { statut: "gris" }) : "Indéterminé";
}

/** Libellé du voyant GLOBAL de l'opération : le même dans ce bandeau et dans
 *  le bandeau du haut de la page (tâche 10). Gris : « Incomplet » si une partie
 *  des logements est connue, « Indéterminé » sinon. */
export function libelleGlobalQCDOperation(agregat) {
  if (!agregat || agregat.etat === "aucun") return null;
  const g = agregat.global;
  const nbPris = agregat.pris.length;
  return g.statut === "gris" ? (g.incomplets.length < nbPris ? "Incomplet" : "Indéterminé") : qcdStatutLabel("global", { statut: g.statut });
}

/** Petits voyants Q · C · D d'un logement (statut effectif, forcé compris). */
export function VoyantQCDLogement({ info, T }) {
  const textMuted = T?.textMuted || "#5b6a8a";
  if (!info) return null;
  if (info.exclu) {
    return <span style={{ fontSize: FONT.xs.size, color: textMuted, fontStyle: "italic" }}>QCD non suivi ({info.exclu})</span>;
  }
  if (info.chargement) {
    return <span style={{ fontSize: FONT.xs.size, color: textMuted, fontStyle: "italic" }}>QCD…</span>;
  }
  if (!info.disponible) {
    return (
      <span title={info.raison || ""} style={{ fontSize: FONT.xs.size, color: textMuted, fontWeight: 600, border: `1px dashed ${textMuted}`, borderRadius: RADIUS.pill, padding: "1px 8px" }}>
        QCD indisponible
      </span>
    );
  }
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }} aria-label="Voyants QCD du logement">
      {AXES.map((a) => {
        const st = info.statuts[a.id];
        const c = QCD_COULEURS[st] || QCD_COULEURS.gris;
        const force = !!info.overrides?.[a.id];
        return (
          <span key={a.id}
            title={`${a.label} : ${qcdStatutLabel(a.id, { statut: st, demarrage: info.demarrage?.[a.id] })}${force ? " (forcé à la main)" : ""}`}
            style={{
              width: 17, height: 17, borderRadius: "50%", background: c.color, color: "#fff",
              display: "inline-flex", alignItems: "center", justifyContent: "center",
              fontSize: 9, fontWeight: 800, flexShrink: 0,
              outline: force ? `1.5px dashed ${c.color}` : "none", outlineOffset: 1.5,
            }}>{a.lettre}</span>
        );
      })}
    </span>
  );
}

// Liste de logements cliquables (→ fiche chantier).
function ListeLogements({ liste, onOpenChantier, T }) {
  const text = T?.text || "#f0f0f0";
  return liste.map((l, i) => (
    <React.Fragment key={l.id}>
      {i > 0 && ", "}
      {onOpenChantier ? (
        <span role="button" tabIndex={0} onClick={() => onOpenChantier(l.id)}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpenChantier(l.id); } }}
          title={`Ouvrir la fiche du chantier ${l.nom}`}
          style={{ color: text, fontWeight: 700, textDecoration: "underline", cursor: "pointer" }}>{l.nom}</span>
      ) : <span style={{ fontWeight: 700 }}>{l.nom}</span>}
    </React.Fragment>
  ));
}

// Qui détermine le voyant : « Rouge : X » ; plus les logements indéterminés.
function Determinants({ resume, nbPris, onOpenChantier, T }) {
  const textSub = T?.textSub || "#9aa5c0";
  const textMuted = T?.textMuted || "#5b6a8a";
  const lignes = [];
  if (resume.statut === "vert") {
    lignes.push(<span key="v">{nbPris > 1 ? `Les ${nbPris} logements sont au vert.` : "Le logement est au vert."}</span>);
  } else if (resume.statut !== "gris") {
    lignes.push(<span key="d">{MOT_STATUT[resume.statut]} : <ListeLogements liste={resume.determinants} onOpenChantier={onOpenChantier} T={T}/></span>);
  }
  if (resume.incomplets.length) {
    lignes.push(<span key="g" style={{ color: textMuted }}>Indéterminé : <ListeLogements liste={resume.incomplets} onOpenChantier={onOpenChantier} T={T}/></span>);
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: FONT.xs.size + 1, color: textSub, lineHeight: 1.35 }}>
      {lignes}
    </div>
  );
}

/**
 * Bandeau QCD de l'opération : un voyant global + un par sommet, chacun = le
 * plus mauvais des logements, avec les logements qui le déterminent.
 *   agregat : résultat de agregerQCDOperation (null = chargement)
 *   erreur  : lecture des contrôles / réserves échouée (texte)
 */
export function BandeauQCDOperation({ agregat, erreur = null, onOpenChantier = null, T }) {
  const border = T?.border || "rgba(255,255,255,0.07)";
  const textSub = T?.textSub || "#9aa5c0";
  const textMuted = T?.textMuted || "#5b6a8a";
  const titre = (
    <div style={{ fontSize: FONT.xs.size, fontWeight: 700, color: textMuted, letterSpacing: 1, textTransform: "uppercase", marginBottom: 8 }}>
      Pilotage QCD de l'opération <span style={{ textTransform: "none", letterSpacing: 0, fontWeight: 500 }}>— chaque voyant est le plus mauvais des logements (le même que sur leur fiche chantier, corrections à la main comprises)</span>
    </div>
  );
  const cadre = (contenu) => (
    <div style={{ border: `1px solid ${border}`, borderLeft: `3px solid ${QCD_COULEURS[agregat?.global?.statut]?.color || border}`, borderRadius: 16, padding: "14px 16px", marginBottom: 16, background: T?.surface || "transparent", boxShadow: CARD_SHADOW }}>
      {titre}
      {contenu}
    </div>
  );

  if (!agregat) return cadre(<div style={{ fontSize: FONT.sm.size, color: textMuted, fontStyle: "italic" }}>Chargement des contrôles et des réserves…</div>);

  const exclusTxt = agregat.exclus.length > 0 && (
    <div style={{ fontSize: FONT.xs.size + 1, color: textMuted, marginTop: 8 }}>
      Non pris en compte (à l'étude, perdu ou archivé) : {agregat.exclus.map((l) => l.nom).join(", ")}.
    </div>
  );
  const erreurTxt = erreur && (
    <div style={{ fontSize: FONT.xs.size + 1, color: "#e15a5a", fontWeight: 600, marginBottom: 8 }}>
      Contrôles ou réserves illisibles ({erreur}) : la Qualité est affichée « non évaluée », comme sur la fiche chantier dans ce cas.
    </div>
  );

  if (agregat.etat === "aucun") {
    return cadre(
      <>
        <div style={{ fontSize: FONT.sm.size, color: textSub, fontWeight: 600 }}>
          Aucun logement en cours : pas de voyant QCD pour cette opération.
        </div>
        {exclusTxt}
      </>
    );
  }

  const nbPris = agregat.pris.length;
  const g = agregat.global;
  const cg = QCD_COULEURS[g.statut] || QCD_COULEURS.gris;
  const libGlobal = libelleGlobalQCDOperation(agregat);

  return cadre(
    <>
      {erreurTxt}
      <div style={{ display: "flex", alignItems: "flex-start", gap: 10, flexWrap: "wrap", marginBottom: 10,
        padding: "8px 12px", borderRadius: 10, background: cg.bg, border: `1px solid ${cg.color}55` }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: FONT.sm.size + 1, fontWeight: 800, color: cg.color }}>
          <Icon as={Gauge} size={14}/>
          <span style={{ width: 10, height: 10, borderRadius: "50%", background: cg.color, boxShadow: `0 0 8px ${cg.color}55` }}/>
          Opération : {libGlobal}
        </span>
        <div style={{ flex: 1, minWidth: 180 }}>
          <Determinants resume={g} nbPris={nbPris} onOpenChantier={onOpenChantier} T={T}/>
        </div>
      </div>
      <div className="ops-qcd-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10 }}>
        {AXES.map((a) => {
          const r = agregat.axes[a.id];
          const st = QCD_COULEURS[r.statut] || QCD_COULEURS.gris;
          return (
            <div key={a.id} style={{ display: "flex", flexDirection: "column", gap: 6, border: `1px solid ${border}`, borderRadius: 12, padding: "10px 12px", minWidth: 0 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: FONT.xs.size, color: textMuted, fontWeight: 600, letterSpacing: .3, textTransform: "uppercase" }}>
                <Icon as={a.icon} size={11}/> {a.label}
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <span style={{ width: 10, height: 10, borderRadius: "50%", background: st.color, boxShadow: `0 0 8px ${st.color}55`, flexShrink: 0 }}/>
                <span style={{ fontSize: FONT.sm.size + 1, fontWeight: 800, color: st.color, lineHeight: 1.1 }}>{libelleOperation(a.id, r, nbPris)}</span>
              </span>
              <Determinants resume={r} nbPris={nbPris} onOpenChantier={onOpenChantier} T={T}/>
            </div>
          );
        })}
      </div>
      <div style={{ fontSize: FONT.xs.size + 1, color: textMuted, marginTop: 8 }}>
        Rouge l'emporte sur orange, orange sur vert. Un logement indéterminé empêche l'opération d'être verte. Le détail et les corrections se font sur la fiche de chaque chantier{onOpenChantier ? " (cliquez sur son nom)" : ""}.
      </div>
      {exclusTxt}
    </>
  );
}
