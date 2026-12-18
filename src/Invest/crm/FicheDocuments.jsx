// src/Invest/crm/FicheDocuments.jsx — bloc « Pièces suivies » de l’onglet « Documents » (fiche-client-salesforce, tâche 6 ; avant : « Patrimoine & documents ») : liste de contrôle compacte par catégories.
// Statuts de pièce : à demander · demandé · reçu · validé · non applicable (stockés dans invest_clients.strategie_data,
// emplacement historique de la checklist : les cinq pièces existantes et leurs clés sont conservées).
// Une demande groupée n'est JAMAIS envoyée sans confirmation (même contenu qu'avant, au modèle unique
// des e-mails clients depuis la tâche 14b : emailPieces.mjs).
import React, { useState } from "react";
import { supabase } from "../../supabase";
import { clientStrategy, DocumentsSection } from "../_shared";
import { envoyerEmailApi } from "../../emailApi";
import { construireEmailPieces } from "./emailPieces";
import { CATALOGUE_DOCUMENTS, EXIGENCES, ETATS_DOCUMENT, syntheseDocuments } from "./ficheOffres";
import { SectionBloc, Discret, Carte, dateFr, aujourdhuiIso, ROUGE, ORANGE, BLEU, VERT, GRIS } from "./ui";

const COULEUR_ETAT = { "": ORANGE, demande: BLEU, recu: VERT, valide: VERT, na: GRIS };

