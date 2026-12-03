// src/Invest/crm/CrmAvancement.jsx — Vue « Avancement » du CRM : une ligne par dossier (projet).
//
// Style Rénovation (tâche 8 du projet refonte-invest-audit) : bloc « Avancement des dossiers » avec légende,
// en-tête bleu nuit, lignes teintées en alternance avec un trait de couleur à gauche (rouge = retard ou blocage,
// orange = échéance aujourd'hui), les 11 ÉTAPES TOUTES VISIBLES, reliées par un fil, et à droite « Où en est-on »
// en trois lignes (étape + qui a la main, prochaine action, échéance en clair). Plus de défilement latéral :
// sur écran étroit, chaque dossier devient une carte et les 11 étapes restent sur une seule rangée.
//
// Lecture seule ici : un clic sur une étape appelle onCellule (le panneau d'édition est ouvert par CrmV2).
// Le filtrage vit dans CrmV2. Calculs : avancementVue.mjs, présentation : crmPresentation.mjs.
import React from "react";
import { ListChecks } from "lucide-react";
import { MARQUE } from "../../constants";
import { BlocCarte } from "../styleRenovation.jsx";
import { couleurDuTon } from "../styleRenovation.mjs";
import { ETAPES_PARCOURS } from "../dossiers/parcours";
import { attentionRequise } from "./avancementVue";
import { urgenceLigne, ouEnEstOn, tonDuFil, NB_ETAPES_VISIBLES } from "./crmPresentation.mjs";
import { Vide, dateFr, eur, ROUGE, ORANGE, GRIS, VERT, BLEU } from "./ui";

const VIOLET = "#7c3aed";
const COULEUR = { vert: VERT, bleu: BLEU, violet: VIOLET, rouge: ROUGE, gris: GRIS };
const TON_TEXTE = { rouge: ROUGE, orange: ORANGE, neutre: null };
const FIL = { vert: VERT, gris: "rgba(127,127,127,0.40)" };
const LEGENDE = [["terminee", "vert", "Terminée"], ["en_cours", "bleu", "En cours"], ["en_attente", "violet", "En attente d'un tiers"], ["bloquee", "rouge", "Bloquée"], ["a_venir", "gris", "À venir"]];

/** Pastille d'état : terminée = rond vert coché, en cours = rond bleu plein, bloquée = carré rouge, attente = rond violet à moitié, à venir = rond gris vide. */
function Marque({ cellule }) {
  const c = COULEUR[cellule.etat.ton];
  const base = { width: 18, height: 18, display: "inline-flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box", fontSize: 11, fontWeight: 900, lineHeight: 1 };
  switch (cellule.etat.cle) {
    case "terminee": return <span style={{ ...base, borderRadius: "50%", background: c, color: "#fff" }}>✓</span>;
    case "en_cours": return <span style={{ ...base, borderRadius: "50%", background: c, boxShadow: `0 0 0 3px ${c}33` }} />;
    case "en_attente": return <span style={{ ...base, borderRadius: "50%", border: `2px solid ${c}`, background: `linear-gradient(90deg, ${c} 50%, transparent 50%)` }} />;
    case "bloquee": return <span style={{ ...base, borderRadius: 4, background: c, color: "#fff" }}>!</span>;
    case "non_applicable": return <span style={{ ...base, color: c }}>–</span>;
    case "absente": return <span style={{ ...base, borderRadius: "50%", border: `2px dotted ${c}`, color: c, fontSize: 10 }}>?</span>;
    default: return <span style={{ ...base, borderRadius: "50%", border: `2px solid ${c}66` }} />;
  }
}

const infobulle = (c) => [
  `${c.numero}. ${c.libelle} — ${c.etat.libelle}`,
  c.etat.cle === "absente" ? "L'étape n'est pas enregistrée pour ce dossier (dossier historique)." : null,
  c.dateDebut ? `Début : ${dateFr(c.dateDebut)}` : null,
  c.dateFin ? `Validation : ${dateFr(c.dateFin)}` : null,
  c.blocage ? `Blocage : ${c.blocage}` : null,
  c.dernierCommentaire ? `Dernier commentaire : ${c.dernierCommentaire}` : null,
  c.modifiePar ? `Dernière modification : ${c.modifiePar}` : null,
  c.aConfirmer ? "Reprise à confirmer" : null,
].filter(Boolean).join("\n");

