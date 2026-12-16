// src/Invest/SaisieRapide.jsx — Bouton « + » de saisie rapide (téléphone).
//
// Projet invest-mobile, tâche 5b. Un bouton rond en bas à droite, au-dessus du
// menu du bas, sur toutes les pages d'Invest. Trois gestes : « Nouveau
// prospect », « Noter un appel », « Planifier une relance ».
//
// AUCUN nouveau chemin d'écriture : tout passe par les fonctions de
// prospectionEnregistrements.js (les mêmes que la page Prospection), avec les
// règles de prospectionSaisie.mjs. Ici : uniquement de l'affichage, et la
// LECTURE de la liste des prospects pour en choisir un par son nom.
//
// Monté par PageInvest.jsx, sur téléphone seulement. Les trois gestes de
// prospection ne sont proposés qu'à une personne qui a déjà la page
// Prospection ; le quatrième, « Bien repéré » (tâche 5c, SaisieRapideBien.jsx),
// qu'à une personne qui a déjà la page Biens. Aucun droit ne change.
import React, { useCallback, useRef, useState } from "react";
import { Plus, X, UserPlus, Phone, CalendarDays, Search, CheckCircle2, AlertTriangle } from "lucide-react";
import { supabase } from "../supabase";
import { Icon } from "../ui";
import { MARQUE } from "../constants";
import { DA, SU, WA } from "./_shared";
import { FenetreAppel, FenetrePerte } from "./Prospection";
import { sourcesPourFiche } from "./prospectionSources.mjs";
import { estActif } from "./prospectionSuivi.mjs";
import { formulaireNouveauProspect, fmtDate, libelleEtape } from "./prospectionSaisie.mjs";
import {
  enregistrerFicheProspect, enregistrerAppelProspect, planifierRelanceProspect, classerPerduProspect,
} from "./prospectionEnregistrements.js";
import BienRepere, { CHOIX_BIEN_REPERE } from "./SaisieRapideBien";

export const CHOIX_SAISIE_RAPIDE = [
  { id: "nouveau", libelle: "Nouveau prospect", icone: UserPlus },
  { id: "appel", libelle: "Noter un appel", icone: Phone },
  { id: "relance", libelle: "Planifier une relance", icone: CalendarDays },
];
const MAX_RESULTATS = 30;

