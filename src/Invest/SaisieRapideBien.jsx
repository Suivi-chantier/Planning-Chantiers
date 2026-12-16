// src/Invest/SaisieRapideBien.jsx — « Bien repéré » du bouton « + » (téléphone).
//
// Projet invest-mobile, tâche 5c. Un formulaire court (adresse, ville, prix si
// connu, note) qui crée le bien par le MÊME enregistrement que « Nouveau bien »
// de la page Biens : enregistrerBien (bienEnregistrement.js), avec les mêmes
// valeurs par défaut (statut « À qualifier »). Aucun autre chemin d'écriture,
// aucune lecture.
//
// Affiché par SaisieRapide.jsx, seulement pour une personne qui a déjà la page
// Biens (aucun droit ne change). La fenêtre, les champs et les styles viennent
// de SaisieRapide.jsx (`cadre`) : une seule fenêtre plein écran pour tout le « + ».
import React, { useState } from "react";
import { Home } from "lucide-react";
import { supabase } from "../supabase";
import AdresseInput from "../AdresseAutocomplete";
import { GEOCODAGE_BIEN } from "./Biens";
import { enregistrerBien, formulaireDepuisBien } from "./bienEnregistrement.js";

export const CHOIX_BIEN_REPERE = { id: "bien", libelle: "Bien repéré", icone: Home };

const fmtEur = (v) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(v)} €`;

export default function BienRepere({ T, cadre, onReussi, onFermer }) {
  const { Fenetre, Champ, Erreur, STYLE_CHAMP, STYLE_BOUTON } = cadre;
  // Mêmes valeurs de départ que « Nouveau bien ».
  const [form, setForm] = useState(() => ({ ...formulaireDepuisBien(null), prix_vente: "" }));
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const maj = (champs) => { setForm((f) => ({ ...f, ...champs })); setErreur(""); };

  const creer = async () => {
    if (!form.adresse.trim() && !form.ville.trim()) { setErreur("Indique au moins l'adresse ou la ville du bien."); return; }
    const prixSaisi = String(form.prix_vente).trim();
    if (prixSaisi && !(parseFloat(prixSaisi) > 0)) { setErreur("Le prix doit être un nombre (ou laisse le champ vide s'il n'est pas connu)."); return; }
    setEnvoi(true);
    setErreur("");
    const r = await enregistrerBien({ supabase, geocodage: GEOCODAGE_BIEN }, { bien: null, form });
    setEnvoi(false);
    if (r.erreur) { setErreur(`Le bien n'a pas été créé : ${r.erreur}`); return; }
    const p = r.payload;
    onReussi({
      titre: `Bien créé : ${[p.adresse, p.ville].filter(Boolean).join(", ")}.`,
      detail: `Statut « ${p.statut} ». Prix affiché : ${p.prix_vente > 0 ? fmtEur(p.prix_vente) : "non renseigné"}. Il est dans la page Biens.`,
      avertissement: p.latitude == null || p.longitude == null
        ? "L'adresse n'a pas pu être placée sur la carte : le bien est bien créé, mais il n'apparaîtra pas sur la carte tant que l'adresse n'est pas complétée."
        : null,
    });
  };

  return (
    <Fenetre titre="Bien repéré" onFermer={onFermer}>
      <div data-saisie-rapide-bien="oui" style={{ display: "grid", gap: 12 }}>
        <Champ label="Adresse">
          <AdresseInput className="inv-inp" champ="rue" style={STYLE_CHAMP} value={form.adresse} onChange={(v) => maj({ adresse: v })} placeholder="12 rue de la Paix"
            onSelect={(s) => setForm((f) => ({ ...f, adresse: s.adresse || s.label, ville: s.ville, code_postal: s.codePostal, latitude: s.lat ?? f.latitude, longitude: s.lng ?? f.longitude }))} />
        </Champ>
        <Champ label="Ville">
          <AdresseInput className="inv-inp" type="commune" champ="ville" style={STYLE_CHAMP} value={form.ville} onChange={(v) => maj({ ville: v })}
            onSelect={(s) => setForm((f) => ({ ...f, ville: s.ville, code_postal: s.codePostal || f.code_postal }))} />
        </Champ>
        <Champ label="Prix affiché, si connu (€)">
          <input className="inv-inp" style={STYLE_CHAMP} type="number" inputMode="numeric" min="0" value={form.prix_vente} onChange={(e) => maj({ prix_vente: e.target.value })} placeholder="Laisser vide si inconnu" />
        </Champ>
        <Champ label="Note">
          <textarea className="inv-inp" style={{ ...STYLE_CHAMP, height: "auto", minHeight: 76, padding: "10px 12px", resize: "vertical" }} rows={3} value={form.commentaire}
            onChange={(e) => maj({ commentaire: e.target.value })} placeholder="Vu en passant, panneau d'agence, à rappeler…" />
        </Champ>
        <div style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.4 }}>
          Le bien est créé avec le statut « À qualifier », comme par « Nouveau bien ». Le reste (agence, conseiller, visite) se complète dans sa fiche.
        </div>
        {erreur && <Erreur>{erreur}</Erreur>}
        <button className="inv-btn inv-btn-gold" type="button" style={STYLE_BOUTON} disabled={envoi} onClick={creer}>
          {envoi ? "Création…" : "Créer le bien"}
        </button>
      </div>
    </Fenetre>
  );
}