export default function FicheDocuments({ T, client, profil, depotsClient, etude, onChange, onOuvrirEtude }) {
  const [liste, setListe] = useState(() => clientStrategy(client).documents_checklist || {});
  const [demandes, setDemandes] = useState(() => clientStrategy(client).documents_demandes || {});
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState("");
  const [erreur, setErreur] = useState("");
  const email = String(client.email || "").trim();
  const synth = syntheseDocuments(liste, demandes);

  // Écrit la checklist dans strategie_data (même emplacement que l'ancienne vue CRM).
  const enregistrer = async (nextListe, nextDemandes) => {
    const strat = { ...clientStrategy(client), documents_checklist: nextListe, documents_demandes: nextDemandes };
    const r = await supabase.from("invest_clients").update({ strategie_data: strat }).eq("id", client.id).select("id");
    if (r.error) throw new Error(r.error.message);
    if (!r.data?.length) throw new Error("Modification refusée : droits insuffisants.");
    setListe(nextListe); setDemandes(nextDemandes); onChange?.();
  };
  // Un seul statut par pièce. Passer à « Demandé » note la date du jour (sans écraser une date déjà connue).
  const changer = async (cle, valeur) => {
    setErreur(""); setMessage("");
    const nextDem = valeur === "demande" && !demandes[cle] ? { ...demandes, [cle]: aujourdhuiIso() } : demandes;
    try { await enregistrer({ ...liste, [cle]: valeur }, nextDem); } catch (e) { setErreur(e.message); }
  };
  const demander = async (cles) => {
    if (!email) { setErreur("Aucune adresse e-mail sur la fiche : renseignez-la pour demander les pièces."); return; }
    const libelles = CATALOGUE_DOCUMENTS.filter((d) => cles.includes(d.cle)).map((d) => d.libelle);
    if (!window.confirm(`Envoyer à ${email} une demande pour :\n\n- ${libelles.join("\n- ")}\n\nLe client recevra un e-mail de votre part.`)) return;
    setOccupe(true); setErreur(""); setMessage("");
    try {
      // Modèle unique des e-mails clients (tâche 14b du portail) : un contenu refusé lève une
      // erreur, affichée ci-dessous, et rien ne part.
      const courriel = construireEmailPieces({ prenom: client.prenom || "", pieces: libelles, signataire: profil?.nom || "" });
      const resp = await envoyerEmailApi({ to: email, subject: courriel.sujet, html: courriel.html, text: courriel.texte }, { source: "crm-documents" });
      const corps = await resp.json().catch(() => ({}));
      if (!resp.ok || corps?.error) throw new Error(corps?.error || `Envoi refusé (erreur ${resp.status})`);
      const jour = aujourdhuiIso();
      const nextListe = { ...liste }, nextDem = { ...demandes };
      cles.forEach((k) => { if (!nextListe[k]) nextListe[k] = "demande"; nextDem[k] = jour; });
      await enregistrer(nextListe, nextDem);
      await supabase.from("invest_notes").insert({ client_id: client.id, auteur: profil?.nom || "", type: "document", contenu: `Demande de pièces envoyée à ${email} : ${libelles.join(", ")}.` });
      setMessage(`Demande envoyée à ${email}.`);
    } catch (e) { setErreur(e.message); }
    setOccupe(false);
  };

  const n = synth.aDemander.length;
  return (
    <>
      <SectionBloc T={T} compact titre={`Pièces suivies · ${synth.recus} / ${synth.total} reçues`} action={
        <button className="inv-btn inv-btn-blue inv-btn-sm" disabled={occupe || n === 0 || !email} onClick={() => demander(synth.aDemander)}
          title={!email ? "Aucune adresse e-mail sur la fiche" : "Une confirmation vous sera demandée avant l'envoi"}>
          {n ? `Demander les ${n} pièce${n > 1 ? "s" : ""} manquante${n > 1 ? "s" : ""}` : "Aucune pièce à demander"}
        </button>}>
        {message && <Discret T={T} style={{ color: VERT, marginBottom: 8 }}>{message}</Discret>}
        {erreur && <Discret T={T} style={{ color: ROUGE, marginBottom: 8 }}>{erreur}</Discret>}
        {depotsClient === null && <Discret T={T} style={{ color: ROUGE, marginBottom: 8, fontWeight: 800 }}>Impossible de lire les pièces déposées par le client depuis son espace pour le moment.</Discret>}
        {depotsClient > 0 && <Discret T={T} style={{ color: ORANGE, marginBottom: 8, fontWeight: 800 }}>Le client a déposé {depotsClient} pièce{depotsClient > 1 ? "s" : ""} depuis son espace : à vérifier{etude ? "" : " (étude patrimoniale requise pour les intégrer)"}.
          {etude && <> <button className="inv-btn inv-btn-sm" onClick={onOuvrirEtude}>Vérifier</button></>}</Discret>}
        {synth.categories.map((c) => (
          <Carte key={c.cle} T={T} style={{ padding: "8px 14px", marginBottom: 8 }}>
            <div style={{ fontSize: 11.5, fontWeight: 900, color: T.textMuted, textTransform: "uppercase", letterSpacing: 0.6, padding: "2px 0 4px" }}>{c.libelle}</div>
            {c.lignes.map((l) => (
              <div key={l.cle} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto auto", gap: 10, alignItems: "center", padding: "7px 0", borderTop: `1px solid ${T.rowBorder || T.border}`, fontSize: 13.5, color: T.text }}>
                <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{l.libelle} <span style={{ fontSize: 11.5, color: T.textMuted }}>· {EXIGENCES[l.exigence]}</span></span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
                  {l.etat === "demande" && <span style={{ fontSize: 11.5, color: T.textSub, fontWeight: 700 }}>{l.demandeLe ? `Demandé le ${dateFr(l.demandeLe)}` : "Date de la demande inconnue"}</span>}
                  <select className="inv-sel" value={l.etat} onChange={(e) => changer(l.cle, e.target.value)} aria-label={`Statut : ${l.libelle}`} title="Cliquer pour changer le statut"
                    style={{ fontWeight: 800, fontSize: 12, color: COULEUR_ETAT[l.etat], background: `${COULEUR_ETAT[l.etat]}14`, border: `1px solid ${COULEUR_ETAT[l.etat]}55`, borderRadius: 999, padding: "3px 10px", cursor: "pointer" }}>
                    {Object.entries(ETATS_DOCUMENT).map(([v, lib]) => <option key={v} value={v}>{lib}</option>)}
                  </select>
                </span>
                <button className="inv-btn inv-btn-sm" disabled={occupe || !email || ["recu", "valide", "na"].includes(l.etat)} onClick={() => demander([l.cle])}>{l.etat === "demande" ? "Relancer" : "Demander"}</button>
              </div>
            ))}
          </Carte>
        ))}
        {etude && etude.requis > 0 && (
          <Discret T={T} style={{ marginTop: 4 }}>
            Pièces de l'étude patrimoniale : {etude.recus} / {etude.requis} obligatoires reçues. <button className="inv-btn inv-btn-sm" onClick={onOuvrirEtude}>Ouvrir l'étude</button>
          </Discret>
        )}
      </SectionBloc>
      <details>
        <summary style={{ cursor: "pointer", fontWeight: 800, fontSize: 14, color: T.textSub, padding: "8px 0" }}>Fichiers du client (Drive)</summary>
        <div style={{ marginTop: 8 }}><DocumentsSection folder={`clients/${client.id}`} T={T} lectureSeule /></div>
      </details>
    </>
  );
}
