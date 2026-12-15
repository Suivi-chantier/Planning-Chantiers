// src/Invest/crm/PretPortailClient.jsx — fiche client Invest (bureau) : pastille « Prêt pour le portail » /
// « N points manquants », qui déplie la liste de contrôle (projet lancement-portail-client, tâche 1).
//
// Vue COLLABORATEURS seulement : jamais montrée au client, aucune écriture, aucun e-mail. Les règles sont
// dans pretPortail.mjs (module pur) ; ici, seulement les lectures qui manquent à la fiche :
//   - biens proposés au client (invest_propositions : statut, case « Montrer au client », motif) ;
//   - carte du conseiller du dossier (invest_conseiller_cartes : lisible par un administrateur seulement ;
//     pour un autre rôle, le point est « vérifiable par un administrateur », jamais « carte vide ») ;
//   - droit de lire l'étude patrimoniale (invest_peut_voir('structuration')) : sans ce droit, la fiche
//     reçoit une liste vide, qu'on ne doit pas prendre pour « aucune pièce demandée ».
// Une lecture en erreur rend le point « illisible », jamais « rempli » ni « manquant ».
import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../../supabase";
import { pretPourPortail } from "./pretPortail.js";
import { peutLireCarteConseiller } from "../opportunites/supports/carteConseiller.js";
import { Pastille, Discret, VERT, ORANGE, ROUGE, GRIS, BLEU } from "./ui";

const COULEUR_CLIENT = { pret: VERT, pas_pret: ROUGE, a_verifier: ORANGE, hors_lancement: GRIS };
const POINT = {
  ok: { signe: "✓", couleur: VERT, texte: "Fait" },
  sans_objet: { signe: "–", couleur: GRIS, texte: "Pas encore attendu" },
  manque: { signe: "✗", couleur: ROUGE, texte: "Manque" },
  a_confirmer: { signe: "?", couleur: ORANGE, texte: "À confirmer" },
  illisible: { signe: "?", couleur: ORANGE, texte: "Non vérifiable" },
};
const STATUTS_EN_COURS = ["ouvert", "actif", "suspendu"];

/** Lecture Supabase → { data, error } même si la promesse échoue. */
const lire = (requete) => Promise.resolve(requete).then((r) => r, (e) => ({ data: null, error: { message: e?.message || "lecture impossible" } }));

/**
 * @param donnees  données déjà chargées par la fiche (client, dossiers, etapes, utilisateurs, structuration,
 *                 dossiersIllisibles, structurationIllisible)
 * @param aujourdhui  « AAAA-MM-JJ »
 */
export default function PretPortailClient({ T, donnees, profil, aujourdhui, rev = 0 }) {
  const [ouvert, setOuvert] = useState(false);
  const [extra, setExtra] = useState(null); // null = chargement ; { propositions, carte, lectures }
  const client = donnees?.client;
  const dossier = (donnees?.dossiers || []).find((d) => STATUTS_EN_COURS.includes(d.statut)) || null;
  const conseillerId = dossier?.conseiller_id || null;
  const lireCarte = peutLireCarteConseiller(profil?.role);

  useEffect(() => {
    if (!client?.id) return undefined;
    let actif = true;
    setExtra(null);
    Promise.all([
      lire(supabase.from("invest_propositions").select("id,statut,montrer_client,motif_ecart").eq("client_id", client.id)),
      lireCarte && conseillerId
        ? lire(supabase.from("invest_conseiller_cartes").select("photo,telephone_pro,whatsapp,lien_rdv").eq("utilisateur_id", conseillerId).maybeSingle())
        : Promise.resolve({ data: null, error: null }),
      lire(supabase.rpc("invest_peut_voir", { page: "structuration" })),
    ]).then(([p, k, s]) => {
      if (!actif) return;
      setExtra({
        propositions: p.error ? null : (p.data || []),
        carte: k.error ? null : k.data || null,
        lectures: { propositions: !p.error, carte: lireCarte && !k.error, pieces: !s.error && s.data === true },
      });
    });
    return () => { actif = false; };
  }, [client?.id, conseillerId, lireCarte, rev]);

  const resultat = useMemo(() => {
    if (!donnees || !extra || donnees.dossiersIllisibles) return null;
    return pretPourPortail({
      client: donnees.client, dossiers: donnees.dossiers, etapes: donnees.etapes, utilisateurs: donnees.utilisateurs,
      structuration: donnees.structuration, propositions: extra.propositions, carte: extra.carte,
      lectures: { ...extra.lectures, pieces: extra.lectures.pieces && !donnees.structurationIllisible }, aujourdhui,
    });
  }, [donnees, extra, aujourdhui]);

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

  if (donnees.dossiersIllisibles) {
    return cadre(entete(<Pastille couleur={ORANGE}>Non vérifiable</Pastille>, <Discret T={T}>Dossiers illisibles : impossible de dire si la fiche est prête pour le portail.</Discret>));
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
