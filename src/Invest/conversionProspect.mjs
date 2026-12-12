// Conversion prospect → client CRM — logique pure (aucun accès Supabase).
//
// 1. Conversion ≠ signature. Convertir un prospect crée une fiche client ; ce n'est pas
//    la signature d'un contrat. Or `invest_clients.date_signature` alimente le score
//    « contrat signé », le filtre « signés », le Suivi financier par mois, le tableau de
//    bord et Finance. Les charges utiles de conversion n'écrivent donc JAMAIS cette date :
//    elle se renseigne par une action explicite sur la fiche client.
// 2. Reprise sans doublon. La création du client et le marquage du prospect sont deux
//    écritures séparées. Le client porte `strategie_data.prospect_id` : après un échec
//    entre les deux, une relance retrouve ce client et le rattache au lieu d'en créer un autre.

/** Ce que la conversion doit faire pour ce prospect, d'après ce que l'on sait déjà. */
export function decisionConversion({ prospect, clientLie, clientIssuDuProspect }) {
  if (prospect?.converted_client_id && clientLie?.id) {
    return { action: "deja_converti", clientId: clientLie.id };
  }
  if (clientIssuDuProspect?.id) {
    return { action: "rattacher", clientId: clientIssuDuProspect.id, mode: "repris après interruption" };
  }
  return { action: "chercher_ou_creer" };
}

/** Vrai si ce client a été créé par la conversion de ce prospect. */
export function clientIssuDe(client, prospectId) {
  return !!client && !!prospectId && String(client?.strategie_data?.prospect_id || "") === String(prospectId);
}

/**
 * Charges utiles de création du client, de la plus complète à la plus pauvre
 * (la table n'a pas de schéma versionné : on retombe sur la suivante si une colonne manque).
 * Aucune ne contient `date_signature`.
 */
export function chargesUtilesClient(p, { prospectId, auteur }) {
  const base = { nom: p.nom || "", prenom: p.prenom || "" };
  return [
    {
      ...base,
      telephone: p.telephone || "",
      email: p.email || "",
      source: p.source || "CRM Prospection",
      statut: "actif",
      budget: p.budget_global || null,
      strategie_data: {
        origine: "CRM Prospection",
        prospect_id: prospectId,
        objectif: p.objectif || "",
        budget_max: p.budget_global || null,
        zones: p.zone_recherche || "",
        honoraires_estimes_ht: p.honoraires_estimes_ht || null,
        responsable: p.responsable || "",
        remarques: p.commentaire || "",
      },
      notes: [
        "Créé depuis le CRM Prospection.",
        p.objectif ? `Objectif : ${p.objectif}` : null,
        p.zone_recherche ? `Zone : ${p.zone_recherche}` : null,
        p.commentaire ? `Note prospection : ${p.commentaire}` : null,
      ].filter(Boolean).join("\n"),
      created_by: auteur,
    },
    { ...base, telephone: p.telephone || "", email: p.email || "", source: p.source || "CRM Prospection", budget: p.budget_global || null },
    { ...base, telephone: p.telephone || "", email: p.email || "" },
    { ...base },
  ];
}

/** Champs écrits sur le prospect à la conversion : la date de signature n'est jamais inventée. */
export function champsProspectConverti({ clientId, convertedAt, auteur, dateSignatureExistante }) {
  return {
    statut: "converti",
    converted_client_id: clientId,
    converted_at: convertedAt,
    date_signature: dateSignatureExistante || null,
    updated_by: auteur,
  };
}
