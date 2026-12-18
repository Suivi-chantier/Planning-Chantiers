// src/Invest/crm/OngletDocumentsFiche.jsx — onglet « Documents » de la fiche client, maquette B (projet
// fiche-client-salesforce, tâche 6). Toutes les pièces du client au même endroit :
//   1. par mission (empilées comme l'onglet Dossier) : l'acte authentique (acteSigneVue, signatureNotaire.mjs) puis
//      les pièces et documents de la mission par catégorie — l'écran existant de la mission (DocumentsMission), sans
//      ses gestes de suppression (Remplacer, Retirer le fichier, Supprimer la ligne restent dans la fiche mission) ;
//   2. les pièces suivies du client (FicheDocuments, déménagé tel quel de l'ancien onglet « Patrimoine & documents ») ;
//   3. les pièces demandées au client dans son espace (collecte de l'étude patrimoniale) et ses dépôts ;
//   4. les fichiers Drive du client (dans FicheDocuments, lecture seule).
// Aucun nouveau chemin d'écriture : téléverser, ouvrir, changer un statut, partager passent par les écrans existants.
// AUCUN calcul ici (ficheDocumentsVue.mjs). Une lecture impossible est dite, jamais montrée comme une liste vide.
import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../../supabase";
import { documentsMissions, piecesPortail } from "./ficheDocumentsVue";
import { BUCKET } from "../dossiers/ActeSigne";
import DocumentsMission from "../dossiers/DocumentsMission";
import FicheDocuments from "./FicheDocuments";
import { SectionBloc, Carte, Discret, Pastille, dateFr, ROUGE, ORANGE, VERT, BLEU, GRIS } from "./ui";

const COULEUR_PORTAIL = { demande: BLEU, a_verifier: ORANGE, recu: VERT };
const COULEUR_DEPOT = { a_verifier: ORANGE, accepte: VERT, refuse: ROUGE };

/** Ligne « Acte authentique » d'une mission : libellé de signatureNotaire.mjs + lien signé de courte durée. */
function LigneActe({ T, acte }) {
  const [erreur, setErreur] = useState("");
  const ouvrir = async () => {
    setErreur("");
    const r = await supabase.storage.from(BUCKET).createSignedUrl(acte.vue.chemin, 300);
    if (r.error || !r.data?.signedUrl) { setErreur("Impossible de générer le lien vers l'acte."); return; }
    window.open(r.data.signedUrl, "_blank");
  };
  const couleur = acte.etat === "ok" ? VERT : acte.etat === "illisible" ? ROUGE : GRIS;
  return (
    <div data-acte-fiche={acte.etat} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13, margin: "4px 0 10px", minWidth: 0 }}>
      <span style={{ color: T.textSub, fontWeight: 700 }}>Acte authentique :</span>
      <span style={{ color: couleur, fontWeight: 800 }}>{acte.texte}</span>
      {acte.etat === "ok" && (
        <button type="button" onClick={ouvrir} title="Ouvrir l'acte authentique" style={{ border: 0, background: "none", cursor: "pointer", color: T.accent, fontWeight: 800, fontSize: 12.5, padding: 0, overflowWrap: "anywhere", textAlign: "left" }}>
          ⬇ {acte.vue.nomFichier}
        </button>
      )}
      {acte.etat === "ok" && acte.vue.nombre > 1 && <span style={{ color: T.textMuted }}>({acte.vue.nombre} actes rangés)</span>}
      {erreur && <span style={{ color: ROUGE }}>{erreur}</span>}
    </div>
  );
}

/** Une mission : en-tête repliable (référence, résumé), acte, puis l'écran Documents de la mission. */
function MissionDocuments({ T, m, client, profil, ouverte: ouverteInitiale }) {
  const [ouverte, setOuverte] = useState(ouverteInitiale);
  return (
    <Carte T={T} style={{ marginBottom: 10 }}>
      <button type="button" onClick={() => setOuverte((o) => !o)} aria-expanded={ouverte}
        style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, width: "100%", border: 0, background: "none", cursor: "pointer", padding: 0, textAlign: "left", flexWrap: "wrap" }}>
        <span style={{ fontWeight: 900, fontSize: 14, color: T.text }}>{ouverte ? "▾" : "▸"} Mission {m.reference}{m.libelle ? ` · ${m.libelle}` : ""}</span>
        <span style={{ display: "inline-flex", gap: 8, alignItems: "center", fontSize: 12.5, color: m.etat === "illisible" ? ROUGE : T.textSub }}>
          {!m.enCours && <Pastille couleur={GRIS}>{m.statutLibelle} · consultation seule</Pastille>}
          {m.resume}
        </span>
      </button>
      {ouverte && (
        <div style={{ marginTop: 8 }}>
          <LigneActe T={T} acte={m.acte} />
          {m.etat === "illisible"
            ? <Discret T={T} style={{ color: ROUGE }}>{m.resume}</Discret>
            : <DocumentsMission T={T} client={client} dossier={m.dossier} profil={profil} modifiable={m.modifiable} suppression={false} />}
        </div>
      )}
    </Carte>
  );
}

