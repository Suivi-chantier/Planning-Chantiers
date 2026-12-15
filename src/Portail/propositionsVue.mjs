// src/Portail/propositionsVue.mjs — logique PURE de la carte « Vos propositions d'investissement » de l'espace client.
//
// Aucun accès Supabase, aucune horloge (la date du jour arrive en paramètre), aucun effet de bord. Les lignes
// arrivent de la vue portail_propositions (champs présentables seulement, voir COLONNES_PROPOSITIONS), lue par
// PortailClient.jsx pour le client, ou par portail_apercu_client pour l'aperçu du bureau ; elles sont passées
// par etatSection() (portailVue.mjs).
//
// Règles (projet portail-client-invest, tâche 9) :
//   - le client ne voit QUE les propositions que son conseiller lui a envoyées, c'est-à-dire une version
//     d'opportunité VALIDÉE (la base refuse d'envoyer une version non validée) ;
//   - les chiffres sont ceux FIGÉS dans la version validée (libellé, valeur déjà mise en forme et nature, tels que
//     la fiche commerciale les affiche) : ce module ne recalcule ni ne reformate aucun montant ;
//   - chaque bloc de chiffres porte la mention « Estimations prévisionnelles, non garanties » ;
//   - adresse exacte seulement si la base la fournit (client sous mission signée) ; sinon la ville et le secteur ;
//   - une valeur « à confirmer » reste affichée comme telle, jamais comme un chiffre ;
//   - aucune proposition : « Votre conseiller vous présentera ici… » ; avant la recherche de biens, un texte qui le
//     dit (tâche 4a du lancement : un texte ne présuppose pas une étape pas commencée) ; erreur de lecture : affichée
//     comme une erreur ;
//   - une proposition dont la validité est dépassée le dit (elle n'est plus d'actualité), sans disparaître.

/** Colonnes lues dans la vue portail_propositions : les seules que le client peut recevoir. */
export const COLONNES_PROPOSITIONS = Object.freeze(["id", "envoye_le", "titre", "accroche", "description", "strategie", "ville", "secteur", "adresse",
  "points_forts", "indicateurs", "financement", "logements", "risques", "mentions", "valide_jusquau"]);

/** Mention portée par chaque bloc de chiffres (règle du projet : jamais retirée). */
export const MENTION_ESTIMATIONS = "Estimations prévisionnelles, non garanties";

export const TEXTES_PROPOSITIONS = Object.freeze({
  titre: "Vos propositions d'investissement",
  intro: "Les opportunités que votre conseiller a sélectionnées pour vous. Ouvrez une proposition pour en voir le détail.",
  chargement: "Chargement de vos propositions…",
  erreur: "Impossible d'afficher vos propositions pour le moment. Réessayez dans quelques instants.",
  vide: "Votre conseiller vous présentera ici les opportunités d'investissement retenues pour vous.",
  avantRecherche: "Les propositions d'investissement viendront après la recherche de biens : votre conseiller vous les présentera ici.",
  sansTitre: "Proposition d'investissement",
  detail: "Voir le détail",
  chiffres: "Chiffres clés",
  financement: "Plan de financement estimé",
  logements: "Logements",
  pointsForts: "Points forts",
  risques: "Points de vigilance",
  adresse: "Adresse du bien",
  lieu: "Situation",
  aConfirmer: "à confirmer",
  questions: "Une question ? Votre conseiller est à votre disposition.",
});

const texte = (v) => (typeof v === "string" ? v.trim() : "");
const liste = (v) => (Array.isArray(v) ? v : []);
const textes = (v) => liste(v).map(texte).filter(Boolean);
const dateIso = (v) => {
  const t = texte(v).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null;
};
const dateFrCourte = (iso) => (iso ? iso.split("-").reverse().join("/") : "");

