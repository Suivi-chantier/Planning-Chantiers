// ─────────────────────────────────────────────────────────────────────────────
// Fiche du bien (Stock de biens) — « Transmettre à la Rénovation » (projet
// Passerelles Invest ↔ Rénovation, lot 2). Monté par FicheBien ; n'affiche
// RIEN et ne fait AUCUNE requête (hors lecture de l'interrupteur) tant que
// l'interrupteur des Réglages est coupé pour cet utilisateur.
//
//   - bien dont l'offre est « Acceptée » dans la carte « Offre d'achat » (ou
//     ancien statut « Offre acceptée » / « En cours d'acquisition » d'un bien
//     pas encore repris ; règle unique : statutBien.mjs) :
//     bouton « Transmettre à la Rénovation » → fenêtre en 3 étapes + récap :
//       1. acquéreur (propositions du bien ; pré-sélection seulement s'il y a
//          une seule « offre en cours ») ;
//       2. client Rénovation lié à l'acquéreur, ou création / liaison (bloc
//          du lot 1, mêmes ressemblances, même formulaire) ;
//       3. créer une nouvelle opération (seule, sans chantier) ou rattacher à
//          une opération existante (même ville / code postal en tête, choix
//          manuel ; une opération liée à un autre bien n'est pas proposable) ;
//   - bien transmis : « Transmis à la Rénovation le … par … » et « Voir
//     l'opération ». Deuxième transmission impossible (écran + index unique).
// Écritures : opérations par src/Renovation/chantiersDonnees.js seulement
// (creerOperation, poserLienInvestOperation, archiverOperation) ; côté Invest,
// rien n'est écrit (le lien client ↔ acquéreur passe par le bloc du lot 1).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useMemo, useState } from "react";
import { usePasserellesActives } from "./passerellesDonnees.js";
import { lireLienDuBien, chargerPropositionsDuBien, demanderNotificationTransmission } from "./transmissionDonnees.js";
import {
  bienTransmissible, acquereursDuBien, classerOperations, recapTransmission, operationACreer, champsLienInvest,
  texteTransmis, MODES_OPERATION, estMigrationAbsente, estRefusDeuxiemeTransmission,
  MESSAGE_MIGRATION_ABSENTE, MESSAGE_DEUXIEME_TRANSMISSION,
} from "./passerellesTransmission.js";
import { messageNotification } from "./passerellesNotifications.js";
import { lienPage } from "../notificationsPushV1.js";
import { creerOperation, chargerOperations, chargerLiensInvestOperations, poserLienInvestOperation, archiverOperation } from "../Renovation/chantiersDonnees.js";
import { libelleClient } from "../Renovation/clientsDonnees.js";
import BlocRenovationInvest from "./BlocRenovationInvest.jsx";

const ROUGE = "#dc2626", VERT = "#16a34a", ORANGE = "#d97706";

/** Ouvre la page Opérations de la Rénovation sur cette opération (nouvel onglet). */
export function ouvrirOperationRenovation(operationId) {
  try { localStorage.setItem("operations_selected", String(operationId)); } catch { /* sélection non mémorisée : la liste s'ouvre */ }
  window.open(lienPage("operations"), "_blank", "noopener");
}

export default function TransmissionBienRenovation({ T, bien, profil, onChange }) {
  const actif = usePasserellesActives(profil);
  if (!actif || !bien?.id) return null;
  return <CarteTransmission T={T} bien={bien} profil={profil} onChange={onChange} />;
}

