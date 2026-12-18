// src/Invest/crm/FicheMissions.jsx — missions de la fiche client (onglet « Suivi » depuis le projet simplification-crm, tâche 2 ;
// onglet « Dossier », sans les cartes, depuis le projet fiche-client-salesforce, tâche 7 : voir `sansCartes`).
// MISSIONS EN COURS, visibles d'emblée (une carte par mission : frise, champs, prochaine action, « Ouvrir la mission »), puis
// PRÉCONISATIONS et MISSIONS TERMINÉES, repliables. Tâche 3 : les missions en cours ne sont plus affichées deux fois (les
// cartes du haut du Suivi et cette liste ont fusionné ici). Offre 2 (accompagnement à l'investissement, un projet par mission) et
// Offre 3 (structuration patrimoniale) peuvent figurer ensemble : l'Offre 3 s'appuie sur le dossier de structuration.
// « Nouvelle mission » est l'unique point d'entrée : plus de bouton « Sujet de structuration ».
// Tâche 9 (fiche client d'abord) : chaque mission SE LIT SUR PLACE. Un clic sur la carte (ou « Lire la mission ») la déplie :
// chemin d'étapes de la mission + étape en cours ouverte en ligne avec ses boutons (MissionSurPlace, le même que la ligne
// dépliée de l'Avancement) ; une seule mission dépliée à la fois, second clic = replier. « Voir la mission complète » ouvre
// la mission en pleine page (fil CRM › Client › Mission). Les missions terminées se lisent de la même façon (« Consulter »
// garde la pleine page). L'étude patrimoniale sans dossier garde « Ouvrir l'étude ». `missionEnAvant` : mission venue du
// tableau CRM, dépliée d'office et amenée à l'écran ; introuvable dans la fiche : dit explicitement.
import React, { useEffect, useRef, useState } from "react";
import { supabase } from "../../supabase";
import { DemarrerMission } from "../dossiers/DossierInvestCard";
import { STATUTS_PRECONISATION, preconisationsSuivies, majStatutPreconisation } from "./ficheOffres";
import { STATUTS_DOSSIER_NON_CLOS, etapeCourante } from "../dossiers/parcours";
import { basculerDepliee } from "../dossiers/ficheDossierVue";
import { Frise, ChampsMission } from "./FicheUi";
import MissionSurPlace from "./MissionSurPlace";
import { SectionBloc, Carte, Pastille, Discret, Vide, dateFr, ROUGE, ORANGE, GRIS } from "./ui";

/** Amène la mission mise en avant à l'écran, une seule fois, à l'ouverture de la fiche. */
function useAmenerALecran(actif) {
  const ref = useRef(null);
  useEffect(() => {
    if (actif && ref.current?.scrollIntoView) ref.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [actif]);
  return ref;
}

/** Mission lue sur place, sous sa carte : chemin + étape ouverte en ligne, et « Voir la mission complète ». */
function LectureMission({ T, dossier, donnees, profil, etape, onEtape, onComplete, onChange }) {
  return (
    <div data-mission-lue={dossier.id} style={{ marginTop: 12, paddingTop: 10, borderTop: `1px solid ${T.rowBorder || T.border}` }}>
      <MissionSurPlace T={T} dossier={dossier} etapes={donnees.etapes || []} utilisateurs={donnees.utilisateurs || []} taches={donnees.taches || []} profil={profil}
        etape={etape} onEtape={onEtape} onChange={() => onChange()} />
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}>
        <button type="button" className="inv-btn inv-btn-blue inv-btn-sm" data-voir-mission-complete="oui" onClick={onComplete}
          title="Ouvre la mission en pleine page, avec tous ses onglets">Voir la mission complète →</button>
      </div>
    </div>
  );
}

