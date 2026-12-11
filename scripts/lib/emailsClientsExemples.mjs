// scripts/lib/emailsClientsExemples.mjs — exemples issus des tests, DONNÉES FICTIVES.
//
// Un exemple par e-mail client recensé à l'inventaire de la tâche 14a
// (docs/projets/portail-client-invest.md, « Inventaire des e-mails clients »),
// reformulé dans le modèle unique (supabase/functions/_partage/emailClientModele.mjs).
// Sert à l'aperçu (scripts/apercu-emails-clients.mjs) et au contrôle
// (scripts/verif-email-client-modele.mjs). Aucun nom, adresse, lien ou numéro
// de ce fichier n'existe : « Alice Exemple », « Camille Exemple », 06 00 00 00 00,
// liens « exemple-fictif ».
//
// Les textes sont une PROPOSITION pour la tâche 14b : la migration des vrais
// e-mails reprendra ces formulations ou les ajustera, avec démonstration.

const APP = "https://planning-chantiers.vercel.app";

export const CONSEILLER_FICTIF = Object.freeze({
  nom: "Camille Exemple",
  telephone: "06 00 00 00 00",
  email: "camille.exemple@groupe-profero.com",
  whatsapp: "33600000000",
  lienRdv: "https://calendar.app.google/exemple-fictif",
});

const RAISON_ESPACE = "Vous recevez cet e-mail parce que vous êtes accompagné par Profero Invest et que votre conseiller vous a ouvert un espace client.";

