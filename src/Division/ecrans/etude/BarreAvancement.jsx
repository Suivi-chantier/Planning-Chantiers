// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — barre d'avancement d'une étude, sous l'en-tête (projet
// design-profero-plan, tâche 4, constat A1 de l'audit) : les 6 étapes du
// parcours avec leur état (fait / en cours / à faire / bloqué / non lu) et le
// bouton « Étape suivante : … » qui ouvre l'onglet (et le niveau) où agir.
// Étude vide : message d'accueil qui dit par où commencer.
// États déduits par avancementEtude.mjs (aucun calcul ici). Un blocage ou un
// état non lu est écrit en toutes lettres sous la barre, jamais seulement en
// couleur. Une ligne sur ordinateur ; sur téléphone les étapes défilent de côté
// et le bouton passe dessous. « Détail » déplie l'état de chaque niveau.
// Écran étroit ≤ 600 px (tâche 10a) : les 6 étapes en grille de 3 × 2, toutes
// visibles sans défilement de côté.
// Projet plan-decoupe-premiers-retours, tâche 1 : un bouton par blocage connu
// (« Placer l'entrée », « Voir les pièces qui se recouvrent ») et son aide ;
// « Étape suivante » mène à l'action du premier blocage.
// Correctif du 18/12/2026 : chaque bouton (étape, « Étape suivante », blocage)
// mène à un élément d'action nommé (cible.action), amené en vue, ouvert s'il est
// replié et mis en évidence (atteindreCible.js, appelé par EcranEtude) ; à
// l'étape 3, une ligne dit ce que regarde la validation technique.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useMemo, useState } from "react";
import { AlertOctagon, ArrowRight, Check, ChevronDown, ChevronUp, Circle, Clock, HelpCircle, Info } from "lucide-react";
import { Icon } from "../../../ui";
import { avancementEtude, ETATS_ETAPE } from "./avancementEtude.js";
import { useAvancementEtude } from "./useAvancementEtude.js";
import { traduireTexte } from "../vocabulaire.js";
import { REGLE_VALIDATION_TECHNIQUE } from "../../contraintes/validationNiveau.js";
import { useEcranEtroit } from "../useEcranEtroit.js";

// Après un clic de la barre, l'écran (EcranEtude) amène l'élément d'action en vue : même mécanisme pour tous.
export { demanderCible } from "./atteindreCible.js";

const MANQUE_VALIDATION = new Set(["validation_jamais_faite", "validation_a_refaire", "validation_refusee"]);
const ICONE = { fait: Check, en_cours: Clock, a_faire: Circle, bloque: AlertOctagon, inconnu: HelpCircle };

function Etape({ s, x, onAller, grille = false }) {
  const c = s.etats[x.ton];
  const ecrit = x.etat === "bloque" || x.etat === "inconnu"; // écrit en toutes lettres (les autres : icône, couleur, compte)
  return (
    <li style={grille ? { minWidth: 0 } : { flexShrink: 0 }}>
      <button type="button" onClick={() => onAller(x.cible)} data-plan-avancement-etape={x.cle} data-etat={x.etat}
        title={`${x.numero}. ${x.libelle} — ${x.libelleEtat}${x.detail ? ` : ${traduireTexte(x.detail)}` : ""}`}
        aria-label={`Étape ${x.numero}, ${x.libelle} : ${x.libelleEtat}${x.detail ? `, ${traduireTexte(x.detail)}` : ""}`}
        style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 8px", minHeight: 30, borderRadius: 999, cursor: "pointer",
          border: `1px solid ${x.etat === "a_faire" ? s.etats.info.bord : c.bord}`, background: x.etat === "a_faire" ? "transparent" : c.fond,
          color: c.texte, fontFamily: "inherit", fontSize: 12, fontWeight: 700, whiteSpace: "nowrap", ...(grille ? { width: "100%", whiteSpace: "normal", flexWrap: "wrap", textAlign: "left" } : null) }}>
        <Icon as={ICONE[x.etat]} size={13}/>
        <span>{x.numero}. {x.court}</span>
        {x.total > 1 && x.faits > 0 && x.etat !== "fait" && <span style={{ fontWeight: 600 }}>{x.faits}/{x.total}</span>}
        {ecrit && <span style={{ fontWeight: 600 }}>· {x.libelleEtat}</span>}
      </button>
    </li>
  );
}

// Un blocage écrit en toutes lettres, avec le bouton qui mène à l'action quand on la connaît (blocagesActions.mjs).
function Blocage({ T, s, b, niveauId, onAller }) {
  return (
    <li data-plan-avancement-blocage={b.action?.cle || ""} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <span style={{ flex: "1 1 240px", fontWeight: 600 }}>{traduireTexte(b.texte)}</span>
      {b.action && (
        <button type="button" data-plan-avancement-action={b.action.cle} onClick={() => onAller({ ...b.action.cible, niveauId, demande: b.action.demande })}
          style={{ ...s.bouton(), minHeight: 32, padding: "4px 12px" }}>{b.action.libelle} <Icon as={ArrowRight} size={13}/></button>
      )}
      {b.action?.aide && <div style={{ flex: "1 1 100%", fontSize: 12, color: T.textSub }}>{b.action.aide}</div>}
    </li>
  );
}