/** Une mission en cours : offre, intitulé, frise des étapes, champs clés, prochaine action, blocages ; dépliable sur place. */
function CarteMission({ T, c, deplie, enAvant, onBasculer, onOuvrirMission, onOuvrirEtude, lecture }) {
  const lisible = !!c.dossierId;  // l'étude patrimoniale sans dossier n'a pas de chemin d'étapes : « Ouvrir l'étude »
  const ref = useAmenerALecran(enAvant);
  const clavier = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onBasculer(); } };
  return (
    <div ref={ref} data-carte-mission={c.dossierId || c.cle} data-mission-en-avant={enAvant ? "oui" : undefined} style={{ scrollMarginTop: 12 }}>
    <Carte T={T} accent={c.retardJours > 0 || c.blocages.length ? ROUGE : T.accent} style={{ padding: "14px 16px", ...(deplie ? { boxShadow: `0 0 0 2px ${T.accent}55` } : null) }}>
      <div {...(lisible ? { role: "button", tabIndex: 0, "aria-expanded": deplie, onClick: onBasculer, onKeyDown: clavier,
        title: deplie ? "Clic : replier la mission" : "Clic : lire la mission ici" } : {})} style={lisible ? { cursor: "pointer" } : undefined}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start", flexWrap: "wrap", marginBottom: 12 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11.5, fontWeight: 800, color: T.accent, textTransform: "uppercase", letterSpacing: 0.6 }}>{c.offreLibelle}</div>
            <div style={{ fontSize: 15, fontWeight: 900, color: T.text, marginTop: 1 }}>
              {lisible && <span aria-hidden style={{ color: T.textMuted, display: "inline-block", width: 16 }}>{deplie ? "▾" : "▸"}</span>}
              {c.intitule}{c.reference && <span style={{ fontWeight: 700, color: T.textMuted, fontSize: 12.5 }}> · {c.reference}</span>}
            </div>
            <div style={{ fontSize: 12, color: T.textSub, marginTop: 2 }}>Conseiller : {c.conseiller || <span style={{ color: ORANGE }}>non défini</span>}</div>
          </div>
          {lisible
            ? <button type="button" className="inv-btn inv-btn-blue inv-btn-sm" data-lire-mission="oui" aria-expanded={deplie} onClick={(e) => { e.stopPropagation(); onBasculer(); }}>{deplie ? "Replier" : "Lire la mission"}</button>
            : <button type="button" className="inv-btn inv-btn-blue inv-btn-sm" onClick={onOuvrirEtude}>Ouvrir l'étude</button>}
        </div>
        {/* Dépliée, la mission montre son chemin d'étapes cliquable : la frise résumée ne s'affiche pas en double. */}
        {!deplie && <Frise T={T} frise={c.frise} />}
        <div style={{ margin: "14px 0 12px" }}><ChampsMission T={T} champs={c.champs} /></div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 13, color: T.textSub }}>
          <span>Prochaine action : <b style={{ color: c.prochaineAction ? T.text : ORANGE }}>{c.prochaineAction || "À compléter"}</b></span>
          {c.echeance ? <Pastille couleur={c.retardJours ? ROUGE : GRIS}>{`Échéance ${dateFr(c.echeance)}${c.retardJours ? ` · ${c.retardJours} j de retard` : ""}`}</Pastille> : null}
          {c.blocages.map((b) => <Pastille key={b.etape} couleur={ROUGE}>Bloquée : {b.etape}</Pastille>)}
        </div>
      </div>
      {lisible && deplie && lecture(() => onOuvrirMission(c.dossierId))}
    </Carte>
    </div>
  );
}

/** Bouton « Afficher / Masquer » d'un bloc repliable. */
const BoutonReplier = ({ ouvert, onClick }) => <button className="inv-btn inv-btn-sm" aria-expanded={ouvert} onClick={onClick}>{ouvert ? "Masquer" : "Afficher"}</button>;

/** Préconisations de l'Offre 3 : actions suivies (À valider · À faire · En cours · Réalisé · Abandonné). */
function Preconisations({ T, structuration, onChange }) {
  const [erreur, setErreur] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [ouvert, setOuvert] = useState(false);
  const donnees = structuration?.donnees;
  const recos = preconisationsSuivies(donnees);
  if (recos.length === 0) return null;
  const changer = async (index, etat) => {
    setOccupe(true); setErreur("");
    try {
      const suivantes = majStatutPreconisation(donnees, index, etat);
      const r = await supabase.from("invest_structuration_patrimoniale").update({ donnees: suivantes, analyse_data: suivantes.analyse, updated_at: new Date().toISOString() }).eq("id", structuration.id).select("id");
      if (r.error) throw new Error(r.error.message);
      if (!r.data?.length) throw new Error("Modification refusée : droits insuffisants.");
      onChange();
    } catch (e) { setErreur(e.message); }
    setOccupe(false);
  };
  return (
    <SectionBloc T={T} compact titre={`Préconisations de l'Offre 3 · ${recos.length}`} action={<BoutonReplier ouvert={ouvert} onClick={() => setOuvert((v) => !v)} />}>
      {!ouvert ? <Discret T={T}>Détail et statuts repliés : « Afficher » pour les consulter ou les modifier. Celles à suivre remontent dans « À faire maintenant ».</Discret> : <>
      <Discret T={T} style={{ marginBottom: 6 }}>Chaque préconisation est une action suivie : celles « À valider », « À faire » ou « En cours » remontent dans « À faire maintenant ».</Discret>
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {recos.map((r) => (
          <li key={r.id} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 12, padding: "7px 0", borderBottom: `1px solid ${T.rowBorder || T.border}`, alignItems: "center" }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: T.text }}>{r.titre} <Pastille couleur={r.priorite === "Haute" || r.priorite === "Urgente" ? ORANGE : GRIS}>{r.priorite}</Pastille></div>
              <div style={{ fontSize: 12, color: T.textMuted }}>{[r.axe, r.action].filter(Boolean).join(" · ")}</div>
            </div>
            <select className="inv-sel" disabled={occupe} value={r.etat} aria-label={`Statut : ${r.titre}`} onChange={(e) => changer(r.index, e.target.value)}>
              {Object.entries(STATUTS_PRECONISATION).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </li>
        ))}
      </ul>
      </>}
      {erreur && <Discret T={T} style={{ color: ROUGE, marginTop: 6 }}>{erreur}</Discret>}
    </SectionBloc>
  );
}

