// api/_lib/opportuniteInteret.js — formulaire « Je suis intéressé » de la page
// publique d'une opportunité (tâche 18). Dossier _lib : non déployé en fonction.
//
// Surface PUBLIQUE : tout ce qui arrive est hostile jusqu'à preuve du contraire.
//  - le jeton de l'opportunité suit EXACTEMENT le contrôle de la lecture publique
//    (lirePagePublique) : même « introuvable » dans tous les cas de refus ;
//  - validation stricte (src/Invest/opportunites/demandePublique.mjs), texte de
//    consentement fabriqué ICI (le navigateur n'envoie qu'une case cochée) ;
//  - anti-spam : champ piège, délai minimal entre l'affichage et l'envoi
//    (horodatage signé HMAC), limite par IP et par opportunité ;
//  - l'adresse IP n'est JAMAIS conservée : seule son empreinte HMAC-SHA256 salée ;
//  - la réponse ne dit jamais si une personne existe déjà (ni dans les demandes,
//    ni dans le CRM) : même réponse « Merci, nous revenons vers vous. ».
//
// Tâche 3k réseaux : après l'enregistrement, confirmation au prospect et
// demande interne au conseiller par e-mail (api/_lib/opportuniteEmails.js).
// Tâche 7 réseaux : provenance `canal` (lien par réseau, `/o/<jeton>?c=linkedin`)
// revalidée par validerDemande (liste fermée, inconnue → « page ») et enregistrée
// avec la demande ; elle figure dans la demande interne, jamais dans la confirmation.
//
// Rien n'entre dans le CRM : la demande attend dans invest_opportunite_demandes
// (table fermée aux anonymes) jusqu'au geste « Rapprocher » d'un collaborateur.
const crypto = require("node:crypto");
const { envoyerEmailsDemande } = require("./opportuniteEmails");

/** Horodatage signé : `${ms}.${hmac}` ; la signature lie l'horodatage au jeton de l'opportunité. */
function signerHorodatage(cle, jeton, ms) {
  const sig = crypto.createHmac("sha256", cle).update(`${jeton}|${ms}`).digest("hex");
  return `${ms}.${sig}`;
}

