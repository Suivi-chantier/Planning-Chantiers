// src/Invest/crm/FicheColonneActivite.jsx — colonne de droite de la fiche client, maquette B (projet
// fiche-client-salesforce, tâche 4). Deux onglets : « Activité » et « Historique ».
//
// ACTIVITÉ, de haut en bas :
//   · SAISIE D'UN ÉCHANGE en une fois : type (appel, rendez-vous, relance, note interne…), compte rendu, prochaine
//     action + date. La note est écrite par ecrireNote (FicheActivite.jsx, la seule écriture de note de la fiche) ; la
//     prochaine action et sa date par enregistrerEtapeEchange (ficheDossierEcriture.js), le geste d'étape des
//     Informations de la mission (onglet Dossier). Tout est préparé par preparerEchange (ficheClientVue.mjs) avant
//     d'écrire : un refus n'écrit rien. Après l'enregistrement la fiche est relue (en-tête : dernier échange,
//     prochaine action). Une note interne n'est pas un échange (règle confirmée par Matthieu le 18/12/2026).
//   · À VENIR : actions de actionsAFaire (ficheOffres.mjs : prochaine action des missions, tâches ouvertes, pièces,
//     vérifications), avec leurs gestes (C'est fait, Reporter, Ouvrir, Demander…), + rendez-vous notés à une date future.
//   · PASSÉ : les 5 derniers événements ; « Tout l'historique » ouvre l'onglet Historique.
// Allégée (réponse de Matthieu du 17/12/2026) : le bloc « Prochaine action » en évidence a été retiré (l'en-tête la
// montre déjà, en rouge si en retard) ; elle reste dans « À venir » avec ses gestes.
// HISTORIQUE : HistoriqueFiche (FicheActivite.jsx) — ancien onglet Activité : filtres, journal système, jalons.
import React, { useEffect, useRef, useState } from "react";
import { LigneAction } from "./FicheEnsemble";
import HistoriqueFiche, { ListeActivite, ecrireNote } from "./FicheActivite";
import { enregistrerEtapeEchange } from "./ficheDossierEcriture";
import { TYPES_SAISIE, cibleProchaineAction, preparerEchange, aVenirFiche, passeFiche, LECTURE_IMPOSSIBLE } from "./ficheClientVue";
import { Onglets, SectionBloc, Vide, Discret, ROUGE, VERT } from "./ui";

export const ONGLETS_COLONNE = Object.freeze([{ cle: "activite", libelle: "Activité" }, { cle: "historique", libelle: "Historique" }]);
const dateFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");