/** Formulaire « Nouvelle mission » : on choisit l'offre. */
function NouvelleMission({ T, vue, donnees, profil, structuration, onCree, onEtude, onAnnuler }) {
  const [offre, setOffre] = useState("offre2");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");
  const monId = donnees.utilisateurs.find((u) => String(u.email || "").trim().toLowerCase() === String(profil?.email || "").trim().toLowerCase())?.id || "";
  const ouvrirEtude = async () => {
    setOccupe(true); setErreur("");
    if (donnees.client.sujet_structuration !== true) {
      const r = await supabase.from("invest_clients").update({ sujet_structuration: true }).eq("id", donnees.client.id).select("id");
      if (r.error || !r.data?.length) { setOccupe(false); setErreur(r.error?.message || "Modification refusée : droits insuffisants."); return; }
    }
    setOccupe(false); onEtude();
  };
  return (
    <Carte T={T} style={{ marginBottom: 12 }}>
      <div role="radiogroup" aria-label="Offre" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        {[["offre2", "Offre 2 — Accompagnement à l'investissement", "un projet immobilier"], ["offre3", "Offre 3 — Structuration patrimoniale", "étude du patrimoine"]].map(([k, l, d]) => (
          <button key={k} role="radio" aria-checked={offre === k} onClick={() => setOffre(k)} className="inv-btn inv-btn-sm"
            style={offre === k ? { background: T.accentBg, color: T.accent, border: `1.5px solid ${T.accent}` } : undefined}>{l} <span style={{ fontWeight: 500 }}>· {d}</span></button>
        ))}
        <button className="inv-btn inv-btn-sm" onClick={onAnnuler} style={{ marginLeft: "auto" }}>Annuler</button>
      </div>
      {offre === "offre2" && (vue.nouvelleMission.possible
        ? <DemarrerMission T={T} client={donnees.client} utilisateurs={donnees.utilisateurs} monId={monId} onAnnuler={onAnnuler} onCree={onCree} />
        : <div role="status" style={{ fontSize: 13, color: T.text, background: `${ORANGE}12`, borderRadius: 10, padding: "9px 12px" }}>{vue.nouvelleMission.raison}</div>)}
      {offre === "offre3" && (
        <div>
          <Discret T={T} style={{ marginBottom: 8 }}>
            {structuration ? "Ce client a déjà une étude patrimoniale : elle s'ouvre ci-dessous." : "L'étude patrimoniale regroupe le recueil de la situation, le diagnostic, les scénarios et les préconisations. Aucune donnée n'est créée avant votre clic dans l'étude."}
          </Discret>
          <button className="inv-btn inv-btn-blue inv-btn-sm" disabled={occupe} onClick={ouvrirEtude}>{structuration ? "Ouvrir l'étude patrimoniale" : "Démarrer l'étude patrimoniale"}</button>
          {erreur && <Discret T={T} style={{ color: ROUGE, marginTop: 6 }}>{erreur}</Discret>}
        </div>
      )}
    </Carte>
  );
}

