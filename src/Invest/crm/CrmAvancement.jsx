// src/Invest/crm/CrmAvancement.jsx — Vue « Avancement » du CRM : une ligne par dossier (projet).
//
// Projet simplification-crm, tâche 8 : une ligne LISIBLE D'UN COUP D'ŒIL par dossier, sans grille à 11 colonnes ni
// en-tête à libellés verticaux :
//   à gauche   le client (gras) + référence · offre · conseiller ;
//   au centre  une barre de progression compacte (un segment par étape du parcours, sans libellé : vert fait, bleu en
//              cours, violet attente d'un tiers, rouge bloqué, gris à venir), l'étape en cours NOMMÉE et « x/y étapes » ;
//   à droite   qui a la main, prochaine action + échéance (rouge si retard, orange aujourd'hui) et le motif d'alerte.
// Le trait de couleur à gauche dit l'urgence (rouge = retard ou blocage, orange = échéance aujourd'hui).
//
// Un clic sur la ligne la DÉPLIE sur place (une seule à la fois, second clic = refermer) : le chemin d'étapes de la
// mission (mêmes fonctions que l'écran mission : ruban + cheminEtapes) et, dessous, l'étape choisie — par défaut
// l'étape en cours — ouverte sur place avec le même contenu que dans la mission (CrmEtapePanneau = PanneauEtape en
// ligne : mêmes écritures, mêmes droits). Plus de panneau latéral. « Ouvrir la mission » est la seule navigation.
// Offre 2 : la barre suit les étapes du parcours (les 8 jalons de la mission demandent des données que le tableau ne
// lit pas — propositions, offre, financement — ; les recalculer ici serait un calcul parallèle).
//
// Le filtrage vit dans CrmV2. Calculs : avancementVue.mjs, présentation : crmPresentation.mjs (aucun recalcul ici).
import React, { useMemo, useState } from "react";
import { ListChecks } from "lucide-react";
import { BlocCarte } from "../styleRenovation.jsx";
import { couleurDuTon } from "../styleRenovation.mjs";
import { ruban } from "../dossiers/dossierVue";
import { cheminEtapes, basculerDepliee } from "../dossiers/ficheDossierVue";
import { offreDe } from "../dossiers/offres";
import { CheminEtapes, EtapeDepliee } from "../dossiers/MissionUi";
import { attentionRequise } from "./avancementVue";
import { urgenceLigne, ouEnEstOn } from "./crmPresentation.mjs";
import CrmEtapePanneau from "./CrmEtapePanneau";
import { Vide, dateFr, eur, ROUGE, ORANGE, GRIS, VERT, BLEU } from "./ui";

const VIOLET = "#7c3aed";
const COULEUR = { vert: VERT, bleu: BLEU, violet: VIOLET, rouge: ROUGE, gris: GRIS, orange: ORANGE };
const TON_TEXTE = { rouge: ROUGE, orange: ORANGE, neutre: null };
const LEGENDE = [["terminee", "vert", "Terminée"], ["en_cours", "bleu", "En cours"], ["en_attente", "violet", "En attente d'un tiers"], ["bloquee", "rouge", "Bloquée"], ["a_venir", "gris", "À venir"]];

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

/** Fond d'un segment de la barre : plein pour fait / en cours / attente / bloqué, pâle pour à venir, hachuré si non applicable, pointillé si absente. */
function styleSegment(c) {
  const coul = COULEUR[c.etat.ton] || GRIS;
  switch (c.etat.cle) {
    case "terminee": case "en_cours": case "en_attente": case "bloquee": return { background: coul };
    case "non_applicable": return { background: `repeating-linear-gradient(135deg, ${GRIS}33 0 3px, transparent 3px 6px)` };
    case "absente": return { background: "transparent", border: `1.5px dotted ${GRIS}`, boxSizing: "border-box" };
    default: return { background: `${GRIS}40` };
  }
}

/** Barre de progression compacte : un segment par étape, sans libellé ; l'étape en cours est plus haute et cerclée. */
function Barre({ ligne }) {
  return (
    <div data-barre-avancement="oui" role="img" aria-label={`${ligne.terminees} étape(s) terminée(s) sur ${ligne.applicables}`}
      style={{ display: "flex", gap: 3, alignItems: "center", height: 14, minWidth: 0 }}>
      {ligne.cellules.map((c) => (
        <span key={c.etape} title={infobulle(c)} data-etat={c.etat.cle} data-actuelle={c.actuelle ? "oui" : undefined}
          style={{ flex: "1 1 0", minWidth: 0, height: c.actuelle ? 14 : 8, borderRadius: 3, ...styleSegment(c),
            boxShadow: c.actuelle ? `0 0 0 2px ${(COULEUR[c.etat.ton] || GRIS)}40` : undefined }} />
      ))}
    </div>
  );
}

const Motif = ({ m }) => (
  <span style={{ fontSize: 11, fontWeight: 800, color: COULEUR[m.ton], background: `${COULEUR[m.ton]}14`, borderRadius: 6, padding: "1px 7px", whiteSpace: "nowrap" }}>{m.libelle}</span>
);

