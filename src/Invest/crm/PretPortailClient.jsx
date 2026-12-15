// src/Invest/crm/PretPortailClient.jsx — fiche client Invest (bureau) : pastille « Prêt pour le portail » /
// « N points manquants », qui déplie la liste de contrôle (projet lancement-portail-client, tâche 1).
//
// Vue COLLABORATEURS seulement : jamais montrée au client, aucune écriture, aucun e-mail. Les règles sont
// dans pretPortail.mjs (module pur) ; la lecture est celle du tableau « Préparation du lancement »
// (pretPortailChargement.js, tâche 2) : la pastille et le tableau disent exactement la même chose.
//   - carte du conseiller lisible par un administrateur seulement : pour un autre rôle, le point est
//     « vérifiable par un administrateur », jamais « carte vide » ;
//   - sans droit sur l'étude patrimoniale, la liste vide n'est pas prise pour « aucune pièce demandée ».
// Une lecture en erreur rend le point « illisible », jamais « rempli » ni « manquant ».
import React, { useEffect, useState } from "react";
import { supabase } from "../../supabase";
import { pretPortailListe, LIBELLES_ETAT_POINT } from "./pretPortail.js";
import { chargerPretPortail } from "./pretPortailChargement.js";
import { Pastille, Discret, VERT, ORANGE, ROUGE, GRIS, BLEU } from "./ui";

export const COULEUR_CLIENT = { pret: VERT, pas_pret: ROUGE, a_verifier: ORANGE, hors_lancement: GRIS };
export const POINT = {
  ok: { signe: "✓", couleur: VERT, texte: LIBELLES_ETAT_POINT.ok },
  sans_objet: { signe: "–", couleur: GRIS, texte: LIBELLES_ETAT_POINT.sans_objet },
  manque: { signe: "✗", couleur: ROUGE, texte: LIBELLES_ETAT_POINT.manque },
  a_confirmer: { signe: "?", couleur: ORANGE, texte: LIBELLES_ETAT_POINT.a_confirmer },
  illisible: { signe: "?", couleur: ORANGE, texte: LIBELLES_ETAT_POINT.illisible },
};

/**
 * @param clientId    client de la fiche
 * @param aujourdhui  « AAAA-MM-JJ »
 * @param rev         compteur de rechargement de la fiche
 */
export default function PretPortailClient({ T, clientId, profil, aujourdhui, rev = 0 }) {
  const [ouvert, setOuvert] = useState(false);
  const [lecture, setLecture] = useState(null); // null = chargement ; { erreur, resultat }
  const role = profil?.role || null;

  useEffect(() => {
    if (!clientId) return undefined;
    let actif = true;
    setLecture(null);
    chargerPretPortail({ supabase, clientId, role }).then(({ erreur, entrees }) => {
      if (!actif) return;
      setLecture(erreur ? { erreur, resultat: null } : { erreur: null, resultat: pretPortailListe({ ...entrees, aujourdhui })[0] || null });
    }, (e) => { if (actif) setLecture({ erreur: e?.message || "lecture impossible", resultat: null }); });
    return () => { actif = false; };
  }, [clientId, role, aujourdhui, rev]);

  const resultat = lecture?.resultat || null;
  const client = clientId;
  if (!client) return null;
  const entete = (pastille, bouton = null) => (
    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <span style={{ fontSize: 13, fontWeight: 800, color: T.text }}>Portail client</span>
      {pastille}
      {bouton}
    </div>
  );
  const cadre = (contenu) => (
    <div style={{ background: T.surface || T.card, borderRadius: 12, padding: "10px 14px", boxShadow: T.shadowSm, marginBottom: 14 }}>{contenu}</div>
  );

  if (lecture?.erreur || (lecture && !resultat)) {
    return cadre(entete(<Pastille couleur={ORANGE}>Non vérifiable</Pastille>, <Discret T={T}>Lecture impossible ({lecture.erreur || "client introuvable"}) : impossible de dire si la fiche est prête pour le portail.</Discret>));
  }
  if (!resultat) return cadre(entete(<Pastille couleur={GRIS}>Vérification…</Pastille>));

  const couleur = COULEUR_CLIENT[resultat.etat] || GRIS;
  const bouton = (
    <button type="button" className="inv-btn inv-btn-sm" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)}>
      {ouvert ? "Masquer la liste" : "Voir la liste de contrôle"}
    </button>
  );
  return cadre(
    <>
      {entete(<Pastille couleur={couleur} titre="Liste de contrôle avant l'invitation du client à son espace">{resultat.titre}</Pastille>, bouton)}
      {ouvert && (
        <div style={{ marginTop: 10 }}>
          <Discret T={T} style={{ marginBottom: 8 }}>
            {resultat.etat === "hors_lancement"
              ? "Aucun dossier en cours : ce client n'est pas concerné par le lancement du portail pour le moment."
              : "Ce que le client verrait le jour de son invitation. Un client n'est invité que si sa fiche est prête. Rien n'est envoyé au client depuis cette liste."}
          </Discret>
          <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
            {resultat.points.map((p) => {
              const s = POINT[p.etat] || POINT.illisible;
              return (
                <li key={p.cle} style={{ display: "flex", gap: 10, padding: "7px 0", borderTop: `1px solid ${T.border}` }}>
                  <span aria-hidden="true" style={{ color: s.couleur, fontWeight: 900, width: 16, textAlign: "center", flexShrink: 0 }}>{s.signe}</span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 800, color: T.text }}>
                      {p.libelle} <span style={{ fontWeight: 700, color: s.couleur, fontSize: 12 }}>· {s.texte}</span>
                    </div>
                    <div style={{ fontSize: 12.5, color: T.textSub, overflowWrap: "anywhere" }}>{p.detail}</div>
                    {p.qui && p.etat !== "ok" && p.etat !== "sans_objet" && (
                      <div style={{ fontSize: 12.5, color: BLEU, fontWeight: 700 }}>Qui agit : {p.qui}</div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
