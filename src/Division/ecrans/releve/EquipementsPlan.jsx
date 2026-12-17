// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — équipements du relevé technique sur le plan (Konva) :
// bibliothèque des 27 éléments (LibraryPalette de Profero Plan), dépôt par
// glisser-déposer ou toucher, tracé des lignes et des surfaces, accrochage aux
// parois (src/Division/releve/bibliotheque.mjs), aperçu à valider
// (PendingPlacementCard), projection des réseaux d'un autre niveau.
//
// Un équipement est une CONTRAINTE du plan : « Valider » enregistre une
// nouvelle version du plan (executerActionPlan, annulable comme toute
// modification du plan). Rien n'est créé sans validation.
// Téléphone (écran étroit, tâche 10a) : seuls les éléments ponctuels et de
// paroi sont proposés (choisir, puis toucher le plan) ; les linéaires et les
// surfaces sont remplacés par l'indication que leur tracé se fait sur ordinateur.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useMemo, useState } from "react";
import { Line, Text } from "react-konva";
import { DND_TYPE, LIBRARY, LIBRARY_BY_ID, LIBRARY_GROUPS, apercuTrace, deposerElement, ghostRings,
  operationValidation, projectionReseaux } from "../../releve/releve.js";
import { versEcran } from "../plan/affichagePlan.js";
import PlanKonva from "../plan/PlanKonva.jsx";
import { CONFIRMATION_LIBELLE, EXISTENCE_LIBELLE, aExistence, coordonneesAbregees, dessinApercu, equipementsDuPlan,
  geometrieTracee, mursAccrochage, symboleType } from "./ecranReleve.js";
import { DESSIN } from "../couleursPlan.js";
import { libelleBibliotheque, symboleBibliotheque } from "../vocabulaire.js";
import AvisOrdinateur from "../AvisOrdinateur.jsx";
import { useEcranEtroit } from "../useEcranEtroit.js";

const COULEUR = DESSIN.confirmation;
const APERCU = DESSIN.selection;
const plat = (vue, anneau) => anneau.flatMap((p) => versEcran(vue, p));

const TRACE = new Set(["line", "polygon"]); // linéaires et surfaces : tracé point par point (ordinateur)

function Bibliotheque({ T, itemId, choisir, desactive, etroit = false }) {
  const groupes = etroit ? LIBRARY_GROUPS.filter((g) => LIBRARY.some((i) => i.group === g && !TRACE.has(i.placement))) : LIBRARY_GROUPS;
  return (
    <aside aria-label="Bibliothèque technique" data-releve-bibliotheque={etroit ? "etroit" : ""} style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 8 }}>
      {etroit && <AvisOrdinateur T={T} complement="Sur téléphone : éléments ponctuels et de paroi seulement (choisir, puis toucher le plan)."/>}
      {groupes.map((g) => (
        <details key={g} open={g !== "Surfaciques"}>
          <summary style={{ fontWeight: 700, cursor: "pointer" }}>{g}</summary>
          <div style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: 4 }}>
            {LIBRARY.filter((i) => i.group === g && !(etroit && TRACE.has(i.placement))).map((i) => (
              <button key={i.id} type="button" data-lib={i.id} aria-pressed={itemId === i.id} disabled={desactive}
                draggable={!desactive && (i.placement === "point" || i.placement === "wall")}
                title={i.placement === "point" || i.placement === "wall" ? `Glisser « ${libelleBibliotheque(i)} » sur le plan` : `Tracer « ${libelleBibliotheque(i)} » sur le plan`}
                onDragStart={(e) => { e.dataTransfer.setData(DND_TYPE, i.id); e.dataTransfer.effectAllowed = "copy"; }}
                onClick={() => choisir(itemId === i.id ? null : i.id)}
                style={{ display: "flex", gap: 8, alignItems: "center", textAlign: "left", padding: "4px 8px", borderRadius: 8, cursor: desactive ? "default" : "pointer",
                  border: `1px solid ${itemId === i.id ? APERCU : T.border}`, background: itemId === i.id ? DESSIN.selectionFond : "transparent", color: T.text, fontFamily: "inherit", fontSize: 12 }}>
                <span style={{ minWidth: 34, fontWeight: 800, fontSize: 12, color: T.textSub }}>{symboleBibliotheque(i)}</span>{libelleBibliotheque(i)}
              </button>))}
          </div>
        </details>))}
      {!etroit && <div style={{ color: T.textSub, fontSize: 12 }}>Ponctuels et éléments de paroi : glisser-déposer (ou choisir puis toucher le plan).
        Linéaires et surfaces : choisir puis tracer point par point.</div>}
    </aside>
  );
}