/** Une étape : repère, deux demi-traits du fil (gauche / droite) qui s'arrêtent avant le repère, date discrète. */
function Etape({ ligne, i, onCellule }) {
  const c = ligne.cellules[i];
  const cliquable = !!c.id;
  const couleur = COULEUR[c.etat.ton];
  const demi = (cote, ton) => (
    <span aria-hidden data-fil={ton} style={{ position: "absolute", top: 13, height: 3, borderRadius: 2, background: FIL[ton], ...(cote === "g" ? { left: 0, right: "calc(50% + 12px)" } : { left: "calc(50% + 12px)", right: 0 }) }} />
  );
  return (
    <div title={infobulle(c)} onClick={cliquable ? (e) => { e.stopPropagation(); onCellule(ligne, c); } : undefined}
      style={{ position: "relative", textAlign: "center", padding: "5px 0 3px", cursor: cliquable ? "pointer" : "default", borderRadius: 8, minWidth: 0,
        background: c.actuelle ? `${couleur}1c` : "transparent", boxShadow: c.actuelle ? `inset 0 0 0 1.5px ${couleur}` : undefined }}>
      {i > 0 && demi("g", tonDuFil(ligne.cellules, i - 1))}
      {i < NB_ETAPES_VISIBLES - 1 && demi("d", tonDuFil(ligne.cellules, i))}
      <span style={{ position: "relative", display: "inline-flex", alignItems: "center", gap: 1 }}><Marque cellule={c} />{c.dernierCommentaire && <span style={{ fontSize: 9 }} aria-label="Commentaire">💬</span>}</span>
      <div className="crm-av-num" style={{ fontSize: 10, fontWeight: 800, color: GRIS }}>{c.numero}</div>
      <div className="crm-av-date" style={{ fontSize: 9.5, color: c.etat.cle === "bloquee" ? ROUGE : GRIS, fontWeight: c.etat.cle === "bloquee" ? 800 : 500, whiteSpace: "nowrap", minHeight: 12 }}>
        {c.etat.cle === "terminee" && c.dateFin ? dateFr(c.dateFin).slice(0, 5) : c.etat.cle === "en_cours" && c.dateDebut ? dateFr(c.dateDebut).slice(0, 5) : c.etat.cle === "bloquee" ? "bloquée" : " "}
      </div>
    </div>
  );
}