/** Une mission terminée : ligne repliée ; « Lire la mission » la déplie sur place (étapes en lecture, mission close), « Consulter » = pleine page. */
function MissionTerminee({ T, m, deplie, enAvant, onBasculer, onOuvrirMission, lecture }) {
  const ref = useAmenerALecran(enAvant);
  return (
    <div ref={ref} data-carte-mission={m.dossierId} data-mission-en-avant={enAvant ? "oui" : undefined} style={{ padding: "8px 0", borderBottom: `1px solid ${T.rowBorder || T.border}`, scrollMarginTop: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 12, alignItems: "center" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, color: T.text }}>{m.libelle || m.offre.libelle} <span style={{ fontWeight: 700, color: T.textMuted, fontSize: 12 }}>· {m.reference}</span> <span style={{ fontWeight: 800, color: T.accent, fontSize: 12 }}>· {m.offre.court ? `${m.offre.court} — ${m.offre.libelle}` : m.offre.libelle}</span></div>
          <div style={{ fontSize: 12, color: T.textMuted, marginTop: 1 }}>{[m.statutLibelle, m.conseiller ? `Conseiller : ${m.conseiller}` : null, m.ouverture ? `ouverte le ${dateFr(m.ouverture)}` : null, m.cloture ? `close le ${dateFr(m.cloture)}` : "date de clôture non renseignée", `Motif : ${m.motif || "non renseigné"}`].filter(Boolean).join(" · ")}</div>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className="inv-btn inv-btn-sm" data-lire-mission="oui" aria-expanded={deplie} onClick={onBasculer}>{deplie ? "Replier" : "Lire la mission"}</button>
          <button type="button" className="inv-btn inv-btn-sm" onClick={() => onOuvrirMission(m.dossierId)}>Consulter</button>
        </div>
      </div>
      {deplie && lecture(() => onOuvrirMission(m.dossierId))}
    </div>
  );
}

/** Étape ouverte d'office quand une mission se déplie : son étape en cours (etapeCourante, la même que le chemin et le bandeau), sinon aucune. */
const etapeEnCours = (donnees, dossierId) => etapeCourante((donnees.etapes || []).filter((e) => e.dossier_id === dossierId))?.etape ?? null;