function CarteApercu({ T, s, apercu, onValider, onAnnuler, envoi }) {
  const [conf, setConf] = useState("OBSERVED");
  const [exist, setExist] = useState("EXISTING");
  const item = LIBRARY_BY_ID[apercu.itemId];
  const avecExistence = aExistence(apercu.type);
  return (
    <section data-releve-apercu={apercu.itemId} style={{ border: `2px solid ${APERCU}`, borderRadius: 12, padding: "8px 12px", fontSize: 13, display: "flex", flexDirection: "column", gap: 8 }}>
      <b>Aperçu : {item ? libelleBibliotheque(item) : apercu.type}</b>
      <span style={{ fontFamily: "monospace", fontSize: 12 }}>{apercu.geometry.type} {coordonneesAbregees(apercu.geometry)}{apercu.wall_id ? " · accroché à un mur" : ""}</span>
      <label>Fiabilité de l'information
        <select aria-label="Fiabilité" value={conf} onChange={(e) => setConf(e.target.value)} style={{ ...s.input, padding: "8px 8px", fontSize: 13 }}>
          {Object.entries(CONFIRMATION_LIBELLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      {avecExistence && (
        <label>État
          <select aria-label="État" value={exist} onChange={(e) => setExist(e.target.value)} style={{ ...s.input, padding: "8px 8px", fontSize: 13 }}>
            {Object.entries(EXISTENCE_LIBELLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>)}
      <span style={{ color: T.textSub, fontSize: 12 }}>Seules les informations confirmées sont exploitées par les moteurs ; les autres restent des réserves.</span>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" disabled={envoi} onClick={() => onValider(operationValidation(apercu, { confirmation: conf, existence: exist, aExistence: avecExistence }))}
          style={s.boutonPrincipal(!envoi)}>{envoi ? "Enregistrement…" : "Valider"}</button>
        <button type="button" onClick={onAnnuler} style={s.boutonDiscret}>Annuler</button>
      </div>
    </section>
  );
}

/**
 * `etat` : état courant du plan ; `fichesNiveaux` : { niveauId: fiche } (rattachements) ;
 * `lirePlanNiveau(id)` → { version, erreur } ; `onAction(operation)` → vrai si enregistré.
 */
export default function EquipementsPlan({ T, s, etat, niveau, niveaux, fichesNiveaux, lirePlanNiveau, onAction, desactive, cleCadrage }) {
  const [itemId, setItemId] = useState(null);
  const etroit = useEcranEtroit();
  const [trace, setTrace] = useState([]);
  const [apercu, setApercu] = useState(null);
  const [message, setMessage] = useState(null);
  const [envoi, setEnvoi] = useState(false);
  const [autre, setAutre] = useState("");
  const [projection, setProjection] = useState({ elements: [], message: null });
  const objets = useMemo(() => Object.entries(etat?.objects || {}).map(([id, o]) => ({ id, ...o })), [etat]);
  const murs = useMemo(() => mursAccrochage(etat?.objects || {}), [etat]);
  const equipements = useMemo(() => equipementsDuPlan(etat), [etat]);
  const item = itemId ? LIBRARY_BY_ID[itemId] : null;
  const trace2 = item && (item.placement === "line" || item.placement === "polygon");

  useEffect(() => {
    if (!autre) { setProjection({ elements: [], message: null }); return undefined; }
    let actif = true;
    lirePlanNiveau(autre).then((r) => {
      if (!actif) return;
      if (r.erreur || !r.version) { setProjection({ elements: [], message: "Projection indisponible (plan de l’autre niveau introuvable)." }); return; }
      setProjection(projectionReseaux({ niveauAffiche: niveau.id, rattachementAffiche: fichesNiveaux[niveau.id]?.alignment ?? null,
        autreNiveau: autre, rattachementAutre: fichesNiveaux[autre]?.alignment ?? null, contraintes: r.version.etat?.constraints || {} }));
    });
    return () => { actif = false; };
  }, [autre, niveau.id, fichesNiveaux, lirePlanNiveau]);

  const choisir = (id) => { setItemId(id); setTrace([]); setMessage(null); };
  const deposer = (id, p) => {
    const r = deposerElement(id, p, murs);
    setMessage(r.message);
    if (r.apercu) { setApercu(r.apercu); setItemId(null); }
  };
  const clic = (p) => {
    if (!item) return;
    if (trace2) setTrace((t) => [...t, p]);
    else deposer(item.id, p);
  };
  const terminer = () => {
    const g = geometrieTracee(item.placement, trace);
    if (!g) { setMessage(item.placement === "line" ? "Tracez au moins deux points." : "Tracez au moins trois points."); return; }
    setApercu(apercuTrace(item, g)); setTrace([]); setItemId(null); setMessage(null);
  };
  const valider = async (operation) => {
    setEnvoi(true);
    const ok = await onAction(operation);
    setEnvoi(false);
    if (ok) setApercu(null);
  };
  const dessin = dessinApercu(apercu);
  const dessinSaisie = (vue) => (
    <>
      {projection.elements.flatMap((e) => ghostRings(e.geometry, 0.18).map((a, i) => (
        <Line key={`p${e.stable_id}${i}`} points={plat(vue, a)} closed stroke={DESSIN.pieceContour} dash={[3, 3]} strokeWidth={1.5}/>)))}
      {equipements.map((e) => (
        <React.Fragment key={e.id}>
          {e.anneaux.map((a, i) => <Line key={i} points={plat(vue, a)} closed stroke={COULEUR[e.confirmation] || COULEUR.PROPOSED} fill={DESSIN.equipementFond}
            strokeWidth={2} dash={e.confirmation === "CONFIRMED" ? undefined : [5, 3]}/>)}
          {e.ancre && <Text x={versEcran(vue, e.ancre)[0] + 4} y={versEcran(vue, e.ancre)[1] - 16} text={e.symbole} fontSize={11} fontStyle="bold" fill={COULEUR[e.confirmation] || COULEUR.PROPOSED}/>}
        </React.Fragment>))}
      {trace.length > 0 && <Line points={trace.flatMap((p) => versEcran(vue, p))} stroke={APERCU} strokeWidth={2} dash={[6, 4]} closed={item?.placement === "polygon" && trace.length > 2}/>}
      {dessin && dessin.anneaux.map((a, i) => <Line key={`a${i}`} points={plat(vue, a)} closed stroke={APERCU} fill={DESSIN.apercuFond} strokeWidth={2} dash={[6, 4]}/>)}
      {dessin?.ancre && <Text x={versEcran(vue, dessin.ancre)[0] + 4} y={versEcran(vue, dessin.ancre)[1] - 16} text={dessin.libelle} fontSize={11.5} fontStyle="bold" fill={APERCU}/>}
    </>
  );

  return (
    <div data-releve-equipements="" style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-start" }}>
      <div style={etroit ? { flex: "1 1 100%", minWidth: 0 } : { flex: "0 0 200px", maxHeight: 640, overflowY: "auto" }}>
        <Bibliotheque T={T} itemId={itemId} choisir={choisir} desactive={desactive || !!apercu} etroit={etroit}/></div>
      <div style={{ flex: "1 1 420px", minWidth: 0 }}>
        {(message || projection.message) && (
          <div role="status" data-releve-message="" style={{ fontSize: 13, fontWeight: 700, color: s.etats.reserve.texte, marginBottom: 8 }}>{message ?? projection.message}
            <button type="button" onClick={() => { setMessage(null); setAutre(""); }} style={{ ...s.boutonDiscret, marginLeft: 8 }}>Fermer</button></div>)}
        {trace2 && (
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8, fontSize: 13 }}>
            <span>Tracé « {libelleBibliotheque(item)} » : {trace.length} point(s) — touchez le plan pour ajouter un point.</span>
            <button type="button" onClick={terminer} style={s.boutonPrincipal()}>Terminer le tracé</button>
            <button type="button" onClick={() => setTrace([])} style={s.boutonDiscret}>Effacer</button>
          </div>)}
        <PlanKonva T={T} objets={objets} cleCadrage={cleCadrage} dessinSaisie={dessinSaisie}
          onClicMonde={item && !desactive ? clic : null}
          onDepotMonde={!desactive && !apercu ? (p, dt) => { const id = dt.getData(DND_TYPE); if (id) deposer(id, p); } : null}/>
        <label style={{ display: "block", fontSize: 13, marginTop: 8 }}>Projeter les réseaux d'un autre niveau (affichage)
          <select aria-label="Projeter les réseaux" value={autre} onChange={(e) => setAutre(e.target.value)} style={{ ...s.input, padding: "8px 8px", fontSize: 13, maxWidth: 300, marginLeft: 8 }}>
            <option value="">aucun</option>{(niveaux || []).filter((n) => n.id !== niveau.id).map((n) => <option key={n.id} value={n.id}>{n.libelle}</option>)}
          </select></label>
      </div>
      <div style={{ flex: etroit ? "1 1 100%" : "0 0 240px", display: "flex", flexDirection: "column", gap: 8 }}>
        {apercu && <CarteApercu T={T} s={s} apercu={apercu} envoi={envoi} onValider={valider} onAnnuler={() => setApercu(null)}/>}
        <div data-releve-liste-equipements={equipements.length} style={{ fontSize: 13 }}>
          <b>Éléments relevés sur ce niveau ({equipements.length})</b>
          {equipements.length === 0 ? <div style={s.vide}>Aucun élément relevé sur ce plan.</div> : (
            <ul style={{ margin: "4px 0 0", paddingLeft: 16 }}>{equipements.map((e) => (
              <li key={e.id}><b>{symboleType(e.type)}</b> {e.libelle} · <span style={{ color: COULEUR[e.confirmation] || T.textSub }}>
                {e.confirmation === "CONFIRMED" ? "confirmé" : e.confirmation === "OBSERVED" ? "observé" : "supposé"}</span>
                {e.existence === "PLANNED" ? " · projeté" : ""}</li>))}</ul>)}
        </div>
      </div>
    </div>
  );
}