const aujourdhui = () => new Date().toISOString().slice(0, 10);
const plusJours = (jour, n) => {
  const d = new Date(`${jour}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const nomDe = (p) => [p?.prenom, p?.nom].filter(Boolean).join(" ").trim() || p?.societe || "Prospect sans nom";
const sansAccent = (v) => String(v || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// Les messages des contrôles citent les blocs de la fiche complète : ici il n'y
// a pas de bloc, on ne garde que la phrase utile.
const enClair = (message) => String(message || "Erreur inconnue.").replace(/\s*\(bloc « [^»]+ » de la fiche\)/g, "");

const STYLE_CHAMP = { width: "100%", minWidth: 0, height: 46, fontSize: 16, textAlign: "left", boxSizing: "border-box" };
const STYLE_BOUTON = { minHeight: 46, width: "100%", justifyContent: "center", fontSize: 15 };

function Champ({ label, children }) {
  return (
    <label style={{ display: "grid", gap: 4, minWidth: 0 }}>
      <span style={{ fontSize: 12, fontWeight: 800, color: "#9CA3AF" }}>{label}</span>
      {children}
    </label>
  );
}

// Fenêtre plein écran sur téléphone (mêmes classes que toutes les fenêtres d'Invest).
function Fenetre({ titre, onFermer, children }) {
  return (
    <div className="inv-fenetre-fond" role="dialog" aria-modal="true" data-saisie-rapide-fenetre="oui"
      style={{ position: "fixed", inset: 0, zIndex: 10000, background: "rgba(2,6,23,.72)", display: "flex", alignItems: "center", justifyContent: "center", padding: 18 }}>
      <div className="inv-card inv-fenetre" style={{ width: "min(520px, 96vw)", maxHeight: "92vh", overflowY: "auto", padding: 0 }}>
        <div className="inv-card-hd blue" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <span style={{ fontWeight: 900 }}>{titre}</span>
          <button className="inv-btn inv-btn-out inv-btn-sm" type="button" onClick={onFermer} aria-label="Fermer">
            <Icon as={X} size={12} />
          </button>
        </div>
        <div style={{ padding: 14, display: "grid", gap: 12 }}>{children}</div>
      </div>
    </div>
  );
}

const Erreur = ({ children }) => (
  <div role="alert" style={{ color: DA, fontWeight: 800, fontSize: 13.5, lineHeight: 1.35, overflowWrap: "anywhere" }}>{children}</div>
);

// ── Nouveau prospect ────────────────────────────────────────────────────────
function NouveauProspect({ profil, T, onReussi, onFermer }) {
  const [form, setForm] = useState(() => formulaireNouveauProspect(profil, aujourdhui()));
  const conseillerConnu = useRef(Boolean(form.responsable)).current;
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  // Personne déjà connue : { phrase, fort, repondre } tant que la question est posée.
  const [doublon, setDoublon] = useState(null);
  const champ = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setErreur(""); };

  const creer = async () => {
    setEnvoi(true);
    setErreur("");
    const r = await enregistrerFicheProspect({ supabase, profil }, { form, fiche: null }, {
      // Même téléphone ou même e-mail : jamais créé. Même nom : seulement sur
      // confirmation explicite (homonyme).
      arbitrerDoublon: ({ doublon: d, phrase }) => new Promise((repondre) => setDoublon({ phrase, fort: Boolean(d.fort), repondre })),
    });
    setDoublon(null);
    setEnvoi(false);
    if (r.arrete) { setErreur(`${r.phrase} Rien n'a été créé.`); return; }
    if (r.erreur) { setErreur(enClair(r.erreur)); return; }
    onReussi({
      titre: `Prospect créé : ${nomDe(r.prospect)}.`,
      detail: `Prochaine action : ${r.prospect.prochaine_action || "—"} le ${fmtDate(r.prospect.date_prochaine_action)}.`,
      avertissement: r.notification?.ok ? null
        : `Le mail de notification n'a pas été confirmé (${r.notification?.message || "raison inconnue"}). Le prospect, lui, est bien créé.`,
    });
  };

  return (
    <Fenetre titre="Nouveau prospect" onFermer={onFermer}>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 8 }}>
        <Champ label="Prénom"><input className="inv-inp" style={STYLE_CHAMP} value={form.prenom} onChange={champ("prenom")} autoComplete="off" /></Champ>
        <Champ label="Nom"><input className="inv-inp" style={STYLE_CHAMP} value={form.nom} onChange={champ("nom")} autoComplete="off" /></Champ>
      </div>
      <Champ label="Téléphone"><input className="inv-inp" style={STYLE_CHAMP} type="tel" inputMode="tel" value={form.telephone} onChange={champ("telephone")} autoComplete="off" /></Champ>
      <Champ label="Source (obligatoire)">
        <select className="inv-sel" style={STYLE_CHAMP} value={form.source} onChange={champ("source")}>
          {sourcesPourFiche(form.source).map((s) => <option key={s || "vide"} value={s}>{s || "— choisir —"}</option>)}
        </select>
      </Champ>
      {conseillerConnu
        ? <div style={{ fontSize: 13, color: T.textMuted }}>Conseiller : <b style={{ color: T.text }}>{form.responsable}</b></div>
        : <Champ label="Conseiller (obligatoire)"><input className="inv-inp" style={STYLE_CHAMP} value={form.responsable} onChange={champ("responsable")} /></Champ>}
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 160px)", gap: 8 }}>
        <Champ label="Prochaine action"><input className="inv-inp" style={STYLE_CHAMP} value={form.prochaine_action} onChange={champ("prochaine_action")} /></Champ>
        <Champ label="Le"><input className="inv-inp" style={STYLE_CHAMP} type="date" value={form.date_prochaine_action} onChange={champ("date_prochaine_action")} /></Champ>
      </div>
      {doublon && (
        <div data-saisie-rapide-doublon="oui" style={{ display: "grid", gap: 8, padding: 12, borderRadius: 12, border: `1px solid ${WA}`, background: `${WA}18` }}>
          <div style={{ fontSize: 14, fontWeight: 800, lineHeight: 1.35, color: T.text, overflowWrap: "anywhere" }}>
            <Icon as={AlertTriangle} size={14} /> {doublon.phrase}
          </div>
          {doublon.fort ? (
            <>
              <div style={{ fontSize: 13, color: T.text }}>Même téléphone ou même e-mail : on ne crée pas de doublon.</div>
              <button className="inv-btn inv-btn-out" type="button" style={STYLE_BOUTON} onClick={() => doublon.repondre("arreter")}>Compris, ne rien créer</button>
            </>
          ) : (
            <>
              <div style={{ fontSize: 13, color: T.text }}>Si c'est une autre personne qui porte le même nom, tu peux la créer.</div>
              <button className="inv-btn inv-btn-out" type="button" style={STYLE_BOUTON} onClick={() => doublon.repondre("arreter")}>Ne pas créer</button>
              <button className="inv-btn inv-btn-gold" type="button" style={STYLE_BOUTON} onClick={() => doublon.repondre("creer")}>C'est un homonyme : créer quand même</button>
            </>
          )}
        </div>
      )}
      {erreur && <Erreur>{erreur}</Erreur>}
      {!doublon && (
        <button className="inv-btn inv-btn-gold" type="button" style={STYLE_BOUTON} disabled={envoi} onClick={creer}>
          {envoi ? "Vérification et création…" : "Créer le prospect"}
        </button>
      )}
    </Fenetre>
  );
}