/** Ligne dépliée : chemin d'étapes de la mission + étape choisie ouverte sur place + « Ouvrir la mission ». */
function Depliee({ T, ligne, offre, donnees, profil, etape, onEtape, onOuvrirMission, onReplier, onChange }) {
  // Même chemin que l'écran mission : ruban (lignes d'étapes du dossier) + cheminEtapes (étape en cours = etapeCourante).
  const chemin = useMemo(() => cheminEtapes(ruban((donnees?.etapes || []).filter((e) => e.dossier_id === ligne.dossierId), donnees?.utilisateurs || []), ligne.etapeActuelle?.cle ?? null),
    [donnees, ligne.dossierId, ligne.etapeActuelle?.cle]);
  const ch = etape ? chemin.find((x) => x.cle === etape) : null;
  const cellule = etape ? ligne.cellules.find((c) => c.etape === etape) : null;
  return (
    <div className="crm-av-detail" data-ligne-depliee={ligne.dossierId} onClick={(e) => e.stopPropagation()}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
        <div style={{ fontSize: 12, color: T.textSub, minWidth: 0, overflowWrap: "anywhere" }}>
          {[ligne.libelle, offre ? (offre.court ? `${offre.court} — ${offre.libelle}` : offre.libelle) : null].filter(Boolean).join(" · ")}
          {" · Budget : "}{ligne.besoin.budget ? <b style={{ color: T.text }}>{eur(ligne.besoin.budget)}</b> : "non renseigné"}
          {ligne.besoin.secteur ? ` · Secteur : ${ligne.besoin.secteur}` : ""}
          {` · ${ligne.statutProjet.libelle}`}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className="inv-btn inv-btn-blue inv-btn-sm" data-ouvrir-mission="oui" onClick={onOuvrirMission} title="Ouvre la mission en pleine page">Ouvrir la mission →</button>
          <button type="button" className="inv-btn inv-btn-sm" onClick={onReplier}>Replier</button>
        </div>
      </div>
      <div data-zone-chemin="oui">
        <CheminEtapes T={T} pastilles={chemin.map((x) => ({ ...x, courante: x.courante && ligne.enCours,
          // Une étape sans ligne se déplie aussi, pour dire explicitement qu'elle est absente (jamais montrée comme faite).
          cliquable: true, sous: x.cliquable ? undefined : "Absente",
          titre: `${x.numero}. ${x.libelle} — ${x.statutLibelle}${x.balle ? ` · balle ${x.balle}` : ""}${x.aConfirmer ? " · issue de la reprise, à confirmer" : ""} · ouvrir ici` }))}
          onClic={(x) => onEtape(x.cle)} ouverte={etape} />
        {ch ? (
          <EtapeDepliee T={T} cle={ch.cle} titre={`${ch.numero}. ${ch.libelle}`} statut={ch.statutLibelle} onFermer={() => onEtape(ch.cle)}>
            {cellule?.id
              ? <CrmEtapePanneau key={cellule.id} T={T} ligne={ligne} cellule={cellule} utilisateurs={donnees?.utilisateurs || []} taches={donnees?.taches || []} profil={profil}
                  onFermer={() => onEtape(ch.cle)} onChange={onChange} />
              : <div data-etape-absente="oui" style={{ fontSize: 12.5, color: "#b45309", fontWeight: 700 }}>Étape absente : elle n'est pas enregistrée pour ce dossier (dossier historique).</div>}
          </EtapeDepliee>
        ) : (
          <div style={{ fontSize: 12, color: T.textMuted, marginTop: 6 }}>
            {ligne.etapeActuelle ? "Choisissez une étape dans le chemin pour l'ouvrir ici." : "Aucune étape en cours sur ce dossier : choisissez une étape dans le chemin pour l'ouvrir ici."}
          </div>
        )}
      </div>
    </div>
  );
}

export default function CrmAvancement({ T, lignes, aujourdhui, erreur, onClient, donnees = null, profil = null, onChange }) {
  const [ouverte, setOuverte] = useState(null);         // dossier déplié (un seul à la fois)
  const [etapeOuverte, setEtapeOuverte] = useState(null); // étape ouverte sur place sous le chemin du dossier déplié
  const typeMission = useMemo(() => new Map((donnees?.dossiers || []).map((d) => [d.id, d.type_mission])), [donnees]);
  if (erreur) return <Vide T={T} titre="Avancement indisponible" texte={`Les dossiers ou leurs étapes n'ont pas pu être lus (${erreur}). Réessayez avec « Actualiser ».`} />;

  // Ouvrir un dossier déplie aussi son étape en cours ; un second clic sur la même ligne la replie.
  const basculer = (l) => {
    const suivante = basculerDepliee(ouverte, l.dossierId);
    setOuverte(suivante);
    setEtapeOuverte(suivante ? l.etapeActuelle?.cle ?? null : null);
  };
  const legende = (
    <div data-legende-avancement="oui" style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 11, color: T.textMuted, padding: "7px 16px", alignItems: "center", borderBottom: `1px solid ${T.rowBorder || T.border}` }}>
      {LEGENDE.map(([cle, ton, lib]) => (
        <span key={cle} style={{ display: "inline-flex", gap: 5, alignItems: "center" }}>
          <span style={{ width: 14, height: 6, borderRadius: 2, ...styleSegment({ etat: { cle, ton } }) }} />{lib}
        </span>
      ))}
      <span>· Clic sur une ligne : le détail s'ouvre dessous</span>
    </div>
  );
  return (
    <BlocCarte T={T} titre="Avancement des dossiers" icone={ListChecks} ton="bleu" padding="0">
      {legende}
      {lignes.length === 0 ? <div style={{ padding: 14 }}><Vide T={T} titre="Aucun dossier" texte="Aucun dossier ne correspond aux filtres." /></div> : (
        <div data-avancement-lignes="oui">
          {lignes.map((l, i) => {
            const motifs = attentionRequise(l.signaux);
            const urgence = urgenceLigne(l, aujourdhui);
            const trait = couleurDuTon(urgence === "retard" ? "rouge" : urgence === "aujourdhui" ? "orange" : "gris");
            const oe = ouEnEstOn(l, aujourdhui);
            const offre = typeMission.has(l.dossierId) ? offreDe(typeMission.get(l.dossierId)) : null;
            const estOuverte = ouverte === l.dossierId;
            const bloquee = l.etapeActuelle?.statut === "bloquee";
            return (
              <div key={l.dossierId} className={`crm-av-bloc${i % 2 === 1 ? " crm-lig-alt" : ""}`} data-ligne-teintee={i % 2 === 1 ? "oui" : undefined} data-urgence={urgence}
                style={{ borderLeft: `4px solid ${urgence === "normal" ? "transparent" : trait}` }}>
                <div className="crm-av-lig" role="button" tabIndex={0} aria-expanded={estOuverte} data-dossier={l.dossierId}
                  onClick={() => basculer(l)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); basculer(l); } }}
                  title={[l.libelle, ...motifs.map((m) => m.libelle), estOuverte ? "Clic : replier" : "Clic : déplier le détail ici"].filter(Boolean).join("\n")}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 900, color: T.text, overflowWrap: "anywhere" }}>
                      <span aria-hidden style={{ color: T.textMuted, display: "inline-block", width: 14 }}>{estOuverte ? "▾" : "▸"}</span>{l.client}
                    </div>
                    <div style={{ fontSize: 11.5, color: T.textMuted, overflowWrap: "anywhere", paddingLeft: 14 }}>
                      {[l.reference, offre ? offre.court || offre.libelle : null, l.conseiller || "conseiller non renseigné"].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <Barre ligne={l} />
                    <div data-etape-en-cours="oui" style={{ fontSize: 12, marginTop: 4, color: T.textSub, overflowWrap: "anywhere" }}>
                      <b style={{ color: bloquee ? ROUGE : T.text }}>{oe.etape}</b>
                      {" · "}{l.applicables ? `${l.terminees}/${l.applicables} étapes` : "étapes non renseignées"}
                    </div>
                  </div>
                  <div data-ou-en-est-on="oui" style={{ minWidth: 0, fontSize: 12.5, lineHeight: 1.4 }}>
                    {l.enCours ? (
                      <>
                        <div style={{ color: VIOLET, fontWeight: 700 }}>{`la main : ${oe.main || "non renseignée"}`}</div>
                        <div style={{ color: oe.aucuneAction ? ORANGE : T.text, fontWeight: oe.aucuneAction ? 800 : 600, overflowWrap: "anywhere" }}>{oe.action || "Aucune action prévue"}</div>
                        <div style={{ color: TON_TEXTE[oe.echeance.ton] || T.textMuted, fontWeight: oe.echeance.ton === "neutre" ? 500 : 800, fontSize: 12 }}>{oe.echeance.vide ? "Échéance : sans date" : `Échéance : ${oe.echeance.texte}`}</div>
                      </>
                    ) : <div style={{ color: T.textMuted, fontWeight: 700 }}>{l.statutProjet.libelle}</div>}
                    {motifs.length > 0 && <div data-motifs-alerte="oui" style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 3 }}>{motifs.map((m) => <Motif key={m.code} m={m} />)}</div>}
                  </div>
                </div>
                {estOuverte && (
                  <Depliee T={T} ligne={l} offre={offre} donnees={donnees} profil={profil} etape={etapeOuverte}
                    onEtape={(cle) => setEtapeOuverte((c) => basculerDepliee(c, cle))}
                    onOuvrirMission={() => onClient(l.clientId, l.dossierId)} onReplier={() => basculer(l)} onChange={onChange} />
                )}
              </div>
            );
          })}
        </div>
      )}
    </BlocCarte>
  );
}
