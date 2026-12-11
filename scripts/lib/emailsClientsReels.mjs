// scripts/lib/emailsClientsReels.mjs — exemples issus des tests, DONNÉES FICTIVES.
//
// Les 5 e-mails clients tels que les produit le CODE MIGRÉ de la tâche 14b
// (projet « Portail client Invest ») : on appelle les vraies fonctions de
// construction, avec des données inventées (« Alice Exemple », « Camille
// Exemple », 06 00 00 00 00, jetons « fictif »). Sert à l'aperçu
// (scripts/apercu-emails-clients.mjs → docs/projets/captures/portail-t14b/).
// Aucun e-mail n'est envoyé.

import { construireCourriel, lienPortail } from "../../supabase/functions/portail-inviter-client/invitation.mjs";
import { construireEmailPieces } from "../../src/Invest/crm/emailPieces.mjs";
import { construireEmailActionClient, construireEmailRelanceClient } from "../../supabase/functions/_partage/emailsMissionClient.mjs";
import { construireConfirmation } from "../../src/Invest/opportunites/emailsDemande.mjs";

const APP = "https://planning-chantiers.vercel.app";
const CLIENT = Object.freeze({ prenom: "Alice", nom: "Exemple" });
const ACTION = Object.freeze({
  action_title: "Signer la lettre de mission (exemple fictif)", step_label: "Signature", due_date: "2026-12-18",
  relance_rule: "J+2 puis J+5 si non reçue", document_drive_attendu: true, responsable: "Client",
});

export const EMAILS_CLIENTS_REELS = Object.freeze([
  { id: "1-invitation", libelle: "Invitation à l'espace client",
    construire: () => construireCourriel({ ...CLIENT, lien: lienPortail(APP, "jeton-fictif", "invite"), renvoi: false }) },
  { id: "2-nouvel-acces", libelle: "Invitation renvoyée (nouveau lien)",
    construire: () => construireCourriel({ ...CLIENT, lien: lienPortail(APP, "jeton-fictif", "recovery"), renvoi: true }) },
  { id: "3-pieces-a-transmettre", libelle: "Pièces à nous transmettre",
    construire: () => construireEmailPieces({ prenom: "Alice", pieces: ["Avis d'imposition (exemple fictif)", "Trois derniers bulletins de salaire (exemple fictif)", "Pièce d'identité (exemple fictif)"], signataire: "Camille Exemple" }) },
  { id: "4-action-a-traiter", libelle: "« Une action vous attend » (tâche dont le responsable est « Client »)",
    construire: () => construireEmailActionClient({ action: ACTION, client: CLIENT }) },
  { id: "5-rappel-echeance", libelle: "Relance quotidienne d'une tâche « Client » échue",
    construire: () => construireEmailRelanceClient({ action: ACTION, client: CLIENT, joursRetard: 2 }) },
  { id: "6-confirmation-demande", libelle: "Confirmation « Je suis intéressé » au prospect",
    construire: () => {
      const c = construireConfirmation({
        reponse: { titre: "Immeuble de 4 lots (exemple fictif)", reference_bien: "PFI-0000", ville: "Villefictive", secteur: "villefictive",
          coordonnees: { nom: "Camille Exemple", telephone: "0600000000", email: "camille.exemple@groupe-profero.com", whatsapp: "33600000000", lien_rdv: "https://calendar.app.google/exemple-fictif", source: "conseiller" } },
        referenceOpp: "OPP-0000-0000", prospect: { prenom: "Alice", nom: "Exemple" }, lienPage: `${APP}/o/jeton-fictif`,
      });
      return { sujet: c.subject, html: c.html, texte: c.text };
    } },
]);