export default function FicheMissions({ T, vue, donnees, cartes, structuration, profil, illisible, ouvrirNouvelle, onOuvrirMission, onOuvrirEtude, onCree, onChange, missionEnAvant = null, sansCartes = false }) {
  const terminees = vue.missionsTerminees;
  const enAvantTerminee = !!missionEnAvant && terminees.some((m) => m.dossierId === missionEnAvant);
  const [nouvelle, setNouvelle] = useState(!!ouvrirNouvelle);
  const [terminesOuvert, setTerminesOuvert] = useState(enAvantTerminee);
  // Une seule mission dépliée à la fois (id de dossier) et l'étape ouverte sous son chemin. La mission mise en avant est dépliée d'office.
  const [deplie, setDeplie] = useState(missionEnAvant);
  const [etape, setEtape] = useState(() => (missionEnAvant ? etapeEnCours(donnees, missionEnAvant) : null));
  if (illisible) return <Vide T={T} compact titre="Missions illisibles" texte="les missions du client n'ont pas pu être lues" />;
  const introuvable = !!missionEnAvant && !enAvantTerminee && !cartes.some((c) => c.dossierId === missionEnAvant);
  const basculer = (dossierId) => {
    const suivante = basculerDepliee(deplie, dossierId);
    setDeplie(suivante);
    setEtape(suivante ? etapeEnCours(donnees, suivante) : null);
  };
  const dossierDe = (dossierId, reference) => ({ id: dossierId, reference,
    enCours: STATUTS_DOSSIER_NON_CLOS.includes((donnees.dossiers || []).find((d) => d.id === dossierId)?.statut) });
  const lecture = (dossierId, reference) => (onComplete) => (
    <LectureMission T={T} dossier={dossierDe(dossierId, reference)} donnees={donnees} profil={profil} etape={etape}
      onEtape={(cle) => setEtape((x) => basculerDepliee(x, cle))} onComplete={onComplete} onChange={onChange} />
  );
  // Projet fiche-client-salesforce, tâche 7 : l'onglet Suivi est retiré ; ce composant est monté dans l'onglet Dossier
  // SANS les cartes de mission (`sansCartes`) — les missions y sont déjà empilées, avec leurs étapes lues sur place.
  // Restent ici, à l'identique : le formulaire « Nouvelle mission », l'étude patrimoniale sans mission (« Ouvrir l'étude »),
  // le signalement d'une mission demandée introuvable et les préconisations de l'Offre 3.
  if (sansCartes) {
    const etudes = cartes.filter((c) => !c.dossierId);
    const absente = !!missionEnAvant && !(donnees.dossiers || []).some((d) => d.id === missionEnAvant);
    return (
      <>
        {nouvelle && (
          <SectionBloc T={T} compact titre="Nouvelle mission">
            <NouvelleMission T={T} vue={vue} donnees={donnees} profil={profil} structuration={structuration} onAnnuler={() => setNouvelle(false)}
              onCree={(id) => { setNouvelle(false); onCree(id); }} onEtude={() => { setNouvelle(false); onOuvrirEtude(); }} />
          </SectionBloc>
        )}
        {absente && <div data-mission-introuvable="oui" role="status" style={{ fontSize: 12.5, color: ORANGE, fontWeight: 700, marginBottom: 8 }}>La mission demandée n'apparaît pas dans la fiche de ce client (supprimée ou rattachée à un autre client).</div>}
        {etudes.length > 0 && (
          <SectionBloc T={T} compact titre="Étude patrimoniale">
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>{etudes.map((c) => <CarteMission key={c.cle} T={T} c={c} deplie={false} enAvant={false}
              onBasculer={() => {}} onOuvrirMission={onOuvrirMission} onOuvrirEtude={onOuvrirEtude} lecture={() => null} />)}</div>
          </SectionBloc>
        )}
        <Preconisations T={T} structuration={structuration} onChange={onChange} />
      </>
    );
  }
  return (
    <>
      <SectionBloc T={T} compact titre={`${cartes.length > 1 ? "Missions" : "Mission"} en cours · ${cartes.length}`} action={!nouvelle && <button className="inv-btn inv-btn-blue inv-btn-sm" onClick={() => setNouvelle(true)}>＋ Nouvelle mission</button>}>
        {nouvelle && <NouvelleMission T={T} vue={vue} donnees={donnees} profil={profil} structuration={structuration} onAnnuler={() => setNouvelle(false)}
          onCree={(id) => { setNouvelle(false); onCree(id); }} onEtude={() => { setNouvelle(false); onOuvrirEtude(); }} />}
        {introuvable && <div data-mission-introuvable="oui" role="status" style={{ fontSize: 12.5, color: ORANGE, fontWeight: 700, marginBottom: 8 }}>La mission demandée n'apparaît pas dans la fiche de ce client (supprimée ou rattachée à un autre client).</div>}
        {cartes.length === 0
          ? <Vide T={T} compact titre="Aucune mission en cours" texte={terminees.length ? `${terminees.length} archivée(s), ci-dessous` : "Démarrez une mission pour suivre ce client étape par étape."} />
          : <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>{cartes.map((c) => <CarteMission key={c.cle} T={T} c={c} deplie={!!c.dossierId && deplie === c.dossierId} enAvant={!!c.dossierId && c.dossierId === missionEnAvant}
            onBasculer={() => basculer(c.dossierId)} onOuvrirMission={onOuvrirMission} onOuvrirEtude={onOuvrirEtude} lecture={lecture(c.dossierId, c.reference)} />)}</div>}
        {!nouvelle && !vue.nouvelleMission.possible && cartes.some((c) => c.offre === "offre2") && (
          <Discret T={T} style={{ marginTop: 8 }}>Une seule mission d'accompagnement peut être en cours par client pour le moment : un second projet s'ouvrira après la clôture de la mission en cours.</Discret>
        )}
      </SectionBloc>
      <Preconisations T={T} structuration={structuration} onChange={onChange} />
      <SectionBloc T={T} compact titre={`Missions archivées (closes ou abandonnées) · ${terminees.length}`} action={terminees.length > 0 && <BoutonReplier ouvert={terminesOuvert} onClick={() => setTerminesOuvert((v) => !v)} />}>
        {terminees.length === 0 ? <Vide T={T} compact titre="Aucune mission archivée" />
          : !terminesOuvert ? <Discret T={T}>Liste repliée : « Afficher » pour consulter les missions archivées, avec leur motif de clôture.</Discret>
          : terminees.map((m) => <MissionTerminee key={m.dossierId} T={T} m={m} deplie={deplie === m.dossierId} enAvant={m.dossierId === missionEnAvant}
              onBasculer={() => basculer(m.dossierId)} onOuvrirMission={onOuvrirMission} lecture={lecture(m.dossierId, m.reference)} />)}
      </SectionBloc>
    </>
  );
}
