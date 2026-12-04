// src/Renovation/ticketsCaisseDonnees.js — lectures et écritures Supabase des
// TICKETS DE CAISSE (projet banque-et-factures, tâche 7), onglet « Tickets de
// caisse » de la page « Rapprochement factures » (admins seulement).
//
// Aucun calcul ici : contrôle, lignes à insérer et listes vivent dans
// ticketsCaisse.mjs. Aucun circuit nouveau :
//   - ticket de chantier → `commandes` + `commande_lignes`, photo dans le
//     bucket « photos » sous commandes/ : comme « Saisie commande » ;
//   - ticket de frais généraux → `factures` (nature frais_generaux, type
//     ticket), photo dans « factures-privees » sous factures/ : comme une
//     facture de frais généraux (tâche 6).
// Lectures : `analyse-commande` (chantier, même lecture que « Saisie
// commande ») ; `analyse-facture` est appelée par la page (frais généraux,
// même lecture qu'une facture de frais généraux).
import { supabase, invoquerFonction } from "../supabase";
import { commandeTicketChantier, lignesTicketChantier, factureTicketFg, TYPE_TICKET } from "./ticketsCaisse.js";

/** Tickets de chantier et de frais généraux, plus récents d'abord. Rend { commandes, factures, erreur }. */
export async function lireTickets() {
  const [c, f] = await Promise.all([
    supabase.from("commandes")
      .select("id, doc_type, doc_numero, fournisseur_id, fournisseur_nom, date_doc, montant_ht, montant_tva, montant_ttc, photo_url, saisi_par, remplace_par_id, created_at, lignes:commande_lignes(chantier_id, prix_total)")
      .eq("doc_type", TYPE_TICKET)
      .order("date_doc", { ascending: false, nullsFirst: false })
      .limit(2000),
    supabase.from("factures")
      .select("id, nature, type_document, categorie_fg, fournisseur_id, fournisseur_nom, numero, date_facture, montant_ht, montant_tva, montant_ttc, fichiers, saisi_par, created_at")
      .eq("type_document", TYPE_TICKET)
      .order("date_facture", { ascending: false, nullsFirst: false })
      .limit(2000),
  ]);
  const err = c.error || f.error;
  return { commandes: c.data || [], factures: f.data || [], erreur: err ? (err.message || String(err)) : "" };
}

/** Phasage d'un chantier (même choix que « Saisie commande » : le premier trouvé). */
export async function lirePhasages() {
  const { data } = await supabase.from("phasages").select("id, chantier_id");
  return data || [];
}

// Lit un fichier en base64 (sans le préfixe data:).
export function fichierEnBase64(file) {
  return new Promise((res, rej) => {
    const reader = new FileReader();
    reader.onload = () => res(String(reader.result).split(",")[1]);
    reader.onerror = rej;
    reader.readAsDataURL(file);
  });
}

/**
 * Lecture d'un ticket de CHANTIER par `analyse-commande` — la fonction de
 * « Saisie commande », appelée avec la session de l'utilisateur. Renvoie
 * l'objet JSON lu (fournisseur, doc_numero, date_doc, montant_ht,
 * montant_tva, montant_ttc, lignes) ou lève une erreur lisible.
 */
export async function lireTicketChantier(fichiers) {
  const images = await Promise.all(fichiers.map(async (f) => ({ base64: await fichierEnBase64(f), mediaType: f.type || "image/jpeg" })));
  const data = await invoquerFonction("analyse-commande", { images });
  const anthropic = data.content ? data : (data.data || data);
  if (!anthropic.content && anthropic.error) throw new Error(anthropic.error.message || "Ticket illisible par l'IA.");
  const t = anthropic.content?.find((c) => c.type === "text")?.text || "";
  let clean = t.replace(/```json|```/g, "").trim();
  if (clean[0] !== "{") { const m = clean.match(/\{[\s\S]*\}/); if (m) clean = m[0]; }
  if (!clean) throw new Error("L'IA n'a rien renvoyé (ticket illisible ?).");
  try { return JSON.parse(clean); } catch { throw new Error("Réponse de l'IA illisible."); }
}

const nomFichier = (file) => {
  const ext = (String(file?.name || "").split(".").pop() || "jpg").toLowerCase();
  return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
};

/** Photo d'un ticket de chantier : bucket « photos », dossier commandes/ (comme « Saisie commande »). Rend { url } ou { error }. */
export async function envoyerPhotoChantier(file) {
  const path = `commandes/${nomFichier(file)}`;
  const { error } = await supabase.storage.from("photos").upload(path, file, { upsert: false });
  if (error) return { error: error.message || "Erreur d'envoi de la photo" };
  const { data } = supabase.storage.from("photos").getPublicUrl(path);
  return data?.publicUrl ? { url: data.publicUrl } : { error: "Adresse de la photo introuvable" };
}

/** Photo d'un ticket de frais généraux : bucket privé « factures-privees », dossier factures/ (comme une facture). Rend { path } ou { error }. */
export async function archiverPhotoFg(file) {
  const path = `factures/${nomFichier(file)}`;
  const { error } = await supabase.storage.from("factures-privees").upload(path, file, { upsert: false });
  return error ? { error: error.message || "Erreur d'archivage de la photo" } : { path };
}

/**
 * Enregistre un ticket de CHANTIER : en-tête `commandes` puis ses lignes.
 * Si les lignes sont refusées, l'en-tête est retiré (pas de ticket sans coût).
 * Rend { id } ou { erreur }.
 */
export async function enregistrerTicketChantier(valeurs, { fournisseur = null, saisiPar = null, photoUrl = null, phasageId = null } = {}) {
  let entete;
  try { entete = commandeTicketChantier(valeurs, { fournisseur, saisiPar, photoUrl }); } catch (e) { return { erreur: e.message }; }
  const { data: cmd, error: e1 } = await supabase.from("commandes").insert(entete).select("id").single();
  if (e1 || !cmd) return { erreur: "Erreur d'enregistrement du ticket : " + (e1?.message || "inconnue") };
  const lignes = lignesTicketChantier(valeurs, { commandeId: cmd.id, phasageId });
  const { error: e2 } = await supabase.from("commande_lignes").insert(lignes);
  if (e2) {
    const { error: e3 } = await supabase.from("commandes").delete().eq("id", cmd.id);
    return { erreur: `Lignes du ticket refusées : ${e2.message}.${e3 ? " Le ticket incomplet reste dans « Scanner un document » : à supprimer ou compléter." : " Rien n'a été enregistré."}` };
  }
  return { id: cmd.id };
}

/** Enregistre un ticket de FRAIS GÉNÉRAUX dans `factures`. Rend { id } ou { erreur }. */
export async function enregistrerTicketFg(valeurs, { fournisseur = null, saisiPar = null, fichiers = [], extraction = null } = {}) {
  let ligne;
  try { ligne = factureTicketFg(valeurs, { fournisseur, saisiPar, fichiers, extraction }); } catch (e) { return { erreur: e.message }; }
  const { data, error } = await supabase.from("factures").insert(ligne).select("id").single();
  if (error || !data) return { erreur: "Erreur d'enregistrement du ticket : " + (error?.message || "inconnue") };
  return { id: data.id };
}

/** Liens temporaires (15 min) vers les photos archivées d'un ticket de frais généraux. */
export async function liensPhotosFg(fichiers) {
  const chemins = Array.isArray(fichiers) ? fichiers.filter(Boolean) : [];
  const rows = await Promise.all(chemins.map((p) => supabase.storage.from("factures-privees").createSignedUrl(p, 900)));
  return rows.map((r) => r.data?.signedUrl || null);
}