export const EXEMPLES_EMAILS_CLIENTS = Object.freeze([
  {
    id: "1-invitation",
    inventaire: "Invitation à l'espace client (fonction portail-inviter-client, messagerie Apps Script)",
    params: {
      sujet: "Votre espace client Profero Invest",
      surtitre: "Votre espace client",
      titre: "Bienvenue dans votre espace client",
      apercu: "Choisissez votre mot de passe pour suivre votre projet.",
      salutation: "Bonjour Alice,",
      paragraphes: [
        "Votre conseiller Profero Invest vous ouvre votre espace client : vous y suivrez l'avancement de votre accompagnement, retrouverez les documents qu'il partage avec vous et pourrez lui écrire.",
        "Cliquez sur le bouton ci-dessous pour choisir votre mot de passe. Ce lien est personnel, à usage unique et valable peu de temps ; s'il a expiré, demandez simplement un nouvel envoi à votre conseiller.",
      ],
      bouton: { libelle: "Choisir mon mot de passe", lien: `${APP}/espace-client?token_hash=exemple-fictif&type=invite` },
      signature: ["À très bientôt,", "L'équipe Profero Invest"],
      conseiller: CONSEILLER_FICTIF,
      raisonEnvoi: RAISON_ESPACE,
      mentions: ["Si vous n'êtes pas à l'origine de cette demande, ignorez simplement ce message."],
    },
  },
  {
    id: "2-nouvel-acces",
    inventaire: "Invitation renvoyée : nouveau lien d'accès (même fonction, cas « renvoi »)",
    params: {
      sujet: "Votre accès à l'espace client Profero Invest",
      surtitre: "Votre espace client",
      titre: "Votre nouveau lien d'accès",
      apercu: "Un nouveau lien pour accéder à votre espace client.",
      salutation: "Bonjour Alice,",
      paragraphes: [
        "Voici un nouveau lien pour accéder à votre espace client Profero Invest.",
        "Cliquez sur le bouton ci-dessous pour choisir votre mot de passe. Ce lien est personnel, à usage unique et valable peu de temps.",
      ],
      bouton: { libelle: "Choisir mon mot de passe", lien: `${APP}/espace-client?token_hash=exemple-fictif&type=recovery` },
      conseiller: CONSEILLER_FICTIF,
      raisonEnvoi: RAISON_ESPACE,
      mentions: ["Si vous n'êtes pas à l'origine de cette demande, ignorez simplement ce message."],
    },
  },
  {
    id: "3-pieces-a-transmettre",
    inventaire: "Pièces à nous transmettre (fiche client → Documents, Resend via /api/send-email)",
    params: {
      sujet: "Profero Invest — pièces à nous transmettre",
      surtitre: "Votre dossier",
      titre: "Quelques pièces pour avancer",
      apercu: "3 pièces à nous transmettre pour faire avancer votre dossier.",
      salutation: "Bonjour Alice,",
      paragraphes: [
        "Pour faire avancer votre dossier, pourriez-vous nous transmettre les pièces suivantes :",
        { liste: ["Avis d'imposition 2025 (fictif)", "Trois derniers bulletins de salaire (fictif)", "Relevé de compte du mois dernier (fictif)"] },
        "Vous pouvez les déposer dans votre espace client, ou simplement répondre à ce message avec les documents en pièce jointe.",
      ],
      bouton: { libelle: "Déposer mes pièces", lien: `${APP}/espace-client` },
      signature: ["Merci d'avance,", "Camille Exemple", "Profero Invest"],
      conseiller: CONSEILLER_FICTIF,
      raisonEnvoi: "Vous recevez cet e-mail parce que votre conseiller Profero Invest prépare votre dossier et a besoin de ces pièces.",
    },
  },
  {
    id: "4-action-a-traiter",
    inventaire: "« Action à traiter » d'une tâche dont le responsable est « Client » (send-mission-email) — aujourd'hui e-mail interne tutoyé ; version client si 14b choisit de le couvrir plutôt que de l'interdire",
    params: {
      sujet: "Profero Invest — une étape vous attend",
      surtitre: "Votre projet avance",
      titre: "Une étape vous attend",
      apercu: "Signature de la lettre de mission, avant le 18/12/2026.",
      salutation: "Bonjour Alice,",
      paragraphes: [
        "Votre projet avance. Pour passer à l'étape suivante, nous avons besoin de vous :",
        { liste: ["Signature de la lettre de mission (exemple fictif)", "À faire de préférence avant le 18/12/2026"] },
        "Tout est expliqué dans votre espace client. Une question ? Votre conseiller vous répond sous 72 h ouvrées.",
      ],
      bouton: { libelle: "Ouvrir mon espace client", lien: `${APP}/espace-client` },
      conseiller: CONSEILLER_FICTIF,
      raisonEnvoi: "Vous recevez cet e-mail parce qu'une étape de votre accompagnement Profero Invest attend une action de votre part.",
    },
  },
  {
    id: "5-rappel-echeance",
    inventaire: "Relance quotidienne d'une tâche échue « Client » (send-mission-daily-reminders, API Gmail, code absent du dépôt) — version client si 14b choisit de la couvrir",
    params: {
      sujet: "Profero Invest — petit rappel",
      surtitre: "Votre projet",
      titre: "Un petit rappel",
      apercu: "Signature de la lettre de mission : la date prévue est passée.",
      salutation: "Bonjour Alice,",
      paragraphes: [
        "La date prévue pour l'étape ci-dessous est passée. Pas d'inquiétude : dites-nous simplement où vous en êtes.",
        { liste: ["Signature de la lettre de mission (exemple fictif) — prévue le 18/12/2026"] },
        { note: "Si c'est déjà fait, ignorez ce message : votre conseiller mettra votre dossier à jour." },
      ],
      bouton: { libelle: "Ouvrir mon espace client", lien: `${APP}/espace-client` },
      conseiller: CONSEILLER_FICTIF,
      raisonEnvoi: "Vous recevez cet e-mail parce qu'une étape de votre accompagnement Profero Invest attend une action de votre part. Un seul rappel par jour au plus.",
    },
  },
  {
    id: "6-confirmation-demande",
    inventaire: "Confirmation « Je suis intéressé » envoyée à un prospect depuis la page publique d'une opportunité (Resend, api/_lib/opportuniteEmails.js) — ajoutée le 10/12, après l'inventaire du 09/12 ; à trancher en 14b",
    params: {
      sujet: "Votre demande — Immeuble de 4 lots (exemple fictif) (réf. OPP-0000-0000)",
      surtitre: "Votre demande",
      titre: "Merci pour votre intérêt",
      apercu: "Votre conseiller vous recontacte rapidement.",
      salutation: "Bonjour Alice Exemple,",
      paragraphes: [
        "Nous avons bien reçu votre demande concernant l'opportunité :",
        { liste: ["Immeuble de 4 lots (exemple fictif)", "réf. OPP-0000-0000 · bien PFI-0000", "Ville fictive"] },
        "Camille Exemple, votre conseiller, vous recontacte rapidement.",
      ],
      bouton: { libelle: "Revoir l'opportunité", lien: `${APP}/o/exemple-fictif` },
      conseiller: CONSEILLER_FICTIF,
      raisonEnvoi: "Vous recevez cet e-mail parce que vous avez demandé à être recontacté au sujet d'une opportunité Profero Invest.",
      mentions: [
        "Les rentabilités, loyers et cash-flows présentés sont des estimations prévisionnelles établies sur des hypothèses, non garanties ; ils ne constituent pas une garantie de résultat.",
        "Vos informations sont utilisées uniquement pour vous recontacter au sujet de cette opportunité. Elles sont conservées 3 ans après notre dernier contact, puis supprimées. Vous pouvez demander l'accès à vos données ou leur suppression à tout moment en écrivant à camille.exemple@groupe-profero.com.",
      ],
    },
  },
]);