/** Une ligne de chiffre : { libelle, valeur, nature } ; valeur absente ou « à confirmer » → « à confirmer ». */
function ligneChiffre(x, { avecType = false } = {}) {
  if (!x || typeof x !== "object") return null;
  const libelle = texte(x.libelle) || (avecType ? texte(x.type) : "");
  if (!libelle) return null;
  const brut = avecType ? texte(x.loyer) : texte(x.texte);
  const aConfirmer = x.aConfirmer === true || !brut;
  const type = avecType ? texte(x.type) : "";
  return {
    libelle: avecType && type && type !== libelle ? `${libelle} · ${type}` : libelle,
    valeur: aConfirmer ? TEXTES_PROPOSITIONS.aConfirmer : brut,
    // Nature figée à la validation (« réel », « estimé », « calculé ») ; jamais une clé technique.
    nature: aConfirmer || !/^[\p{L}][\p{L} '-]*$/u.test(texte(x.nature)) ? null : texte(x.nature),
    aConfirmer,
  };
}

/** Lieu lu par le client : adresse exacte si la base la donne (mission signée), sinon ville · secteur. */
export function lieuProposition(l = {}) {
  const adresse = texte(l.adresse);
  if (adresse) return { libelle: TEXTES_PROPOSITIONS.adresse, texte: adresse, exacte: true };
  const lieu = [texte(l.ville), texte(l.secteur)].filter(Boolean).join(" · ");
  return lieu ? { libelle: TEXTES_PROPOSITIONS.lieu, texte: lieu, exacte: false } : null;
}

/** Plus récente d'abord, puis identifiant : même ordre pour le client et l'aperçu. */
const ordre = (a, b) => String(b.envoye_le || "").localeCompare(String(a.envoye_le || "")) || String(a.id).localeCompare(String(b.id));

/** Texte d'une carte sans proposition : avant la recherche de biens, il le dit ; sinon texte historique. */
export function textePropositionsVide(repere) {
  return repere && repere.connu && repere.position?.recherche === "avant" ? TEXTES_PROPOSITIONS.avantRecherche : TEXTES_PROPOSITIONS.vide;
}

/**
 * Propositions à afficher.
 * @param section     résultat d'etatSection() sur la vue portail_propositions ; undefined = encore en chargement.
 * @param aujourdhui  date du jour "AAAA-MM-JJ" (sert à signaler une proposition arrivée à échéance).
 * @param repere      repereParcours() (ouEnEst.mjs) : choisit le texte d'une carte sans proposition ; absent = texte historique.
 * @returns { etat: "chargement" | "erreur" | "vide", texte }
 *        | { etat: "pret", propositions: [{ id, titre, accroche, description, strategie, lieu, chiffres, financement,
 *            logements, pointsForts, risques, mentions, recueLe, validite: { jusquau, depassee, texte } | null }] }
 */
export function propositionsRecues(section, aujourdhui = "", repere) {
  if (section === undefined || section === null || section.etat === "chargement") return { etat: "chargement", texte: TEXTES_PROPOSITIONS.chargement };
  if (section.etat === "erreur" || !Array.isArray(section.lignes)) return { etat: "erreur", texte: TEXTES_PROPOSITIONS.erreur };
  const lignes = section.lignes.filter((l) => l && l.id !== undefined && l.id !== null);
  if (!lignes.length) return { etat: "vide", texte: textePropositionsVide(repere) };
  const jour = dateIso(aujourdhui);
  const propositions = [...lignes].sort(ordre).map((l) => {
    const jusquau = dateIso(l.valide_jusquau);
    const depassee = !!(jusquau && jour && jusquau < jour);
    const mentions = textes(l.mentions);
    return {
      id: l.id,
      titre: texte(l.titre) || TEXTES_PROPOSITIONS.sansTitre,
      accroche: texte(l.accroche) || null,
      description: texte(l.description) || null,
      strategie: texte(l.strategie) || null,
      lieu: lieuProposition(l),
      chiffres: liste(l.indicateurs).map((x) => ligneChiffre(x)).filter(Boolean),
      financement: liste(l.financement).map((x) => ligneChiffre(x)).filter(Boolean),
      logements: liste(l.logements).map((x) => ligneChiffre(x, { avecType: true })).filter(Boolean),
      pointsForts: textes(l.points_forts),
      risques: textes(l.risques),
      // La mention prévisionnelle est toujours présente, même si la version n'en portait pas.
      mentions: mentions.some((m) => /pr[ée]visionnel/i.test(m)) ? mentions : [MENTION_ESTIMATIONS, ...mentions],
      recueLe: dateIso(l.envoye_le),
      validite: jusquau
        ? { jusquau, depassee, texte: depassee ? `Proposition arrivée à échéance le ${dateFrCourte(jusquau)} : votre conseiller peut vous en dire plus.` : `Proposition valable jusqu'au ${dateFrCourte(jusquau)}` }
        : null,
    };
  });
  return { etat: "pret", propositions };
}