function CarteTransmission({ T, bien, profil, onChange }) {
  const [etat, setEtat] = useState(null); // { lien, erreur, code }
  const [ouverte, setOuverte] = useState(false);
  const [notif, setNotif] = useState(null);
  const [rev, setRev] = useState(0);
  useEffect(() => { let v = true; lireLienDuBien(bien.id).then((r) => { if (v) setEtat(r); }); return () => { v = false; }; }, [bien.id, rev]);

  const transmissible = bienTransmissible(bien);
  if (!etat) return null;
  if (!etat.lien && !transmissible) return null; // rien à transmettre, rien de transmis : fiche identique
  const t = { text: T?.text, muted: T?.textMuted, border: T?.border || "rgba(0,0,0,0.12)" };

  return (
    <div className="inv-card">
      <div className="inv-card-hd blue"><span>Rénovation</span></div>
      <div className="inv-card-bd" style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 13 }}>
        {etat.erreur ? (
          <div style={{ color: ROUGE }}>{estMigrationAbsente({ message: etat.erreur, code: etat.code }) ? MESSAGE_MIGRATION_ABSENTE : `Transmission illisible : ${etat.erreur}`}</div>
        ) : etat.lien ? (
          <>
            <div style={{ color: t.text, fontWeight: 700 }}>{texteTransmis(etat.lien)}</div>
            <div style={{ color: t.muted }}>Opération « {etat.lien.nom || "sans nom"} »</div>
            <button className="inv-btn inv-btn-blue inv-btn-sm" style={{ width: "100%", justifyContent: "center" }} onClick={() => ouvrirOperationRenovation(etat.lien.id)}>Voir l'opération</button>
          </>
        ) : (
          <>
            <div style={{ color: t.muted }}>Offre acceptée : il peut être transmis à la Rénovation (une seule fois).</div>
            <button className="inv-btn inv-btn-blue inv-btn-sm" style={{ width: "100%", justifyContent: "center" }} onClick={() => { setNotif(null); setOuverte(true); }}>Transmettre à la Rénovation</button>
          </>
        )}
        {notif && <div style={{ color: notif.ton === "ok" ? VERT : ORANGE, fontWeight: 600 }}>{notif.texte}</div>}
      </div>
      {ouverte && (
        <FenetreTransmission T={T} bien={bien} profil={profil}
          onFermer={() => setOuverte(false)}
          onTermine={(r) => { setOuverte(false); setNotif(r.notif); setRev((x) => x + 1); onChange?.(); }} />
      )}
    </div>
  );
}