export default function OngletDocumentsFiche({ T, client, dossiers, structuration, structurationIllisible, profil, depotsClient, etude, aujourdhui, rev, onChange, onOuvrirEtude }) {
  // Pièces de toutes les missions (une seule lecture) et dépôts du client : null = lecture impossible.
  const [pieces, setPieces] = useState(undefined);
  const [depots, setDepots] = useState(undefined);
  const ids = useMemo(() => (Array.isArray(dossiers) ? dossiers.map((d) => d.id) : []), [dossiers]);
  useEffect(() => {
    let actif = true;
    if (!ids.length) { setPieces([]); } else {
      supabase.from("invest_dossier_pieces").select("id,dossier_id,genre,categorie,libelle,statut,obligatoire,chemin,nom_fichier,recu_le").in("dossier_id", ids)
        .then(({ data, error }) => { if (actif) setPieces(error ? null : data || []); });
    }
    supabase.from("invest_portail_depots").select("id,piece_cle,libelle,nom_fichier,statut,depose_le,motif").eq("client_id", client.id)
      .then(({ data, error }) => { if (actif) setDepots(error ? null : data || []); });
    return () => { actif = false; };
  }, [ids, client.id, rev]);

  const missions = useMemo(() => {
    if (pieces === undefined) return null;
    const vue = documentsMissions({ dossiers, pieces, aujourdhui });
    // L'écran Documents de la mission reçoit la ligne de mission d'origine (type, date de restitution).
    const parId = Object.fromEntries((Array.isArray(dossiers) ? dossiers : []).map((d) => [d.id, d]));
    return { ...vue, missions: vue.missions.map((m) => ({ ...m, dossier: parId[m.dossierId] })) };
  }, [dossiers, pieces, aujourdhui]);
  const portail = useMemo(() => (depots === undefined ? null : piecesPortail({ structuration, structurationIllisible, depots })), [structuration, structurationIllisible, depots]);

  return (
    <div data-onglet-fiche="documents">
      <SectionBloc T={T} titre="Documents des missions">
        {!missions ? <Discret T={T}>Chargement des documents…</Discret>
          : missions.etat !== "ok" ? <Discret T={T} style={{ color: missions.etat === "illisible" ? ROUGE : T.textMuted }}>{missions.texte}</Discret>
          : missions.missions.map((m) => <MissionDocuments key={m.dossierId} T={T} m={m} client={client} profil={profil} ouverte={m.depliee} />)}
      </SectionBloc>

      <div id="fiche-documents" style={{ scrollMarginTop: 12, marginTop: 18 }}>
        <FicheDocuments T={T} client={client} profil={profil} depotsClient={depotsClient} etude={etude} onChange={onChange} onOuvrirEtude={onOuvrirEtude} />
      </div>

      <SectionBloc T={T} titre="Pièces demandées dans l'espace client" style={{ marginTop: 18 }}>
        {!portail ? <Discret T={T}>Chargement…</Discret> : (
          <>
            <Carte T={T} style={{ marginBottom: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
                <span style={{ fontSize: 11.5, fontWeight: 900, color: T.textMuted, textTransform: "uppercase", letterSpacing: 0.6 }}>Pièces de l'étude patrimoniale</span>
                {portail.pieces.etat === "ok" && <span style={{ fontSize: 12.5, color: T.textSub }}>{portail.demandees} demandée{portail.demandees > 1 ? "s" : ""} · {portail.recues} reçue{portail.recues > 1 ? "s" : ""}</span>}
              </div>
              {portail.pieces.etat !== "ok" && <Discret T={T} style={{ color: portail.pieces.etat === "illisible" ? ROUGE : T.textMuted }}>{portail.pieces.texte}</Discret>}
              {portail.pieces.lignes.map((l) => (
                <div key={l.id || l.libelle} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderTop: `1px solid ${T.rowBorder || T.border}`, fontSize: 13.5, color: T.text }}>
                  <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{l.libelle}{l.obligatoire && <span title="Pièce obligatoire" style={{ color: ORANGE, fontWeight: 900 }}> *</span>}</span>
                  <Pastille couleur={COULEUR_PORTAIL[l.etat]}>{l.etatLibelle}</Pastille>
                </div>
              ))}
              {portail.pieces.etat !== "sans_etude" && portail.pieces.etat !== "illisible" && onOuvrirEtude && (
                <div style={{ marginTop: 8 }}><button className="inv-btn inv-btn-sm" onClick={onOuvrirEtude}>Demander ou valider dans l'étude</button></div>
              )}
            </Carte>
            <Carte T={T}>
              <div style={{ fontSize: 11.5, fontWeight: 900, color: T.textMuted, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 6 }}>Dépôts du client</div>
              {portail.depots.etat !== "ok" && <Discret T={T} style={{ color: portail.depots.etat === "illisible" ? ROUGE : T.textMuted }}>{portail.depots.texte}</Discret>}
              {portail.depots.lignes.map((d) => (
                <div key={d.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderTop: `1px solid ${T.rowBorder || T.border}`, fontSize: 13.5, color: T.text, flexWrap: "wrap" }}>
                  <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{d.libelle}
                    <span style={{ fontSize: 12, color: T.textMuted }}> · {d.nomFichier || "fichier sans nom"} · {d.deposeLe ? `déposé le ${dateFr(d.deposeLe)}` : "date de dépôt non renseignée"}{d.motif ? ` · motif : ${d.motif}` : ""}</span>
                  </span>
                  <Pastille couleur={COULEUR_DEPOT[d.statut]}>{d.statutLibelle}</Pastille>
                </div>
              ))}
              {portail.depots.lignes.some((d) => d.statut === "a_verifier") && etude && onOuvrirEtude && (
                <div style={{ marginTop: 8 }}><button className="inv-btn inv-btn-sm" onClick={onOuvrirEtude}>Vérifier dans l'étude</button></div>
              )}
            </Carte>
          </>
        )}
      </SectionBloc>
    </div>
  );
}
