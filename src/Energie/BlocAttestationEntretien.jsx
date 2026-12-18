// src/Energie/BlocAttestationEntretien.jsx — attestation d'entretien d'une
// intervention (projet Pôle Énergie, tâche 4.2), affichée sous chaque
// intervention d'entretien de la page « Interventions ».
//
// Montre l'état du délai de 15 jours (« à envoyer au plus tard le … »,
// « en retard », « envoyée le … à … »), l'adresse e-mail du client lue sur sa
// fiche, et, pour un entretien validé : « Télécharger le PDF », « Envoyer au
// client par e-mail » (relais e-mail existant de l'application, PDF joint),
// « Ouvrir dans ma messagerie » (mailto pré-rempli) et « Envoyée autrement… »
// (date saisie à la main). Chaque envoi s'inscrit au registre, sans
// modification ni suppression possibles.
//
// Calculs : attestationEntretien.mjs ; envoi et registre :
// attestationEntretienDonnees.js ; PDF : attestationEntretienRendu.js.
import React, { useState } from "react";
import { FileText, Mail, Send, CheckCircle2, AlertTriangle, Clock } from "lucide-react";
import { Icon } from "../ui";
import { FONT, RADIUS } from "../constants";
import { etatAttestation, adresseClient, modeleAttestation, courrielAttestation, lienMailto, erreursEnvoiManuel, attestationDisponible, ADRESSE_NON_RENSEIGNEE } from "./attestationEntretien.js";
import { envoyerAttestationParEmail, enregistrerEnvoi } from "./attestationEntretienDonnees.js";
import { telechargerAttestation } from "./attestationEntretienRendu.js";

const COULEURS = { a_faire: "#b45309", en_retard: "#ef4444", ok: "#16a34a", inconnu: "#64748b" };
const bouton = (T, couleur) => ({
  display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 10px", borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "inherit",
  fontSize: FONT.xs.size + 1, fontWeight: 700, border: `1px solid ${couleur || T?.border}`, background: "transparent", color: couleur || T?.text, textDecoration: "none",
});

/**
 * `envois` : registre lu (null = illisible) ; `contacts` : { clients, chantiers, erreur } ;
 * `documentsCoffre` : documents du coffre (null = illisible) ; `onEnvoye` : recharger le registre.
 */