function FenetreTransmission({ T, bien, profil, onFermer, onTermine }) {
  const [etape, setEtape] = useState(1);
  const [props, setProps] = useState(null);          // { propositions, erreur }
  const [acquereurId, setAcquereurId] = useState("");
  const [lies, setLies] = useState(null);            // { clients, erreur } (bloc du lot 1)
  const [clientRenoId, setClientRenoId] = useState("");
  const [mode, setMode] = useState(null);
  const [ops, setOps] = useState(null);              // { operations, liens, erreur }
  const [opId, setOpId] = useState("");
  const [filtre, setFiltre] = useState("");
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    chargerPropositionsDuBien(bien.id).then((r) => {
      setProps(r);
      const a = acquereursDuBien(r.propositions);
      if (a.preselection) setAcquereurId(a.preselection);
    });
  }, [bien.id]);
  const acq = useMemo(() => acquereursDuBien(props?.propositions || []), [props]);
  const acquereurComplet = useMemo(() => {
    const p = (props?.propositions || []).find((x) => String(x.client_id) === String(acquereurId));
    return p ? { ...(p.client || {}), id: p.client_id } : null;
  }, [props, acquereurId]);
  const acquereurChoix = acq.choix.find((c) => c.clientId === acquereurId) || null;
  const clientsLies = lies?.clients || [];
  const clientReno = clientsLies.find((c) => String(c.id) === String(clientRenoId)) || null;
  useEffect(() => { if (clientRenoId && lies && !clientReno) setClientRenoId(""); }, [lies]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!clientRenoId && clientsLies.length === 1) setClientRenoId(String(clientsLies[0].id)); }, [lies]); // eslint-disable-line react-hooks/exhaustive-deps

  const chargerOps = async () => {
    setOps(null);
    const [operations, liens] = await Promise.all([chargerOperations(), chargerLiensInvestOperations()]);
    setOps({ operations, liens: liens.liens, erreur: liens.erreur });
  };
  useEffect(() => { if (mode === "rattacher" && !ops) chargerOps(); }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const classees = useMemo(() => (ops ? classerOperations({ bien, operations: ops.operations, liens: ops.liens }) : []), [ops, bien]);
  const operation = classees.find((c) => String(c.operation.id) === String(opId))?.operation || null;
  const visibles = classees.filter((c) => !filtre.trim() || `${c.operation.nom} ${c.operation.adresse}`.toLowerCase().includes(filtre.trim().toLowerCase()));

  const recap = recapTransmission({
    bien, acquereur: acquereurChoix, clientRenovation: clientReno,
    libelleClientRenovation: clientReno ? `${libelleClient(clientReno)}${mode === "rattacher" ? " (le client de l'opération existante reste inchangé)" : ""}` : "",
    mode, operation, liens: ops?.liens || [],
  });

  const valider = async () => {
    if (busy || !recap.ok) return;
    setBusy(true); setErreur("");
    try {
      // Contrôle juste avant d'écrire : bien pas déjà transmis, migration présente.
      const verif = await lireLienDuBien(bien.id);
      if (verif.erreur) { setErreur(estMigrationAbsente({ message: verif.erreur, code: verif.code }) ? MESSAGE_MIGRATION_ABSENTE : `Vérification impossible : ${verif.erreur}`); return; }
      if (verif.lien) { setErreur(MESSAGE_DEUXIEME_TRANSMISSION); return; }
      const champs = champsLienInvest({ bienId: bien.id, acquereurId, auteur: profil?.nom || profil?.email || "", le: new Date().toISOString(), budget: recap.budget });
      let pose;
      if (mode === "creer") {
        const objet = operationACreer({ bien, clientRenovationId: clientReno.id, id: `op_${Date.now()}` });
        const c = await creerOperation(objet);
        if (!c.ok) { setErreur(`Opération non créée : ${c.erreur}`); return; }
        pose = await poserLienInvestOperation(objet.id, champs);
        if (!pose.ok) {
          // L'opération vide qui vient d'être créée est archivée (récupérable) : pas d'opération orpheline.
          await archiverOperation(objet.id);
          const raison = pose.dejaLiee || estRefusDeuxiemeTransmission({ message: pose.erreur, code: pose.code }) ? MESSAGE_DEUXIEME_TRANSMISSION
            : estMigrationAbsente({ message: pose.erreur, code: pose.code }) ? MESSAGE_MIGRATION_ABSENTE : `Lien non posé : ${pose.erreur}`;
          setErreur(`${raison} L'opération vide « ${objet.nom} » qui venait d'être créée a été archivée.`);
          return;
        }
      } else {
        pose = await poserLienInvestOperation(operation.id, champs);
        if (!pose.ok) {
          setErreur(estRefusDeuxiemeTransmission({ message: pose.erreur, code: pose.code }) ? MESSAGE_DEUXIEME_TRANSMISSION
            : pose.dejaLiee ? `L'opération « ${operation.nom} » est déjà liée à un bien Invest : rien n'a été modifié.`
            : estMigrationAbsente({ message: pose.erreur, code: pose.code }) ? MESSAGE_MIGRATION_ABSENTE : `Lien non posé : ${pose.erreur}`);
          return;
        }
      }
      const n = await demanderNotificationTransmission(pose.operation.id);
      const texte = messageNotification(n);
      onTermine({ lien: pose.operation, notif: { ton: n.reponse?.push_statut && !n.erreur ? "ok" : "alerte", texte: `Bien transmis. ${texte}` } });
    } finally {
      setBusy(false);
    }
  };

  const t = { text: T?.text, muted: T?.textMuted, border: T?.border || "rgba(0,0,0,0.12)", surface: T?.surface || "#fff" };
  const petit = { fontSize: 12.5, color: t.muted };
  const ligneChoix = (cle, coche, onChoisir, titre, sous, desactive = false) => (
    <label key={cle} style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "6px 0", borderTop: `1px solid ${t.border}`, cursor: desactive ? "default" : "pointer", opacity: desactive ? 0.55 : 1 }}>
      <input type="radio" checked={coche} disabled={desactive} onChange={onChoisir} style={{ marginTop: 3 }} />
      <span><span style={{ fontWeight: 700, color: t.text }}>{titre}</span>{sous && <><br /><span style={petit}>{sous}</span></>}</span>
    </label>
  );
  const peutSuivre = etape === 1 ? !!acquereurId : etape === 2 ? !!clientReno : etape === 3 ? (mode === "creer" || (mode === "rattacher" && !!operation)) : false;

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 300 }}>
      <div style={{ background: t.surface, border: `1px solid ${t.border}`, borderRadius: 14, padding: "20px 22px", width: "92%", maxWidth: 680, maxHeight: "90vh", overflow: "auto", display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ fontSize: 16, fontWeight: 800, color: t.text }}>Transmettre à la Rénovation — étape {Math.min(etape, 4)} / 4</div>
        <div style={petit}>{bien.adresse} {bien.code_postal} {bien.ville} · {bien.statut}</div>

        {etape === 1 && (
          <div>
            <div style={{ fontWeight: 800, color: t.text, marginBottom: 4 }}>1. Acquéreur</div>
            {!props ? <div style={petit}>Lecture des propositions…</div>
              : props.erreur ? <div style={{ color: ROUGE }}>Propositions illisibles : {props.erreur}</div>
              : <>
                  <div style={{ ...petit, marginBottom: 4 }}>{acq.raison}</div>
                  {acq.choix.map((c) => ligneChoix(c.clientId, acquereurId === c.clientId, () => { setAcquereurId(c.clientId); setClientRenoId(""); setLies(null); }, c.nom, `proposition : ${c.statut}`))}
                </>}
          </div>
        )}

        {etape === 2 && acquereurComplet && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ fontWeight: 800, color: t.text }}>2. Client Rénovation de {acquereurChoix?.nom}</div>
            {lies?.erreur ? <div style={{ color: ROUGE }}>Fiches Rénovation illisibles : {lies.erreur}</div>
              : !lies ? <div style={petit}>Lecture des fiches Rénovation liées…</div>
              : !clientsLies.length ? <div style={{ ...petit, color: ORANGE }}>Aucune fiche Rénovation liée à cet acquéreur : la créer (« en son nom » ou « via une société ») ou lier une fiche existante ci-dessous.</div>
              : <>
                  <div style={petit}>Choisir la fiche Rénovation qui sera le client :</div>
                  {clientsLies.map((c) => ligneChoix(c.id, String(clientRenoId) === String(c.id), () => setClientRenoId(String(c.id)), libelleClient(c) || "(fiche sans nom)", [c.type === "societe" ? "société" : c.type === "particulier" ? "particulier" : "", c.email, c.ville].filter(Boolean).join(" · ")))}
                </>}
            <div style={{ border: `1px dashed ${t.border}`, borderRadius: 8, padding: "8px 10px" }}>
              <BlocRenovationInvest T={T} client={acquereurComplet} onLiensModifies={setLies} />
            </div>
          </div>
        )}

        {etape === 3 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ fontWeight: 800, color: t.text }}>3. Opération</div>
            {MODES_OPERATION.map((m) => ligneChoix(m.id, mode === m.id, () => { setMode(m.id); setOpId(""); }, m.label,
              m.id === "creer" ? `Nom et adresse repris du bien. Opération seule, sans chantier ; chargé d'affaires à désigner côté Rénovation.` : "Seules les colonnes Invest de l'opération sont renseignées : client, chargé d'affaires et chantiers inchangés."))}
            {mode === "rattacher" && (
              !ops ? <div style={petit}>Lecture des opérations…</div>
                : ops.erreur ? <div style={{ color: ROUGE }}>{estMigrationAbsente({ message: ops.erreur }) ? MESSAGE_MIGRATION_ABSENTE : `Opérations illisibles : ${ops.erreur}`}</div>
                : <div style={{ paddingLeft: 16 }}>
                    <input className="inv-input" value={filtre} onChange={(e) => setFiltre(e.target.value)} placeholder="Filtrer par nom ou adresse…"
                      style={{ padding: "6px 9px", borderRadius: 7, border: `1px solid ${t.border}`, fontFamily: "inherit", fontSize: 13, width: "100%", boxSizing: "border-box", marginBottom: 4 }} />
                    <div style={petit}>En tête : même code postal ou même ville (orthographe proche tolérée). Le choix reste le vôtre.</div>
                    {visibles.map((c) => ligneChoix(c.operation.id, String(opId) === String(c.operation.id), () => setOpId(String(c.operation.id)),
                      c.operation.nom || "Opération sans nom",
                      [c.operation.adresse || "adresse non renseignée", c.indice && `→ ${c.indice}`, c.raison].filter(Boolean).join(" · "), !c.proposable))}
                    {!visibles.length && <div style={petit}>Aucune opération ne correspond.</div>}
                  </div>
            )}
          </div>
        )}

        {etape === 4 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ fontWeight: 800, color: t.text }}>Récapitulatif</div>
            {recap.lignes.map(([l, v]) => (
              <div key={l} style={{ display: "flex", gap: 10, fontSize: 13 }}><span style={{ minWidth: 140, color: t.muted }}>{l}</span><span style={{ color: t.text, fontWeight: 600 }}>{v}</span></div>
            ))}
            <div style={petit}>Le budget transmis est figé aujourd'hui : s'il change ensuite côté Invest, l'opération l'indiquera.</div>
            {recap.erreurs.map((e) => <div key={e} style={{ color: ROUGE, fontSize: 12.5 }}>{e}</div>)}
          </div>
        )}

        {erreur && <div style={{ color: ROUGE, fontWeight: 700, fontSize: 13 }}>{erreur}</div>}

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 6 }}>
          <button className="inv-btn inv-btn-out" disabled={busy} onClick={onFermer}>Annuler</button>
          {etape > 1 && <button className="inv-btn inv-btn-out" disabled={busy} onClick={() => { setErreur(""); setEtape(etape - 1); }}>Précédent</button>}
          {etape < 4
            ? <button className="inv-btn inv-btn-blue" disabled={!peutSuivre} onClick={() => setEtape(etape + 1)}>Suivant</button>
            : <button className="inv-btn inv-btn-blue" disabled={busy || !recap.ok} onClick={valider}>{busy ? "Transmission…" : "Valider la transmission"}</button>}
        </div>
      </div>
    </div>
  );
}