// ── Choix du prospect par son nom (lecture seule) ───────────────────────────
function ChoixProspect({ titre, liste, onRelire, onChoisir, onFermer, T }) {
  const [recherche, setRecherche] = useState("");
  const q = sansAccent(recherche).trim();
  const enCours = liste.lignes.filter((p) => estActif(p.statut));
  const trouves = q ? enCours.filter((p) => sansAccent(`${p.prenom || ""} ${p.nom || ""} ${p.societe || ""} ${p.telephone || ""}`).includes(q)) : enCours;
  return (
    <Fenetre titre={titre} onFermer={onFermer}>
      <div style={{ position: "relative" }}>
        <span style={{ position: "absolute", left: 12, top: 15, color: T.textMuted }}><Icon as={Search} size={16} /></span>
        <input className="inv-inp" style={{ ...STYLE_CHAMP, paddingLeft: 36 }} value={recherche} onChange={(e) => setRecherche(e.target.value)}
          placeholder="Nom, prénom ou téléphone" aria-label="Chercher un prospect" autoFocus />
      </div>
      {/* Trois états qui ne se ressemblent pas : lecture en cours, lecture
          impossible, liste lue (vide, ou sans correspondance). */}
      {liste.etat === "en_cours" && <div data-etat-liste="en_cours" style={{ fontSize: 14, color: T.textMuted }}>Lecture de la liste des prospects…</div>}
      {liste.etat === "erreur" && (
        <div data-etat-liste="erreur" style={{ display: "grid", gap: 8 }}>
          <Erreur>La liste des prospects n'a pas pu être lue ({liste.message}). On ne sait pas s'il y a des prospects : réessaie.</Erreur>
          <button className="inv-btn inv-btn-out" type="button" style={STYLE_BOUTON} onClick={onRelire}>Réessayer</button>
        </div>
      )}
      {liste.etat === "ok" && enCours.length === 0 && <div data-etat-liste="vide" style={{ fontSize: 14, color: T.text }}>Aucun prospect en cours dans Prospection.</div>}
      {liste.etat === "ok" && enCours.length > 0 && trouves.length === 0 && (
        <div data-etat-liste="sans-correspondance" style={{ fontSize: 14, color: T.text }}>Aucun prospect en cours ne correspond à « {recherche} ».</div>
      )}
      {liste.etat === "ok" && trouves.length > 0 && (
        <div style={{ display: "grid", gap: 6 }}>
          {trouves.slice(0, MAX_RESULTATS).map((p) => (
            <button key={p.id} type="button" data-saisie-rapide-prospect="oui" onClick={() => onChoisir(p)}
              style={{ all: "unset", boxSizing: "border-box", width: "100%", minHeight: 52, padding: "8px 12px", borderRadius: 12, cursor: "pointer", border: `1px solid ${T.border}`, background: T.cardHover, color: T.text, display: "grid", gap: 2 }}>
              <span style={{ fontSize: 15, fontWeight: 800, overflowWrap: "anywhere" }}>{nomDe(p)}</span>
              <span style={{ fontSize: 12, color: T.textMuted, overflowWrap: "anywhere" }}>
                {libelleEtape(p.statut)}
                {p.prochaine_action ? ` · ${p.prochaine_action}` : " · aucune action prévue"}
                {p.date_prochaine_action ? ` le ${fmtDate(p.date_prochaine_action)}` : ""}
              </span>
            </button>
          ))}
          {trouves.length > MAX_RESULTATS && (
            <div style={{ fontSize: 12.5, color: T.textMuted }}>{trouves.length - MAX_RESULTATS} autres prospects : précise la recherche.</div>
          )}
        </div>
      )}
      {liste.etat === "ok" && (
        <div style={{ fontSize: 12, color: T.textMuted }}>Seuls les prospects en cours sont proposés. Un prospect signé, perdu ou suivi dans le CRM Clients se modifie depuis sa fiche.</div>
      )}
    </Fenetre>
  );
}