export default function BlocAttestationEntretien({ T, intervention, equipement, envois, erreurEnvois = null, contacts, documentsCoffre, aujourdhui, auteur, peutEnvoyer, onEnvoye }) {
  const [encours, setEncours] = useState(null);
  const [message, setMessage] = useState(null);
  const [manuel, setManuel] = useState(null);   // null | { envoyee_le, destinataire }
  if (intervention?.type !== "entretien" || intervention?.statut === "rejetee") return null;

  if (envois === null) {
    return (
      <div data-attestation="illisible" style={{ fontSize: FONT.xs.size + 1, color: "#ef4444", marginTop: 6 }}>
        <Icon as={AlertTriangle} size={13} color="#ef4444" /> Attestation d'entretien : registre des envois illisible ({erreurEnvois || "erreur de lecture"}) — envoi non vérifiable, ne pas conclure qu'elle n'est pas partie.
      </div>
    );
  }
  const etat = etatAttestation(intervention, envois, aujourdhui);
  const couleur = COULEURS[etat.niveau] || T?.textSub;
  const icone = etat.niveau === "ok" ? CheckCircle2 : etat.niveau === "en_retard" ? AlertTriangle : Clock;
  const contactsLus = contacts && contacts.clients !== null && !contacts.erreur;
  const adresse = contactsLus ? adresseClient(equipement, contacts) : null;
  const adresseTexte = !contacts ? "adresse du client : lecture en cours…"
    : !contactsLus ? `adresse du client non lue (${contacts.erreur || "erreur de lecture"})`
    : adresse.email ? `adresse du client : ${adresse.email}` : adresse.texte;
  const disponible = attestationDisponible(intervention) && peutEnvoyer;
  const client = adresse?.client || null;
  const modele = disponible ? modeleAttestation({ intervention, equipement, client, documentsCoffre }) : null;
  const mailto = modele?.ok && adresse?.email ? lienMailto(adresse.email, courrielAttestation(modele.modele)) : null;

  const telecharger = async () => {
    setEncours("pdf"); setMessage(null);
    const r = await telechargerAttestation({ intervention, equipement, client, documentsCoffre });
    setEncours(null);
    if (r.erreur) setMessage({ erreur: true, texte: `PDF non produit : ${r.erreur}` });
  };
  const envoyer = async () => {
    if (!adresse?.email) return;
    if (!window.confirm(`Envoyer l'attestation d'entretien à ${adresse.email} ?`)) return;
    setEncours("email"); setMessage(null);
    const r = await envoyerAttestationParEmail({ intervention, equipement, client, documentsCoffre, email: adresse.email, aujourdhui, auteur });
    setEncours(null);
    if (!r.envoye) { setMessage({ erreur: true, texte: `E-mail non envoyé : ${r.erreur}` }); return; }
    if (r.erreur) {
      setMessage({ erreur: true, texte: `E-mail envoyé à ${adresse.email}, mais l'envoi n'a pas pu être enregistré (${r.erreur}) : saisissez-le avec « Envoyée autrement… » pour que le délai soit suivi.` });
      return;
    }
    setMessage({ erreur: false, texte: `Attestation envoyée à ${adresse.email}.` });
    onEnvoye?.();
  };
  const enregistrerManuel = async () => {
    const err = erreursEnvoiManuel(manuel, intervention, aujourdhui);
    if (err.length) { setMessage({ erreur: true, texte: `À corriger : ${err.join(" ; ")}.` }); return; }
    setEncours("manuel"); setMessage(null);
    const r = await enregistrerEnvoi({ interventionId: intervention.id, canal: "manuel", envoyeeLe: manuel.envoyee_le, destinataire: manuel.destinataire }, auteur);
    setEncours(null);
    if (r.erreur) { setMessage({ erreur: true, texte: `Non enregistré : ${r.erreur}` }); return; }
    setManuel(null);
    onEnvoye?.();
  };

  return (
    <div data-attestation={etat.code} style={{ marginTop: 6, padding: "6px 10px", borderRadius: RADIUS.md, border: `1px solid ${T?.border}`, fontSize: FONT.xs.size + 1 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        <Icon as={icone} size={13} color={couleur} />
        <b data-attestation-etat style={{ color: couleur }}>{etat.texte}</b>
        <span data-attestation-adresse style={{ color: adresse && !adresse.email ? "#b45309" : T?.textSub }}>— {adresseTexte}</span>
      </div>
      {disponible && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
          <button data-action="attestation-pdf" disabled={!!encours} onClick={telecharger} style={bouton(T)}>
            <Icon as={FileText} size={13} /> {encours === "pdf" ? "Production…" : "Télécharger le PDF"}
          </button>
          <button data-action="attestation-email" disabled={!!encours || !adresse?.email} onClick={envoyer} style={bouton(T, adresse?.email ? "#2563eb" : undefined)}
            title={adresse?.email ? "" : ADRESSE_NON_RENSEIGNEE}>
            <Icon as={Send} size={13} /> {encours === "email" ? "Envoi…" : adresse?.email ? "Envoyer au client par e-mail" : `Envoi impossible : ${adresse ? adresse.texte : "adresse non lue"}`}
          </button>
          {mailto && <a data-action="attestation-mailto" href={mailto} style={bouton(T)}><Icon as={Mail} size={13} /> Ouvrir dans ma messagerie</a>}
          {manuel === null && <button data-action="attestation-manuel" disabled={!!encours} onClick={() => setManuel({ envoyee_le: aujourdhui || "", destinataire: adresse?.email || "" })} style={bouton(T)}>Envoyée autrement…</button>}
        </div>
      )}
      {disponible && manuel !== null && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginTop: 6 }}>
          <span>Envoyée le</span>
          <input type="date" value={manuel.envoyee_le} onChange={(e) => setManuel({ ...manuel, envoyee_le: e.target.value })} style={{ padding: "4px 6px", borderRadius: RADIUS.md, border: `1px solid ${T?.border}`, background: T?.inputBg || T?.card, color: T?.text }} />
          <span>à</span>
          <input value={manuel.destinataire} placeholder="adresse ou « remise en main propre »" onChange={(e) => setManuel({ ...manuel, destinataire: e.target.value })} style={{ padding: "4px 6px", width: 240, borderRadius: RADIUS.md, border: `1px solid ${T?.border}`, background: T?.inputBg || T?.card, color: T?.text }} />
          <button data-action="attestation-manuel-enregistrer" disabled={!!encours} onClick={enregistrerManuel} style={bouton(T, "#16a34a")}>Enregistrer l'envoi</button>
          <button disabled={!!encours} onClick={() => setManuel(null)} style={bouton(T)}>Annuler</button>
        </div>
      )}
      {disponible && modele && !modele.ok && <div style={{ color: "#ef4444", marginTop: 4 }}>Attestation non productible : {modele.erreur}</div>}
      {documentsCoffre === null && disponible && <div style={{ color: "#b45309", marginTop: 4 }}>Coffre administratif illisible : le n° d'attestation de capacité s'imprimera « non renseigné ».</div>}
      {message && <div role="status" style={{ marginTop: 4, color: message.erreur ? "#ef4444" : "#16a34a" }}>{message.texte}</div>}
    </div>
  );
}