// Lectures (useAvancementEtude) + déduction (avancementEtude.mjs) + affichage. cle : relecture (onglet, plan modifié…).
export function AvancementEtude({ T, s, etudeId, niveaux, plans, statuts, cle, onAller, etroit = false }) {
  const lectures = useAvancementEtude(etudeId, niveaux, plans, `${cle}:${JSON.stringify(statuts.parNiveau)}`);
  const avancement = useMemo(() => avancementEtude({ niveaux, plans, statuts, lectures }), [niveaux, plans, statuts, lectures]);
  return <BarreAvancement T={T} s={s} avancement={avancement} onAller={onAller} etroit={etroit}/>;
}

export default function BarreAvancement({ T, s, avancement, onAller, etroit = false }) {
  const [detail, setDetail] = useState(false);
  const grille = useEcranEtroit();
  if (!avancement) return null;
  const { suivante } = avancement;
  const boutonSuivante = suivante && (
    <button type="button" onClick={() => onAller(suivante.cible)} data-plan-avancement-suivante={suivante.cle}
      style={{ ...(suivante.etat === "inconnu" ? s.bouton() : s.boutonPrincipal()), minHeight: 34, padding: "8px 12px", flexShrink: 0,
        justifyContent: "center", ...(etroit ? { flex: "1 1 0", minWidth: 0, whiteSpace: "normal", textAlign: "left" } : {}) }}>
      Étape suivante : {suivante.texte} <Icon as={ArrowRight} size={14}/>
    </button>
  );
  if (avancement.vide) {
    return (
      <div data-plan-avancement="vide" style={{ ...s.card, padding: "8px 16px", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <Icon as={Info} size={16} style={{ flexShrink: 0, color: T.textSub }}/>
        <div style={{ flex: 1, minWidth: 200, fontSize: 14, fontWeight: 600 }} data-plan-avancement-accueil="">{avancement.accueil}</div>
        {boutonSuivante}
      </div>
    );
  }
  const alerte = suivante && (suivante.etat === "bloque" || suivante.etat === "inconnu");
  const etapeBloquee = suivante?.etat === "bloque" ? avancement.etapes.find((x) => x.cle === suivante.cle) : null;
  const blocages = etapeBloquee?.blocages || [];
  return (
    <div data-plan-avancement="" style={{ ...s.card, padding: "8px 12px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: etroit ? "wrap" : "nowrap" }}>
        <ol aria-label="Avancement de l'étude" style={{ display: "flex", gap: 4, listStyle: "none", margin: 0, padding: 0, flex: etroit ? "1 1 100%" : "1 1 auto", minWidth: 0,
          overflowX: "auto", scrollbarWidth: "thin", ...(grille ? { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", overflowX: "visible" } : null) }}>
          {avancement.etapes.map((x) => <Etape key={x.cle} s={s} x={x} onAller={onAller} grille={grille}/>)}
        </ol>
        <button type="button" onClick={() => setDetail((d) => !d)} aria-expanded={detail} data-plan-avancement-detail-bouton=""
          title={detail ? "Replier le détail" : "Détail de chaque étape"} style={{ ...s.boutonDiscret, flexShrink: 0 }}>
          <Icon as={detail ? ChevronUp : ChevronDown} size={13}/> Détail
        </button>
        {boutonSuivante}
      </div>
      {alerte && blocages.length > 0 ? (
        <div data-plan-avancement-message="" style={{ marginTop: 8, fontSize: 13, color: s.etats[ETATS_ETAPE[suivante.etat].ton].texte }}>
          <div style={{ fontWeight: 700 }}>{suivante.numero}. {suivante.libelle} — {ETATS_ETAPE[suivante.etat].libelle} :</div>
          <ul data-plan-avancement-blocages={blocages.length} style={{ margin: "4px 0 0", padding: 0, listStyle: "none", display: "grid", gap: 8 }}>
            {blocages.map((b, i) => <Blocage key={i} T={T} s={s} b={b} niveauId={etapeBloquee.niveauId} onAller={onAller}/>)}
          </ul>
        </div>
      ) : (alerte || /préfaisable/.test(avancement.synthese)) && (
        <div data-plan-avancement-message="" style={{ marginTop: 8, fontSize: 13, fontWeight: 600,
          color: alerte ? s.etats[ETATS_ETAPE[suivante.etat].ton].texte : T.textSub }}>
          {alerte ? `${suivante.numero}. ${suivante.libelle} — ${ETATS_ETAPE[suivante.etat].libelle} : ${traduireTexte(suivante.detail)}`
            : `Étude : ${avancement.synthese} (vérifiez les réserves de chaque niveau avant toute décision).`}
        </div>
      )}
      {suivante?.cle === "releve" && MANQUE_VALIDATION.has(suivante.manque) && (
        <div data-plan-avancement-aide-validation="" style={{ marginTop: 8, fontSize: 12, color: T.textSub }}>
          {REGLE_VALIDATION_TECHNIQUE}
        </div>
      )}
      {detail && (
        <ul data-plan-avancement-detail="" style={{ margin: "8px 0 0", padding: 0, listStyle: "none", display: "grid", gap: 4, fontSize: 13 }}>
          {avancement.etapes.map((x) => (
            <li key={x.cle} style={{ color: T.text }}>
              <b>{x.numero}. {x.libelle}</b> — <span style={{ color: s.etats[x.ton].texte, fontWeight: 700 }}>{x.libelleEtat}</span>
              {x.niveaux.length > 1
                ? x.niveaux.map((n) => <div key={n.id} style={{ paddingLeft: 16, color: T.textSub }}>{n.libelle} : {ETATS_ETAPE[n.etat].libelle}{n.detail ? ` — ${traduireTexte(n.detail)}` : ""}</div>)
                : x.detail ? <span style={{ color: T.textSub }}> : {traduireTexte(x.detail)}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