export default function CrmAvancement({ T, lignes, aujourdhui, erreur, onClient, onCellule }) {
  if (erreur) return <Vide T={T} titre="Avancement indisponible" texte={`Les dossiers ou leurs étapes n'ont pas pu être lus (${erreur}). Réessayez avec « Actualiser ».`} />;
  const legende = (
    <div data-legende-avancement="oui" style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12, color: T.textSub, padding: "10px 16px", alignItems: "center", borderBottom: `1px solid ${T.rowBorder || T.border}` }}>
      {LEGENDE.map(([cle, ton, lib]) => <span key={cle} style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><Marque cellule={{ etat: { cle, ton } }} />{lib}</span>)}
      <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><Marque cellule={{ etat: { cle: "absente", ton: "gris" } }} />Non renseignée</span>
      <span style={{ color: T.textMuted }}>Cadre = étape actuelle · 💬 = commentaire · clic sur une étape = détail et modification</span>
    </div>
  );
  return (
    <BlocCarte T={T} titre="Avancement des dossiers" icone={ListChecks} ton="bleu" padding="0">
      {legende}
      {lignes.length === 0 ? <div style={{ padding: 14 }}><Vide T={T} titre="Aucun dossier" texte="Aucun dossier ne correspond aux filtres." /></div> : (
        <div data-avancement-lignes="oui">
          <div className="crm-av-ent crm-av-lig" style={{ background: MARQUE.marine800, color: MARQUE.creme, borderLeft: "4px solid transparent" }}>
            <span>Client · projet</span>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${NB_ETAPES_VISIBLES}, minmax(0, 1fr))`, alignItems: "end" }}>
              {ETAPES_PARCOURS.map((e) => (
                <span key={e.cle} title={`${e.numero}. ${e.libelle}`} style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
                  <span style={{ writingMode: "vertical-rl", transform: "rotate(180deg)", whiteSpace: "nowrap", fontSize: 10, letterSpacing: ".04em" }}>{e.libelle}</span>
                  <span>{e.numero}</span>
                </span>
              ))}
            </div>
            <span>Où en est-on</span>
          </div>
          {lignes.map((l, i) => {
            const motifs = attentionRequise(l.signaux);
            const urgence = urgenceLigne(l, aujourdhui);
            const trait = couleurDuTon(urgence === "retard" ? "rouge" : urgence === "aujourdhui" ? "orange" : "gris");
            const oe = ouEnEstOn(l, aujourdhui);
            return (
              <div key={l.dossierId} className={`crm-av-lig${i % 2 === 1 ? " crm-lig-alt" : ""}`} data-ligne-teintee={i % 2 === 1 ? "oui" : undefined} data-urgence={urgence}
                style={{ borderLeft: `4px solid ${urgence === "normal" ? "transparent" : trait}` }}>
                <div style={{ minWidth: 0, cursor: "pointer" }} onClick={() => onClient(l.clientId, l.dossierId)} title={[l.libelle, ...motifs.map((m) => m.libelle)].filter(Boolean).join("\n")}>
                  <div style={{ fontWeight: 900, color: T.text, overflowWrap: "anywhere" }}>{l.client}</div>
                  <div style={{ fontSize: 11.5, color: T.textMuted, overflowWrap: "anywhere" }}>
                    {[l.reference, l.besoin.secteur, l.conseiller].filter(Boolean).join(" · ")}
                  </div>
                  <div style={{ fontSize: 11.5, color: T.textSub }}>
                    {l.besoin.budget ? <b style={{ color: T.text }}>{eur(l.besoin.budget)}</b> : <span style={{ color: T.textMuted }}>budget —</span>}
                    {" · "}{l.statutProjet.libelle}{" · "}{l.applicables ? `${l.terminees}/${l.applicables} étapes` : "étapes non renseignées"}
                    {l.signaux.inactif && <span style={{ color: ORANGE, fontWeight: 800 }}> · sans activité récente</span>}
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: `repeat(${NB_ETAPES_VISIBLES}, minmax(0, 1fr))`, gap: 0 }}>
                  {ETAPES_PARCOURS.map((e, k) => <Etape key={e.cle} ligne={l} i={k} onCellule={onCellule} />)}
                </div>
                <div data-ou-en-est-on="oui" style={{ minWidth: 0, fontSize: 12.5, lineHeight: 1.4, cursor: "pointer" }} onClick={() => onClient(l.clientId, l.dossierId)}>
                  <div style={{ color: l.etapeActuelle?.statut === "bloquee" ? ROUGE : T.text, fontWeight: 800 }}>
                    {oe.etape}{oe.main && <span style={{ color: VIOLET, fontWeight: 700 }}> · la main : {oe.main}</span>}
                  </div>
                  {l.enCours && (
                    <>
                      <div style={{ color: oe.aucuneAction ? ORANGE : T.text, fontWeight: oe.aucuneAction ? 800 : 600, overflowWrap: "anywhere" }}>{oe.action || "Aucune action prévue"}</div>
                      <div style={{ color: TON_TEXTE[oe.echeance.ton] || T.textMuted, fontWeight: oe.echeance.ton === "neutre" ? 500 : 800, fontSize: 12 }}>{oe.echeance.vide ? "Échéance : sans date" : `Échéance : ${oe.echeance.texte}`}</div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </BlocCarte>
  );
}
