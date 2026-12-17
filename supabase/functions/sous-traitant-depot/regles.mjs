// supabase/functions/sous-traitant-depot/regles.mjs — règles PURES du dépôt de fichiers par un
// sous-traitant (photos, factures, documents ; projet « Chantiers sous-traités », tâche 13).
// Aucun réseau, aucune base, aucune horloge. Testées dans Node par scripts/verif-envois-sous-traitant.mjs ;
// importées par index.ts. Le chemin du fichier n'est JAMAIS choisi ici ni par le sous-traitant :
// la base le fabrique (sous_traitant_preparer_depot).

/** Tailles maximales (mêmes valeurs que sous_traitant_preparer_depot). */
export const TAILLE_MAX = Object.freeze({ photo: 10 * 1024 * 1024, facture: 20 * 1024 * 1024, document: 20 * 1024 * 1024 });
export const NATURES = Object.freeze(["photo", "facture", "document"]);
export const TYPES_DOCUMENT = Object.freeze(["decennale", "urssaf", "kbis", "attestation", "autre"]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const estUuid = (v) => UUID.test(String(v || ""));

export const extension = (nom) => {
  const m = String(nom || "").toLowerCase().match(/\.([a-z0-9]{1,5})$/);
  return m ? m[1] : "";
};

/** Les premiers octets du fichier doivent correspondre au type annoncé (le nom ne prouve rien). */
export function signatureValide(octets, ext) {
  const b = Array.from(octets || []);
  const debute = (sig) => sig.every((v, i) => b[i] === v);
  if (ext === "pdf") return debute([0x25, 0x50, 0x44, 0x46, 0x2d]);                       // %PDF-
  if (ext === "png") return debute([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (ext === "jpg" || ext === "jpeg") return debute([0xff, 0xd8, 0xff]);
  return false;
}

/**
 * Demande « préparer » lue dans le corps de la requête → paramètres de
 * sous_traitant_preparer_depot, ou motif de refus. La base refait tous les
 * contrôles (c'est elle qui fait foi) ; ici on écarte seulement l'évidence.
 */
export function lireDemande(corps) {
  const c = corps && typeof corps === "object" ? corps : {};
  const nature = String(c.nature || "");
  if (!NATURES.includes(nature)) return { ok: false, motif: "Type d'envoi inconnu." };
  const nomFichier = String(c.nomFichier || "").trim().slice(0, 200);
  if (!nomFichier) return { ok: false, motif: "Nom de fichier manquant." };
  const taille = Number(c.taille);
  if (!Number.isInteger(taille) || taille <= 0) return { ok: false, motif: "Fichier vide." };
  const typeDocument = nature === "document" ? String(c.typeDocument || "") : null;
  if (nature === "document" && !TYPES_DOCUMENT.includes(typeDocument)) return { ok: false, motif: "Précisez de quel document il s'agit." };
  const chantierId = c.chantierId == null || c.chantierId === "" ? null : String(c.chantierId).slice(0, 200);
  return {
    ok: true,
    params: {
      p_chantier_id: chantierId, p_nature: nature, p_type_document: typeDocument,
      p_nom_fichier: nomFichier, p_mime: String(c.mime || "").toLowerCase().slice(0, 100), p_taille: taille,
    },
  };
}

/**
 * Contrôle du fichier REÇU (relu par le serveur) : taille réelle et premiers
 * octets conformes à l'extension enregistrée par la base.
 * @returns {{ conforme: boolean, motif: string|null }}
 */
export function controlerFichier({ octets, nomFichier, nature }) {
  const n = octets?.length ?? 0;
  if (!n) return { conforme: false, motif: "Fichier vide ou non arrivé" };
  const max = TAILLE_MAX[nature];
  if (!max) return { conforme: false, motif: "Type d'envoi inconnu" };
  if (n > max) return { conforme: false, motif: "Fichier trop volumineux" };
  if (!signatureValide(octets.slice(0, 16), extension(nomFichier))) {
    return { conforme: false, motif: "Fichier non conforme au type annoncé" };
  }
  return { conforme: true, motif: null };
}

/** SHA-256 en hexadécimal minuscule (Web Crypto : Deno et Node 20+). */
export async function empreinteSha256(octets) {
  const h = await crypto.subtle.digest("SHA-256", octets);
  return Array.from(new Uint8Array(h)).map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** Message affiché au sous-traitant pour un refus de la confirmation. */
export const MESSAGES_CONFIRMATION = Object.freeze({
  depot_introuvable: "Cet envoi n'est plus en attente. Recommencez l'envoi.",
  acces_ferme: "Votre accès n'est plus ouvert. Contactez Profero.",
  fichier_non_conforme: "Ce fichier n'est pas valide (PDF, JPG ou PNG, taille maximale dépassée ou fichier abîmé).",
  chantier_introuvable: "Ce chantier ne vous est plus confié.",
  facture_deja_recue: "Cette facture a déjà été reçue par Profero (même fichier).",
});

// ─── Contrat de sous-traitance (projet « Espace sous-traitant, suite », tâche 4) ──
// Le sous-traitant OUVRE le contrat que Profero a déposé sur son chantier (bloc Exécution,
// bucket chantier-documents, dossier sous-traitance-contrat/<chantier>/). La base
// (sous_traitant_contrat_chantier, appelée avec SON jeton) dit si le chantier est le sien et
// rend le chemin ; la fonction serveur revérifie ici que ce chemin est bien dans le dossier du
// contrat de CE chantier, puis fabrique une adresse signée courte vers ce seul fichier.

/** Seul bucket d'où un contrat peut être servi. */
export const BUCKET_CONTRAT = "chantier-documents";
/** Durée de vie de l'adresse signée du contrat (secondes) : 5 minutes. */
export const DUREE_URL_CONTRAT = 300;

/** Dossier du contrat d'un chantier (même règle que src/Renovation/contratSousTraitance.mjs et la base). */
export function dossierContrat(chantierId) {
  const id = String(chantierId ?? "").trim().replace(/[^A-Za-z0-9_-]+/g, "_");
  return id ? `sous-traitance-contrat/${id}/` : null;
}

/** Le chemin rendu par la base est-il bien le contrat de CE chantier (un fichier, aucun sous-dossier) ? */
export function cheminContratValide(chantierId, chemin) {
  const dossier = dossierContrat(chantierId);
  const c = String(chemin ?? "");
  if (!dossier || !c.startsWith(dossier) || c.length > 300) return false;
  const fichier = c.slice(dossier.length);
  return /^[A-Za-z0-9._-]+$/.test(fichier) && !/^\.+$/.test(fichier);
}

/** Identifiant de chantier lu dans le corps (texte court), ou null. */
export function lireChantierContrat(corps) {
  const c = corps && typeof corps === "object" ? corps : {};
  const id = c.chantierId == null ? "" : String(c.chantierId).trim();
  return id && id.length <= 200 ? id : null;
}
