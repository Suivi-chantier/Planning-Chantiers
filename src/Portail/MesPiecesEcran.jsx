// src/Portail/MesPiecesEcran.jsx — AFFICHAGE de « Pièces à nous transmettre » (espace client).
//
// Composant d'affichage pur : aucun appel à la base, aucun accès au stockage. Les pièces demandées
// et les dépôts arrivent en paramètre (chargés par MesPieces.jsx) ; le dépôt passe par la fonction
// reçue (onDeposer). En lecture seule (aperçu du bureau) : la liste et les statuts sont affichés,
// mais aucun bouton de dépôt ni champ de saisie n'est rendu.
import React, { useState } from "react";
import { C } from "./portailCharte";

// Couleurs : charte bleu nuit et or de l'espace client (portailCharte.mjs ← CHARTE_FICHE).
const ACCEPT = ".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png";
const STATUT = { a_verifier: ["Bien reçu, votre conseiller le vérifie", C.bleu], accepte: ["Validé par votre conseiller", C.vert], refuse: ["À nous renvoyer", C.rouge] };
const AUCUNE = Object.freeze([]);
const dateFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");
const taille = (o) => (o > 1048576 ? `${(o / 1048576).toFixed(1).replace(".", ",")} Mo` : `${Math.max(1, Math.round(o / 1024))} Ko`);

/**
 * @param etat       "chargement" | "pret" | "erreur"
 * @param demandees  pièces demandées par le conseiller (fonction portail_pieces_demandees)
 * @param depots     dépôts du client (vue portail_depots)
 * @param lectureSeule  vrai pour l'aperçu du bureau
 * @param onDeposer(fichier, pieceCle, libelle) -> Promise<{ ok, texte }>
 * @param onRecharger() -> Promise
 */
export default function MesPiecesEcran({ etat, demandees = AUCUNE, depots = AUCUNE, lectureSeule = false, onDeposer, onRecharger }) {
  const [occupe, setOccupe] = useState("");           // identifiant de la pièce en cours de dépôt
  const [message, setMessage] = useState({});         // pièce -> { ok, texte }
  const [autreLibelle, setAutreLibelle] = useState("");

  const deposer = async (fichier, pieceCle, libelle) => {
    if (lectureSeule || typeof onDeposer !== "function") return;
    const cle = pieceCle || "autre";
    setOccupe(cle); setMessage((m) => ({ ...m, [cle]: null }));
    const r = await onDeposer(fichier, pieceCle, libelle);
    setOccupe("");
    if (!r?.ok) { setMessage((m) => ({ ...m, [cle]: { ok: false, texte: r?.texte || "Dépôt impossible pour le moment. Réessayez ou contactez votre conseiller." } })); return; }
    setMessage((m) => ({ ...m, [cle]: { ok: true, texte: "Merci, votre document est bien reçu. Votre conseiller le vérifie." } }));
    if (!pieceCle) setAutreLibelle("");
    if (typeof onRecharger === "function") await onRecharger();
  };

  if (etat === "erreur") return <div role="alert" className="pc-erreur">Impossible d'afficher les documents demandés pour le moment. Réessayez dans quelques instants ou contactez votre conseiller.</div>;
  if (etat !== "pret") return <div className="pc-info">Chargement des documents demandés…</div>;
  const deposeesPourPiece = (id) => depots.filter((x) => x.piece_cle === id);
  const autres = depots.filter((x) => !x.piece_cle);
  const Bouton = ({ cle, pieceCle, libelle, desactive, texte }) => (
    <label className="pc-btn pc-btn-or" style={{ opacity: occupe === cle || desactive ? .6 : 1, cursor: desactive ? "default" : "pointer" }}>
      {occupe === cle ? "Envoi en cours…" : texte}
      <input type="file" accept={ACCEPT} style={{ display: "none" }} disabled={!!occupe || desactive} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; deposer(f, pieceCle, libelle); }} />
    </label>
  );
  const Retour = ({ cle }) => message[cle] ? <div role={message[cle].ok ? "status" : "alert"} style={{ color: message[cle].ok ? C.vert : C.rouge, fontSize: 15, marginTop: 6 }}>{message[cle].texte}</div> : null;
  const ligneAutre = (x) => <div key={x.id} style={{ fontSize: 14, overflowWrap: "anywhere", color: (STATUT[x.statut] || [])[1] || C.doux, marginTop: 6 }}>{x.libelle} — {x.nom_fichier} — {(STATUT[x.statut] || [x.statut])[0]}{x.statut === "refuse" && x.motif ? ` : ${x.motif}` : ""}</div>;
  return (
    <div>
      <p style={{ margin: "0 0 12px", color: C.doux, fontSize: 15 }}>Envoyez ici les documents que votre conseiller vous demande (PDF, JPG ou PNG, 10 Mo au plus). Une photo prise avec votre téléphone convient. Seul votre conseiller peut les voir.</p>
      {demandees.length === 0 && <div className="pc-info" style={{ marginBottom: 12 }}>Votre conseiller ne vous a pas demandé de document pour le moment.</div>}
      {demandees.map((p) => (
        <div className="pc-ligne" key={p.id} style={{ alignItems: "flex-start" }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{p.label}</div>
            {deposeesPourPiece(p.id).map((x) => (
              <div key={x.id} style={{ fontSize: 14, overflowWrap: "anywhere", color: (STATUT[x.statut] || [])[1] || C.doux, marginTop: 3 }}>
                {x.nom_fichier} — {(STATUT[x.statut] || [x.statut])[0]}{x.depose_le ? `, le ${dateFr(x.depose_le)}` : ""}{x.taille ? ` (${taille(x.taille)})` : ""}
                {x.statut === "refuse" && x.motif ? ` : ${x.motif}` : ""}
              </div>))}
            <Retour cle={p.id} />
          </div>
          {!lectureSeule && <Bouton cle={p.id} pieceCle={p.id} libelle={p.label} texte={deposeesPourPiece(p.id).length ? "Déposer une autre version" : "Déposer"} />}
        </div>
      ))}
      {lectureSeule
        ? autres.length > 0 && <div style={{ borderTop: `1px solid ${C.bord}`, marginTop: 14, paddingTop: 12 }}>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>Autres documents envoyés</div>
            {autres.map(ligneAutre)}
          </div>
        : <div style={{ borderTop: `1px solid ${C.bord}`, marginTop: 14, paddingTop: 12 }}>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>Un autre document à nous envoyer ?</div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <input className="pc-input" style={{ flex: "1 1 220px", maxWidth: 340 }} placeholder="De quel document s'agit-il ?" value={autreLibelle} onChange={(e) => setAutreLibelle(e.target.value)} aria-label="Nature du document" />
              <Bouton cle="autre" pieceCle={null} libelle={autreLibelle} desactive={!autreLibelle.trim()} texte="Choisir le fichier" />
            </div>
            <Retour cle="autre" />
            {autres.map(ligneAutre)}
          </div>}
    </div>
  );
}