// ── Planifier une relance : deux champs ─────────────────────────────────────
function Relance({ prospect, profil, T, onReussi, onFermer }) {
  const jour = aujourdhui();
  const [action, setAction] = useState(prospect.prochaine_action || "Relancer");
  const [date, setDate] = useState("");
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const planifier = async () => {
    if (!action.trim() || !date) { setErreur("Indique l'action à faire et sa date."); return; }
    setEnvoi(true);
    setErreur("");
    const r = await planifierRelanceProspect({ supabase, profil, jour }, { prospect, prochaine_action: action, date_prochaine_action: date });
    setEnvoi(false);
    if (r.erreur) { setErreur(enClair(r.erreur)); return; }
    onReussi({
      titre: `Relance planifiée pour ${nomDe(prospect)}.`,
      detail: `${r.prospect?.prochaine_action || action} le ${fmtDate(r.prospect?.date_prochaine_action || date)}.`,
      avertissement: r.avertissement || null,
    });
  };
  return (
    <Fenetre titre={`Relance — ${nomDe(prospect)}`} onFermer={onFermer}>
      <div style={{ fontSize: 13, color: T.textMuted, overflowWrap: "anywhere" }}>
        Aujourd'hui : {prospect.prochaine_action ? `« ${prospect.prochaine_action} »` : "aucune action prévue"}
        {prospect.date_prochaine_action ? ` le ${fmtDate(prospect.date_prochaine_action)}` : ", sans date"}.
      </div>
      <Champ label="Action à faire"><input className="inv-inp" style={STYLE_CHAMP} value={action} onChange={(e) => { setAction(e.target.value); setErreur(""); }} /></Champ>
      <Champ label="Le"><input className="inv-inp" style={STYLE_CHAMP} type="date" min={jour} value={date} onChange={(e) => { setDate(e.target.value); setErreur(""); }} /></Champ>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 6 }}>
        {[["Demain", 1], ["J+2", 2], ["J+7", 7], ["J+15", 15]].map(([libelle, n]) => (
          <button key={libelle} type="button" className={`inv-btn ${date === plusJours(jour, n) ? "inv-btn-gold" : "inv-btn-out"}`} style={{ minHeight: 44, justifyContent: "center", padding: "4px 2px" }}
            onClick={() => { setDate(plusJours(jour, n)); setErreur(""); }}>{libelle}</button>
        ))}
      </div>
      {erreur && <Erreur>{erreur}</Erreur>}
      <button className="inv-btn inv-btn-gold" type="button" style={STYLE_BOUTON} disabled={envoi} onClick={planifier}>
        {envoi ? "Enregistrement…" : "Planifier la relance"}
      </button>
    </Fenetre>
  );
}