/** @returns {"ok"|"trop_tot"|"expire"|"invalide"} */
function verifierHorodatage(cle, jeton, valeur, maintenantMs, { delaiMinMs, delaiMaxMs }) {
  if (typeof valeur !== "string" || !/^\d{10,16}\.[0-9a-f]{64}$/.test(valeur)) return "invalide";
  const [ms, sig] = valeur.split(".");
  const attendu = crypto.createHmac("sha256", cle).update(`${jeton}|${ms}`).digest("hex");
  const a = Buffer.from(sig, "hex"), b = Buffer.from(attendu, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return "invalide";
  const age = maintenantMs - Number(ms);
  if (age < 0 || age < delaiMinMs) return "trop_tot";
  if (age > delaiMaxMs) return "expire";
  return "ok";
}

/** Empreinte de l'adresse IP : HMAC-SHA256 avec un sel secret (variable d'environnement). L'IP en clair n'est jamais stockée. */
function hacherIp(sel, ip) {
  return crypto.createHmac("sha256", sel).update(String(ip || "inconnue")).digest("hex");
}

/**
 * Accès base par défaut (clé de service, côté serveur). Colonnes demandées
 * explicitement, jamais select(*).
 */
function creerDepot(admin) {
  return {
    async compterRecentes({ opportuniteId, ipHash, depuis }) {
      const base = () => admin.from("invest_opportunite_demandes").select("id", { count: "exact", head: true }).eq("opportunite_id", opportuniteId).gte("created_at", depuis);
      const [p, t] = await Promise.all([base().eq("ip_hash", ipHash), base()]);
      if (p.error || t.error) throw new Error("lecture impossible");
      return { parIp: p.count || 0, total: t.count || 0 };
    },
    async enAttente(opportuniteId) {
      const { data, error } = await admin.from("invest_opportunite_demandes").select("email,telephone")
        .eq("opportunite_id", opportuniteId).eq("statut", "nouvelle").order("created_at", { ascending: false }).limit(100);
      if (error) throw new Error("lecture impossible");
      return data || [];
    },
    async inserer(ligne) {
      const { error } = await admin.from("invest_opportunite_demandes").insert(ligne);
      if (!error) return;
      // Tâche 7 réseaux : colonne `canal` absente (migration pas encore appliquée) → la demande
      // est enregistrée quand même, sans sa provenance (affichée « Page »). Jamais perdue pour ça.
      if (ligne && "canal" in ligne && /canal/i.test(String(error.message || ""))) {
        const { canal, ...sansCanal } = ligne; // eslint-disable-line no-unused-vars
        const r = await admin.from("invest_opportunite_demandes").insert(sansCanal);
        if (!r.error) { console.warn("[opportunite-publique] colonne canal absente : demande enregistrée sans provenance"); return; }
      }
      throw new Error("insertion impossible");
    },
    // ── E-mails de la demande (tâche 3k réseaux) : api/_lib/opportuniteEmails.js ──
    /** Référence de l'opportunité (« OPP-2026-0003 ») pour l'objet des e-mails. */
    async contexteEmail(opportuniteId) {
      const { data, error } = await admin.from("invest_opportunites").select("reference").eq("id", opportuniteId).maybeSingle();
      if (error) throw new Error("lecture impossible");
      return (data && data.reference) || "";
    },
    /**
     * Confirmations déjà envoyées à cette adresse pour cette opportunité depuis `depuis`.
     * Colonnes de suivi absentes (migration pas encore appliquée) : repli prudent
     * sur toute autre demande de la même adresse dans la fenêtre.
     */
    async confirmationsRecentes({ opportuniteId, email, depuis, sauf }) {
      const base = () => admin.from("invest_opportunite_demandes").select("id", { count: "exact", head: true }).eq("opportunite_id", opportuniteId).eq("email", email).neq("id", sauf);
      const r = await base().gte("confirmation_envoyee_le", depuis);
      if (!r.error) return r.count || 0;
      const repli = await base().gte("created_at", depuis);
      if (repli.error) throw new Error("lecture impossible");
      return repli.count || 0;
    },
    /** Résultat des envois sur la ligne de la demande ; false si l'écriture est refusée (jamais d'exception). */
    async ecrireSuivi(id, champs) {
      const { error } = await admin.from("invest_opportunite_demandes").update(champs).eq("id", id);
      return !error;
    },
    // Notification interne (la cloche de l'application) : meilleur effort, jamais bloquante.
    async notifier(opportuniteId) {
      const { data: opp, error } = await admin.from("invest_opportunites").select("reference,consultant_id").eq("id", opportuniteId).maybeSingle();
      if (error || !opp || !opp.consultant_id) return false;
      const { data: u } = await admin.from("utilisateurs").select("nom,email").eq("id", opp.consultant_id).maybeSingle();
      const destinataire = (u && (u.nom || String(u.email || "").split("@")[0])) || "";
      if (!destinataire) return false;
      const { error: e2 } = await admin.from("invest_action_notifications").insert({
        recipient: destinataire,
        title: "Nouvelle demande depuis la page d'une opportunité",
        message: `Une personne s'est montrée intéressée par l'opportunité ${opp.reference || ""}. Ouvrez l'opportunité, section « Demandes reçues », pour la traiter.`.replace(/\s+/g, " "),
        linked_entity_type: null, linked_entity_id: null, priority: "normal", status: "unread", source_module: "invest", created_by: "Page opportunité",
      });
      return !e2;
    },
  };
}

/**
 * Cœur du traitement d'un envoi. Renvoie { statut, corps } — jamais d'exception
 * vers l'appelant, jamais de donnée du visiteur dans la réponse.
 */
async function traiterEnvoi({ corps, jeton, lecture, mod, depot, cles, maintenantMs, ip, userAgent, emails = null }) {
  const demandeMod = mod.demande;
  if (demandeMod.piegeRempli(corps)) return { statut: 200, corps: { ok: true, message: demandeMod.MESSAGE_MERCI } }; // le robot croit avoir réussi

  const horo = verifierHorodatage(cles.hmac, jeton, corps && corps.t, maintenantMs, { delaiMinMs: demandeMod.DELAI_MIN_MS, delaiMaxMs: demandeMod.DELAI_MAX_MS });
  if (horo === "trop_tot") return { statut: 400, corps: { erreur: "trop_rapide" } };
  if (horo !== "ok") return { statut: 400, corps: { erreur: "formulaire_expire" } };

  const v = demandeMod.validerDemande(corps);
  // Refus 400, rien d'écrit : nom, prénom, e-mail ET téléphone obligatoires (tâche 3j réseaux).
  // Messages fabriqués par le module de validation, jamais d'écho de la saisie.
  if (!v.ok) return { statut: 400, corps: { erreur: "invalide", champs: v.champs, messages: v.messages, message: demandeMod.resumeErreurs(v.champs) } };

  const texte = demandeMod.texteConsentement(lecture.reponse.coordonnees && lecture.reponse.coordonnees.email);
  if (!texte) return { statut: 503, corps: { erreur: "indisponible" } };

  const ipHash = hacherIp(cles.sel, ip);
  const demandeId = crypto.randomUUID(); // connu avant l'insertion : sert au suivi des e-mails
  const depuis = new Date(maintenantMs - demandeMod.FENETRE_LIMITE_MS).toISOString();
  try {
    const limite = demandeMod.motifLimite(await depot.compterRecentes({ opportuniteId: lecture.opportuniteId, ipHash, depuis }));
    if (limite) return { statut: 429, corps: { erreur: "trop_de_demandes" } };
    // Même personne déjà en attente : on n'ajoute rien, et la réponse est la même.
    if (demandeMod.estDoublonEnAttente(v.demande, await depot.enAttente(lecture.opportuniteId))) return { statut: 200, corps: { ok: true, message: demandeMod.MESSAGE_MERCI } };
    await depot.inserer({
      id: demandeId, opportunite_id: lecture.opportuniteId, ...v.demande,
      consentement_texte: texte, consentement_le: new Date(maintenantMs).toISOString(),
      ip_hash: ipHash, user_agent: demandeMod.userAgentCourt(userAgent), statut: "nouvelle",
    });
  } catch { return { statut: 503, corps: { erreur: "indisponible" } }; }

  try { await depot.notifier(lecture.opportuniteId); } catch { /* la demande est enregistrée : l'affichage dans l'application suffit */ }

  // Tâche 3k réseaux : e-mails APRÈS l'enregistrement. Un échec n'annule rien :
  // il est écrit sur la demande et visible dans « Demandes reçues ».
  let confirmationEnvoyee = false;
  if (emails && mod.emails && typeof depot.ecrireSuivi === "function") {
    try {
      const r = await envoyerEmailsDemande({ mod, lecture, jeton, demandeId, demande: v.demande, maintenantMs, depot, config: emails });
      confirmationEnvoyee = r.confirmationEnvoyee;
    } catch { console.warn("[opportunite-publique] e-mails de la demande non envoyés", demandeId); }
  }
  return { statut: 200, corps: { ok: true, message: confirmationEnvoyee ? demandeMod.MESSAGE_MERCI_CONFIRMATION : demandeMod.MESSAGE_MERCI } };
}

module.exports = { signerHorodatage, verifierHorodatage, hacherIp, creerDepot, traiterEnvoi };