/** Saisie d'un échange en une fois (note + prochaine action de l'étape). */
function SaisieEchange({ T, client, profil, mission, aujourdhui, onAjoute, signalNote, signalVu, typeInitial = null }) {
  const typeDepart = TYPES_SAISIE.some((t) => t.cle === typeInitial) ? typeInitial : "appel";
  const [type, setType] = useState(typeDepart);
  const [contenu, setContenu] = useState("");
  const [action, setAction] = useState("");
  const [date, setDate] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const [fait, setFait] = useState("");
  const zone = useRef(null);
  // Seul un nouveau « ＋ Note » (ou l'arrivée depuis « Noter l'échange ») place le curseur dans le compte rendu ; signalVu
  // est gardé par la colonne, pour qu'un « ＋ Note » donné depuis l'onglet Historique soit servi au retour sur Activité.
  useEffect(() => {
    if (signalNote === signalVu.current || !zone.current) return;
    signalVu.current = signalNote;
    zone.current.focus();
    if (zone.current.scrollIntoView) zone.current.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [signalNote]);
  const cible = cibleProchaineAction(mission, aujourdhui);
  const t = TYPES_SAISIE.find((x) => x.cle === type);
  const rien = !contenu.trim() && !action.trim() && !date;

  const enregistrer = async () => {
    setErreur(""); setFait("");
    const p = preparerEchange({ client, auteur: profil?.nom || "", type, contenu, prochaineAction: action, echeance: date, ...mission }, aujourdhui);
    if (p.erreurs.length) { setErreur(p.erreurs.join(" ")); return; }
    setEnvoi(true);
    const eNote = p.note ? await ecrireNote(p.note) : null;
    if (eNote) { setEnvoi(false); setErreur(eNote); return; }
    const eEtape = p.etape ? await enregistrerEtapeEchange(p.etape) : null;
    setEnvoi(false);
    if (p.note) setContenu("");
    if (eEtape) { setErreur(`${p.note ? "Compte rendu enregistré. " : ""}Prochaine action non enregistrée : ${eEtape}`); onAjoute(); return; }
    setAction(""); setDate("");
    setFait([p.note && (p.echange ? `${t.libelle} noté` : `${t.libelle} notée (pas un échange)`), p.etape && "prochaine action mise à jour"].filter(Boolean).join(" · "));
    onAjoute();
  };

  return (
    <div>
      <div role="radiogroup" aria-label="Type d'échange" style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 8 }}>
        {TYPES_SAISIE.map((x) => (
          <button key={x.cle} role="radio" aria-checked={type === x.cle} className="inv-btn inv-btn-sm" onClick={() => setType(x.cle)}
            title={x.echange ? "Compte comme « dernier échange » avec le client" : "Ne compte pas comme un échange avec le client"}
            style={type === x.cle ? { background: T.accentBg, color: T.accent, border: `1.5px solid ${T.accent}` } : undefined}>{x.libelle}</button>
        ))}
      </div>
      <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: T.textSub }}>Compte rendu
        <textarea ref={zone} className="inv-inp" rows={3} aria-label="Compte rendu"
          style={{ display: "block", textAlign: "left", width: "100%", minHeight: 60, boxSizing: "border-box", marginTop: 3 }}
          placeholder="Ce que le client a dit…" value={contenu} onChange={(e) => setContenu(e.target.value)} />
      </label>
      {!t?.echange && <Discret T={T} style={{ marginTop: 3 }}>{t?.libelle} : ne compte pas comme « dernier échange » avec le client.</Discret>}
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 140px", gap: 8, marginTop: 8 }}>
        <label style={{ fontSize: 12, fontWeight: 700, color: T.textSub, minWidth: 0 }}>Prochaine action
          <input className="inv-inp" style={{ display: "block", width: "100%", boxSizing: "border-box", marginTop: 3, textAlign: "left" }} maxLength={300}
            disabled={!cible.possible} value={action} onChange={(e) => setAction(e.target.value)}
            placeholder={cible.possible ? (cible.action ? `Actuelle : ${cible.action}` : "non renseignée — à écrire") : "indisponible"} />
        </label>
        <label style={{ fontSize: 12, fontWeight: 700, color: T.textSub }}>Pour le
          <input type="date" className="inv-inp" style={{ display: "block", width: "100%", boxSizing: "border-box", marginTop: 3 }}
            disabled={!cible.possible || !cible.champs.echeance} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>
      <Discret T={T} style={{ marginTop: 3 }}>
        {cible.possible
          ? `Étape ${cible.etape.libelle}${cible.echeance ? ` · échéance actuelle ${dateFr(cible.echeance)}` : " · échéance non renseignée"} — laisser vide ne change rien.`
          : `Prochaine action : ${cible.raison}.`}
      </Discret>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, flexWrap: "wrap" }}>
        <button className="inv-btn inv-btn-blue inv-btn-sm" onClick={enregistrer} disabled={envoi || rien}>{envoi ? "Enregistrement…" : "Enregistrer"}</button>
        {fait && <span style={{ fontSize: 12, color: VERT, fontWeight: 700 }}>✓ {fait}</span>}
      </div>
      {erreur && <Discret T={T} style={{ color: ROUGE, marginTop: 6 }}>{erreur}</Discret>}
    </div>
  );
}