// ── Le bouton « + », son menu et ses fenêtres ───────────────────────────────
// surBarreVues : la page affichée a une barre collée en bas (vues de
// Prospection) ; le bouton se place alors au-dessus d'elle.
// onEnregistre : appelé après chaque saisie réussie (la page Prospection, si
// elle est ouverte, relit sa liste).
// peutProspection / peutBiens : pages déjà dans la liste de la personne (calculée
// par PageInvest avec les droits existants). onBienCree : la page Biens, si
// elle est ouverte, relit sa liste.
export default function SaisieRapide({ profil, T, surBarreVues = false, onEnregistre = null, peutProspection = true, peutBiens = false, onBienCree = null }) {
  const [menu, setMenu] = useState(false);
  const [geste, setGeste] = useState(null);     // "nouveau" | "appel" | "relance" | "bien"
  const choixProposes = [...(peutProspection ? CHOIX_SAISIE_RAPIDE : []), ...(peutBiens ? [CHOIX_BIEN_REPERE] : [])];
  const [prospect, setProspect] = useState(null); // prospect choisi (appel, relance)
  const [perte, setPerte] = useState(null);     // { prospect, apresAppel } : « Pas intéressé » → classer perdu
  const [bilan, setBilan] = useState(null);     // { titre, detail, avertissement } : confirmation
  const [liste, setListe] = useState({ etat: "en_cours", lignes: [], message: "" });
  const jour = aujourdhui();

  // Lecture seule de la liste, la même que celle de la page Prospection.
  const lireListe = useCallback(async () => {
    setListe({ etat: "en_cours", lignes: [], message: "" });
    const { data, error } = await supabase.from("invest_prospects").select("*").eq("is_deleted", false).order("updated_at", { ascending: false });
    if (error) setListe({ etat: "erreur", lignes: [], message: error.message || "erreur inconnue" });
    else setListe({ etat: "ok", lignes: data || [], message: "" });
  }, []);

  const choisir = (id) => {
    setMenu(false);
    setProspect(null);
    setGeste(id);
    if (id === "appel" || id === "relance") lireListe();
  };
  const fermer = () => { setGeste(null); setProspect(null); setPerte(null); setBilan(null); };
  const reussi = (b) => {
    setGeste(null);
    setProspect(null);
    setPerte(null);
    setBilan(b);
    if (onEnregistre) onEnregistre();
  };
  const bienCree = (b) => {
    setGeste(null);
    setBilan(b);
    if (onBienCree) onBienCree();
  };
  const ctx = { supabase, profil, jour };

  const bas = `calc(${surBarreVues ? 142 : 76}px + env(safe-area-inset-bottom))`;
  return (
    <>
      {/* Un seul élément en position fixe : le bouton, et le voile de son menu
          quand il est ouvert. Caché (feuille téléphone d'Invest) dès qu'une
          fenêtre est ouverte, comme le menu du bas. */}
      <div
        className={`inv-saisie-rapide${surBarreVues ? " inv-saisie-rapide-haut" : ""}`}
        data-saisie-rapide="oui"
        onClick={(e) => { if (menu && e.target === e.currentTarget) setMenu(false); }}
        style={{ position: "fixed", zIndex: 210, ...(menu ? { inset: 0, background: "rgba(2,6,23,.6)" } : { right: 14, bottom: bas }) }}
      >
        <div style={menu ? { position: "absolute", right: 14, bottom: bas, display: "grid", gap: 8, justifyItems: "end" } : undefined}>
          {menu && choixProposes.map((c) => (
            <button key={c.id} type="button" data-saisie-rapide-choix={c.id} onClick={() => choisir(c.id)}
              style={{ all: "unset", boxSizing: "border-box", minHeight: 52, padding: "8px 16px", borderRadius: 26, cursor: "pointer", display: "flex", alignItems: "center", gap: 10, fontSize: 15, fontWeight: 800, background: T.card, color: T.text, border: `1px solid ${MARQUE.or500}`, boxShadow: "0 6px 18px rgba(0,0,0,.35)" }}>
              <Icon as={c.icone} size={18} />
              {c.libelle}
            </button>
          ))}
          <button type="button" aria-label={menu ? "Fermer la saisie rapide" : `Saisie rapide : ${choixProposes.map((c) => c.libelle.toLowerCase()).join(", ")}`} aria-expanded={menu}
            data-saisie-rapide-bouton="oui" onClick={() => setMenu((v) => !v)}
            style={{ all: "unset", boxSizing: "border-box", width: 56, height: 56, borderRadius: 28, cursor: "pointer", display: "grid", placeItems: "center", background: MARQUE.or500, color: MARQUE.marine900, boxShadow: "0 8px 22px rgba(0,0,0,.45)" }}>
            <Icon as={menu ? X : Plus} size={26} />
          </button>
        </div>
      </div>

      {geste === "nouveau" && <NouveauProspect profil={profil} T={T} onReussi={reussi} onFermer={fermer} />}
      {geste === "bien" && peutBiens && (
        <BienRepere T={T} cadre={{ Fenetre, Champ, Erreur, STYLE_CHAMP, STYLE_BOUTON }} onReussi={bienCree} onFermer={fermer} />
      )}
      {(geste === "appel" || geste === "relance") && !prospect && (
        <ChoixProspect titre={geste === "appel" ? "Noter un appel : quel prospect ?" : "Planifier une relance : quel prospect ?"}
          liste={liste} onRelire={lireListe} onChoisir={setProspect} onFermer={fermer} T={T} />
      )}
      {geste === "appel" && prospect && !perte && (
        <FenetreAppel prospect={prospect} jour={jour}
          onEnregistrer={async (saisie) => {
            const r = await enregistrerAppelProspect(ctx, { prospect, ...saisie });
            if (r?.erreur) return { erreur: enClair(r.erreur) };
            reussi({
              titre: `Appel noté pour ${nomDe(prospect)}.`,
              detail: r.changementEtape ? `Étape : ${libelleEtape(r.statut)}.` : `Suite : ${r.prospect?.prochaine_action || "—"} le ${fmtDate(r.prospect?.date_prochaine_action)}.`,
              avertissement: r.avertissement || null,
            });
            return null;
          }}
          onClasserPerdu={(apresAppel) => setPerte({ prospect, apresAppel })}
          onAnnuler={fermer} />
      )}
      {perte && (
        <FenetrePerte prospect={perte.prospect}
          onValider={async (raison) => {
            const r = await classerPerduProspect(ctx, { prospect: perte.prospect, raison, apresAppel: perte.apresAppel });
            if (r?.erreur) return { erreur: enClair(r.erreur) };
            reussi({ titre: `${nomDe(perte.prospect)} est classé perdu.`, detail: "L'appel et le motif sont notés dans son historique.", avertissement: null });
            return null;
          }}
          onAnnuler={fermer} />
      )}
      {geste === "relance" && prospect && <Relance prospect={prospect} profil={profil} T={T} onReussi={reussi} onFermer={fermer} />}

      {bilan && (
        <Fenetre titre="Enregistré" onFermer={fermer}>
          <div data-saisie-rapide-bilan="oui" style={{ display: "grid", gap: 8 }}>
            <div style={{ fontSize: 16, fontWeight: 900, color: SU, overflowWrap: "anywhere" }}><Icon as={CheckCircle2} size={16} /> {bilan.titre}</div>
            {bilan.detail && <div style={{ fontSize: 14, color: T.text, overflowWrap: "anywhere" }}>{bilan.detail}</div>}
            {bilan.avertissement && (
              <div role="alert" style={{ fontSize: 13.5, fontWeight: 700, color: WA, overflowWrap: "anywhere" }}><Icon as={AlertTriangle} size={14} /> {bilan.avertissement}</div>
            )}
          </div>
          <button className="inv-btn inv-btn-gold" type="button" style={STYLE_BOUTON} onClick={fermer}>Fermer</button>
        </Fenetre>
      )}
    </>
  );
}