function AVenir({ T, avenir, ...gestes }) {
  const [tout, setTout] = useState(false);
  const MAX = 5;
  const liste = tout ? avenir.actions : avenir.actions.slice(0, MAX);
  return (
    <SectionBloc T={T} titre={`À venir${avenir.total ? ` · ${avenir.total}` : ""}`}
      action={avenir.total > MAX && <button className="inv-btn inv-btn-sm" onClick={() => setTout((v) => !v)}>{tout ? "Réduire" : "Voir toutes les actions"}</button>}>
      {avenir.etat === "illisible" ? <Vide T={T} compact titre="Actions indisponibles" texte={`les missions du client : ${LECTURE_IMPOSSIBLE}`} />
        : avenir.total === 0 ? <Vide T={T} compact titre="Rien à venir" texte="aucune action ouverte, aucune pièce à demander" />
        : <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>{liste.map((a) => <LigneAction key={a.id} T={T} a={a} empile {...gestes} />)}</ol>}
      {avenir.rendezVousEtat === "illisible"
        ? <Discret T={T} style={{ color: ROUGE, marginTop: 8 }}>Rendez-vous à venir : {LECTURE_IMPOSSIBLE}.</Discret>
        : avenir.rendezVous.length > 0 && (
          <div style={{ marginTop: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: T.textSub }}>Rendez-vous à venir</div>
            <ul style={{ listStyle: "none", margin: "4px 0 0", padding: 0 }}>
              {avenir.rendezVous.map((r) => <li key={r.id} style={{ fontSize: 13, color: T.text, padding: "3px 0" }}>{dateFr(r.date)} · {r.texte}{r.auteur ? <span style={{ fontSize: 11.5, color: T.textMuted }}> · {r.auteur}</span> : null}</li>)}
            </ul>
          </div>
        )}
    </SectionBloc>
  );
}

function Passe({ T, historique, notesIllisibles, onHistorique }) {
  const passe = passeFiche(historique.items);
  return (
    <SectionBloc T={T} titre="Passé"
      action={<button className="inv-btn inv-btn-sm" onClick={onHistorique} title="Onglet Historique : tout l'historique, filtres et journal système">Tout l'historique</button>}>
      {notesIllisibles && <Discret T={T} style={{ color: ROUGE, marginBottom: 6 }}>Notes du client : {LECTURE_IMPOSSIBLE}.</Discret>}
      {passe.total === 0 ? <Vide T={T} compact titre="Aucun événement enregistré" /> : <ListeActivite T={T} items={passe.items} />}
      {passe.reste > 0 && <Discret T={T} style={{ marginTop: 6 }}>{passe.reste} événement{passe.reste > 1 ? "s" : ""} plus ancien{passe.reste > 1 ? "s" : ""} dans l'onglet Historique.</Discret>}
    </SectionBloc>
  );
}

export default function FicheColonneActivite({ T, client, profil, actions, illisible, notes, notesIllisibles, historique, mission, aujourdhui, vue = "activite", onVue,
  journal, onJournal, signalNote, typeNote = null, onAjoute, onOuvrirMission, onOuvrirEtude, onPanneau, onChange }) {
  const gestes = { onOuvrirMission, onOuvrirEtude, onPanneau, onChange };
  const signalVu = useRef(signalNote);
  const avenir = aVenirFiche({ actions, illisible, notes, notesIllisibles }, aujourdhui);
  return (
    <>
      <Onglets T={T} compact onglets={ONGLETS_COLONNE} actif={vue} onChange={onVue} />
      {vue === "historique"
        ? <HistoriqueFiche T={T} historique={historique} notesIllisibles={notesIllisibles} journal={journal} onJournal={onJournal} />
        : (
          <>
            <SectionBloc T={T} titre="Noter un échange">
              <SaisieEchange T={T} client={client} profil={profil} mission={mission} aujourdhui={aujourdhui} onAjoute={onAjoute} signalNote={signalNote} signalVu={signalVu} typeInitial={typeNote} />
            </SectionBloc>
            <AVenir T={T} avenir={avenir} {...gestes} />
            <Passe T={T} historique={historique} notesIllisibles={notesIllisibles} onHistorique={() => onVue("historique")} />
          </>
        )}
    </>
  );
}
