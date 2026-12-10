import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../supabase";
import { Icon } from "../ui";
import { Bell, Check, X, ExternalLink } from "lucide-react";
import { THEMES_INV, SU, WA, DA } from "./_shared";
import { NAV } from "./_shared";
import { estUtilisateurCourant } from "./annuaire.mjs";
import {
  detecterAutomatiques, ligneEstPourMoi, identifiantPourNom,
  composerBoite, grouperParCategorie, compterNonLues, clesALesGarder,
} from "./notificationsAuto.mjs";
import { chargerTableauBord, consolidateData, repartirEnColonnes, routineDepuisLignes, todayIso } from "./tableauBord.mjs";

// ─────────────────────────────────────────────────────────────────────────────
// CENTRE DE NOTIFICATIONS
//
// La table invest_action_notifications recevait une ligne à chaque action
// déléguée depuis le tableau de bord. Elle n'était lue qu'à un seul endroit :
// une phrase en bas de la vue Équipe, « N notification(s) collaborateur non
// lue(s) ». Et rien, nulle part, ne renseignait jamais `read_at` ni ne passait
// `status` à « read ». Le compteur ne pouvait donc que croître : il mesurait un
// total historique, pas un reste à traiter.
//
// Ce qui manquait n'était pas la table — elle a toutes les colonnes utiles —
// mais le DESTINATAIRE. Personne n'avait d'endroit où voir ce qui lui était
// adressé.
//
// La cloche complète la veille quotidienne plutôt qu'elle ne la double :
// l'e-mail va chercher ceux qui ne sont pas dans l'application, la cloche sert
// ceux qui y sont déjà.
//
// Appariement du destinataire : `recipient` contient un nom saisi à la main
// (« Camille »), pas un identifiant. On réutilise estUtilisateurCourant, la
// même règle que le tableau de bord et la veille — trois copies auraient
// divergé.
// ─────────────────────────────────────────────────────────────────────────────

// Tâche 10 (refonte Invest) : la cloche se remplit aussi toute seule — retards,
// blocages, échéances du jour — à partir du MÊME classement que le tableau de
// bord et le mail du matin (notificationsAuto.mjs ne détecte rien, il range).
// Destinataire : la colonne additive `destinataire_id` (identifiant du compte)
// fait foi quand elle est remplie ; les anciennes lignes gardent le rattrapage
// par le nom, à l'affichage, sans rien réécrire.
const TABLE = "invest_action_notifications";
const PLAFOND = 200;   // au-delà, c'est un historique, pas une liste d'attente

// Une notification est « à traiter » tant qu'elle n'a pas été ouverte.
// Les deux colonnes sont testées : `status` existait avant `read_at`, et
// d'anciennes lignes peuvent ne porter que l'une des deux.
function estNonLue(n) {
  return !n?.read_at && n?.status !== "read";
}

// Crée une notification destinée à quelqu'un d'autre.
//
// Point d'entrée unique : le tableau de bord en insérait une à la main dans sa
// propre fonction, et le CRM n'en créait aucune — il envoyait un e-mail et
// s'arrêtait là. Une action assignée depuis le CRM n'apparaissait donc nulle
// part dans l'application pour son destinataire.
//
// Ne bloque JAMAIS l'appelant : une notification qui échoue ne doit pas
// empêcher l'action qu'elle accompagne. L'échec part en console.
// Annuaire (id, nom, e-mail) lu une seule fois par session : sert à retrouver
// l'identifiant du compte à partir du nom saisi. Échec = null, jamais bloquant.
let annuairePromesse = null;
function lireAnnuaire() {
  if (!annuairePromesse) {
    annuairePromesse = Promise.resolve(supabase.from("utilisateurs").select("id,nom,email,actif"))
      .then(({ data, error }) => (error ? null : (data || [])), () => null);
  }
  return annuairePromesse;
}

const colonneAbsente = (e) => e && (e.code === "42703" || e.code === "PGRST204" || /destinataire_id/.test(String(e.message || "")));

export async function creerNotificationInvest({
  destinataire, titre, message,
  entiteType = null, entiteId = null, actionId = null,
  priorite = "normal", source = "invest", profil = null,
}) {
  if (!destinataire) return null;
  // On ne se notifie pas soi-même : même règle que le tableau de bord, et
  // même fonction, pour qu'elles ne puissent pas diverger.
  if (estUtilisateurCourant(destinataire, profil)) return null;

  try {
    const ligne = {
      action_id: actionId || null,
      recipient: destinataire,
      title: titre || "Nouvelle action assignée",
      message: message || "",
      linked_entity_type: entiteType,
      linked_entity_id: entiteId ? String(entiteId) : null,
      priority: priorite,
      status: "unread",
      source_module: source,
      created_by: profil?.email || profil?.nom || null,
    };
    // Identifiant du compte, quand on peut le trancher (un seul compte répond à ce nom).
    const idCompte = identifiantPourNom(await lireAnnuaire(), destinataire);
    let { data, error } = await supabase.from(TABLE)
      .insert(idCompte ? { ...ligne, destinataire_id: idCompte } : ligne).select("id").single();
    // Colonne pas encore créée sur cette base : on écrit comme avant (le nom suffit).
    if (error && idCompte && colonneAbsente(error)) {
      ({ data, error } = await supabase.from(TABLE).insert(ligne).select("id").single());
    }
    if (error) throw error;
    return data?.id || null;
  } catch (e) {
    console.warn("[Invest] notification non créée (non bloquant)", e?.message || e);
    return null;
  }
}

export function useNotificationsInvest(profil) {
  const [liste, setListe] = useState([]);
  const [chargement, setChargement] = useState(true);

  const charger = useCallback(async () => {
    const { data, error } = await supabase
      .from(TABLE).select("*")
      .order("created_at", { ascending: false })
      .limit(PLAFOND);

    if (error) {
      // 42P01 : table absente de cet environnement — la cloche se masque.
      if (error.code !== "42P01") console.warn("[Invest] notifications:", error.message);
      setListe([]); setChargement(false); return;
    }
    // Filtrage côté client : identifiant du compte quand la ligne en porte un,
    // sinon rattrapage par le nom (prénom, nom complet ou partie locale de
    // l'e-mail). Une clause SQL ne saurait pas exprimer ce rattrapage.
    setListe((data || []).filter(n => ligneEstPourMoi(n, profil)));
    setChargement(false);
  }, [profil]);

  useEffect(() => { charger(); }, [charger]);

  // Temps réel : c'est le seul endroit d'Invest où l'attente est immédiate —
  // on vient d'assigner une action à quelqu'un, il doit le voir sans recharger.
  useEffect(() => {
    const canal = supabase.channel("invest-notifications")
      .on("postgres_changes", { event: "*", schema: "public", table: TABLE }, () => charger())
      .subscribe();
    return () => { supabase.removeChannel(canal); };
  }, [charger]);

  const nonLues = useMemo(() => liste.filter(estNonLue), [liste]);

  const marquerLue = useCallback(async (id) => {
    const maintenant = new Date().toISOString();
    // Optimiste : la pastille doit retomber au clic, pas au retour du réseau.
    setListe(prev => prev.map(n => n.id === id ? { ...n, read_at: maintenant, status: "read" } : n));
    const { error } = await supabase.from(TABLE)
      .update({ read_at: maintenant, status: "read" }).eq("id", id);
    if (error) { console.warn("[Invest] marquage lu:", error.message); charger(); }
  }, [charger]);

  const marquerToutesLues = useCallback(async () => {
    const ids = nonLues.map(n => n.id);
    if (!ids.length) return;
    const maintenant = new Date().toISOString();
    setListe(prev => prev.map(n => ids.includes(n.id) ? { ...n, read_at: maintenant, status: "read" } : n));
    const { error } = await supabase.from(TABLE)
      .update({ read_at: maintenant, status: "read" }).in("id", ids);
    if (error) { console.warn("[Invest] marquage lu groupé:", error.message); charger(); }
  }, [nonLues, charger]);

  return { liste, nonLues, chargement, marquerLue, marquerToutesLues, recharger: charger };
}

// ── Notifications automatiques (retards, blocages, échéances du jour) ───────
//
// Calculées sur l'appareil, pour la personne connectée, avec le MÊME chargement
// et le MÊME classement que le tableau de bord (chargerTableauBord,
// consolidateData, repartirEnColonnes) : aucune détection réécrite ici.
// « Lu » est retenu par clé d'état dans le navigateur : un dossier qui reste en
// retard à la même échéance ne revient pas chaque matin ; un changement d'état
// (nouvelle échéance, passage en « bloqué ») redevient non lu.
// Limite assumée : la mémoire de lecture est propre à l'appareil (l'envoi sur
// le téléphone et la mémoire côté serveur sont une étape à part).
const REFRAICHIR_MS = 20 * 60 * 1000;

const cleLues = (profil) => `invest_notif_auto_lues_${profil?.id || profil?.email || "anonyme"}`;
function lireLues(profil) {
  try {
    const v = JSON.parse(window.localStorage.getItem(cleLues(profil)) || "[]");
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}
function ecrireLues(profil, liste) {
  try { window.localStorage.setItem(cleLues(profil), JSON.stringify(clesALesGarder(liste))); } catch { /* sans mémoire : tout redevient non lu, sans casser l'écran */ }
}

export function useNotificationsAutomatiques(profil) {
  const [automatiques, setAutomatiques] = useState([]);
  // chargement | ok | indisponible : une détection impossible n'a jamais l'air d'un « rien à signaler ».
  const [etat, setEtat] = useState("chargement");
  const [lues, setLues] = useState(() => lireLues(profil));
  const profilRef = useRef(profil);
  profilRef.current = profil;

  const charger = useCallback(async () => {
    const p = profilRef.current;
    if (!p) return;
    const jour = todayIso();
    let requisEnEchec = false;
    const d = await chargerTableauBord(supabase, { jour, onErreur: (_l, _e, requis) => { if (requis) requisEnEchec = true; } });
    if (requisEnEchec) { setAutomatiques([]); setEtat("indisponible"); return; }
    const pilote = p.nom || p.prenom || String(p.email || "").split("@")[0] || "";
    const data = consolidateData({
      clients: d.clients, crmProspects: d.crmProspects, biens: d.biens, propositions: d.propositions,
      planning: d.planning, actions: d.actions, dossiersInvest: d.dossiersInvest, etapesInvest: d.etapesInvest,
      utilisateurs: d.utilisateurs, jour, profil: p, pilote,
    });
    const colonnes = repartirEnColonnes({ dossiers: data.allDossiers, routine: routineDepuisLignes(d.routineRows), filtre: "all" });
    setAutomatiques(detecterAutomatiques({ colonnes, jour, estMoi: (r) => estUtilisateurCourant(r, p) }));
    setEtat("ok");
  }, []);

  useEffect(() => {
    if (!profil) return undefined;
    setLues(lireLues(profil));
    const debut = setTimeout(() => { charger().catch(() => setEtat("indisponible")); }, 2500);
    const rythme = setInterval(() => {
      if (typeof document === "undefined" || !document.hidden) charger().catch(() => setEtat("indisponible"));
    }, REFRAICHIR_MS);
    return () => { clearTimeout(debut); clearInterval(rythme); };
  }, [profil?.id, profil?.email, charger]); // eslint-disable-line react-hooks/exhaustive-deps

  const marquerLues = useCallback((cles) => {
    setLues((prev) => {
      const suite = [...new Set([...prev, ...cles])];
      ecrireLues(profilRef.current, suite);
      return suite;
    });
  }, []);

  return { automatiques, etat, lues, marquerLues };
}

// Cible de navigation d'une notification automatique : la fiche du dossier.
function cibleAuto(e) {
  if (!e?.id) return null;
  if (e.type === "client") return NAV.ficheClient(e.id);
  if (e.type === "bien") return NAV.ficheBien(e.id);
  if (e.type === "prospect") return e.sourceTable === "invest_clients" ? NAV.ficheClient(e.id) : NAV.ficheProspect(e.id, e.sourceTable);
  if (e.type === "team") return e.clientId ? NAV.actionsClient(e.clientId, e.id) : null;
  return null;
}

// Cible de navigation d'une notification, exprimée dans le contrat NAV.
// `linked_entity_type` vaut « prospect », « client », « bien » ou « team »,
// posé par createNotification (Dashboard.jsx).
function cibleDe(n) {
  const id = n?.linked_entity_id;
  if (!id) return null;
  switch (n.linked_entity_type) {
    case "client":   return NAV.ficheClient(id);
    case "bien":     return NAV.ficheBien(id);
    case "prospect": return NAV.ficheProspect(id);
    case "team":     return NAV.actionsClient(id, n.action_id);
    case "urbanisme": return NAV.ficheUrbanisme(id);
    default:         return null;
  }
}

function ageLisible(iso) {
  if (!iso) return "";
  const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const heures = Math.floor(minutes / 60);
  if (heures < 24) return `il y a ${heures} h`;
  const jours = Math.floor(heures / 24);
  return jours === 1 ? "hier" : `il y a ${jours} j`;
}

export function ClocheNotifications({ profil, theme = "dark", onNaviguer, collapsed = false }) {
  const T = THEMES_INV[theme] || THEMES_INV.dark;
  const { liste, marquerLue, marquerToutesLues } = useNotificationsInvest(profil);
  const { automatiques, etat, lues, marquerLues } = useNotificationsAutomatiques(profil);
  const entrees = useMemo(() => composerBoite({ automatiques, lignes: liste, lues }), [automatiques, liste, lues]);
  const groupes = useMemo(() => grouperParCategorie(entrees), [entrees]);
  const [ouvert, setOuvert] = useState(false);
  const conteneur = useRef(null);

  // Fermeture au clic extérieur et à Échap : un panneau qui reste ouvert
  // derrière le contenu gêne plus qu'il ne sert.
  useEffect(() => {
    if (!ouvert) return;
    const dehors = (e) => { if (conteneur.current && !conteneur.current.contains(e.target)) setOuvert(false); };
    const echap = (e) => { if (e.key === "Escape") setOuvert(false); };
    document.addEventListener("mousedown", dehors);
    document.addEventListener("keydown", echap);
    return () => {
      document.removeEventListener("mousedown", dehors);
      document.removeEventListener("keydown", echap);
    };
  }, [ouvert]);

  const ouvrir = (e) => {
    let cible;
    if (e.origine === "auto") {
      if (!e.lue) marquerLues([e.cle]);
      cible = cibleAuto(e);
    } else {
      if (!e.lue) marquerLue(e.id);
      cible = cibleDe(e.ligne);
    }
    if (cible && onNaviguer) { onNaviguer(cible.tab, cible); setOuvert(false); }
  };

  // « Tout marquer comme lu » : les automatiques (par clé d'état) et les lignes confiées.
  const toutMarquerLu = () => {
    marquerLues(entrees.filter(e => e.origine === "auto" && !e.lue).map(e => e.cle));
    marquerToutesLues();
  };

  const compte = compterNonLues(entrees);
  // « message » : message d'un client dans son espace (portail-client-invest, tâche 13), ouvre la fiche client.
  const COULEURS = { retard: DA, bloque: "#c2410c", aujourdhui: WA, message: "#3f6fd1", confie: T.accent };
  const LIMITES = { retard: 8, bloque: 8, aujourdhui: 8, message: 8, confie: 15 };

  return (
    <div ref={conteneur} style={{ position: "relative", flexShrink: 0 }}>
      <button
        onClick={() => setOuvert(o => !o)}
        title={compte ? `${compte} notification${compte > 1 ? "s" : ""} non lue${compte > 1 ? "s" : ""}` : "Notifications"}
        aria-label={compte ? `${compte} notifications non lues` : "Notifications"}
        style={{
          display: "flex", alignItems: "center", justifyContent: "center",
          width: 32, height: 32, borderRadius: 8, position: "relative",
          background: ouvert ? T.accentBg : "transparent", border: "none", cursor: "pointer",
          color: compte ? T.accent : T.textSub, transition: "background .15s",
        }}
        onMouseEnter={e => { if (!ouvert) e.currentTarget.style.background = "rgba(255,255,255,0.06)"; }}
        onMouseLeave={e => { if (!ouvert) e.currentTarget.style.background = "transparent"; }}
      >
        <Icon as={Bell} size={16} />
        {compte > 0 && (
          <span style={{
            position: "absolute", top: 2, right: 2, minWidth: 15, height: 15,
            padding: "0 3px", borderRadius: 999, background: DA, color: "#fff",
            fontSize: 9.5, fontWeight: 800, lineHeight: "15px", textAlign: "center",
            fontFamily: "'DM Mono', monospace",
          }}>{compte > 99 ? "99+" : compte}</span>
        )}
      </button>

      {ouvert && (
        <div className="inv-notif-panel" style={{
          position: "absolute", bottom: collapsed ? 40 : "auto", top: collapsed ? "auto" : 40,
          left: 0, width: 340, maxWidth: "calc(100vw - 24px)", maxHeight: 420, overflowY: "auto", zIndex: 200,
          background: T.card, border: `1px solid ${T.border}`, borderRadius: 10,
          boxShadow: "0 12px 32px rgba(0,0,0,.28)",
        }}>
          <div style={{
            display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8,
            padding: "11px 13px", borderBottom: `1px solid ${T.border}`,
            position: "sticky", top: 0, background: T.card,
          }}>
            <strong style={{ fontSize: 13, color: T.text }}>
              Notifications{compte ? ` · ${compte}` : ""}
            </strong>
            <div style={{ display: "flex", gap: 6 }}>
              {compte > 0 && (
                <button onClick={toutMarquerLu} title="Tout marquer comme lu"
                  style={{ background: "transparent", border: "none", cursor: "pointer", color: T.accent, fontSize: 11, fontWeight: 700, padding: "2px 4px" }}>
                  <Icon as={Check} size={12} /> Tout marquer comme lu
                </button>
              )}
              <button onClick={() => setOuvert(false)} aria-label="Fermer"
                style={{ background: "transparent", border: "none", cursor: "pointer", color: T.textMuted, padding: "2px 4px" }}>
                <Icon as={X} size={13} />
              </button>
            </div>
          </div>

          {etat === "indisponible" && (
            <div style={{ padding: "8px 13px", fontSize: 11, color: T.textSub, borderBottom: `1px solid ${T.border}` }}>
              Détection automatique non disponible : les retards, blocages et échéances n'ont pas pu être lus. Les tâches confiées restent affichées.
            </div>
          )}
          {etat === "chargement" && entrees.length === 0 && (
            <div style={{ padding: "8px 13px", fontSize: 11, color: T.textMuted }}>Recherche des retards et échéances…</div>
          )}
          {entrees.length === 0 ? (
            etat !== "chargement" && (
              <div style={{ padding: "26px 16px", textAlign: "center", color: T.textMuted, fontSize: 12.5 }}>
                {etat === "ok" ? "Rien à signaler : aucun retard, blocage ni échéance aujourd'hui." : "Rien qui vous soit adressé."}
              </div>
            )
          ) : groupes.map(g => (
            <div key={g.code}>
              <div style={{
                padding: "7px 13px", fontSize: 10.5, fontWeight: 800, letterSpacing: .6, textTransform: "uppercase",
                color: COULEURS[g.code], background: "transparent", borderBottom: `1px solid ${T.border}`,
                borderLeft: `3px solid ${COULEURS[g.code]}`,
              }}>
                {g.libelle} · {g.entrees.length}
              </div>
              {g.entrees.slice(0, LIMITES[g.code]).map(e => {
            const neuve = !e.lue;
            const cible = e.origine === "auto" ? cibleAuto(e) : cibleDe(e.ligne);
            const n = { id: e.id, title: e.titre, message: e.message, created_at: e.quand, priority: e.priorite };
            return (
              <button key={e.id} onClick={() => ouvrir(e)}
                style={{
                  display: "block", width: "100%", textAlign: "left", cursor: cible ? "pointer" : "default",
                  padding: "10px 13px", border: "none", borderBottom: `1px solid ${T.border}`,
                  background: neuve ? T.accentBg : "transparent", fontFamily: "inherit",
                }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
                  <span style={{ fontSize: 12.5, fontWeight: neuve ? 800 : 600, color: T.text, lineHeight: 1.3 }}>
                    {n.title || "Action assignée"}
                  </span>
                  {n.priority === "high" && (
                    <span style={{ fontSize: 9.5, fontWeight: 800, color: DA, letterSpacing: .5, flexShrink: 0 }}>URGENT</span>
                  )}
                </div>
                {n.message && (
                  <div style={{ fontSize: 11.5, color: T.textSub, marginTop: 3, lineHeight: 1.4 }}>{n.message}</div>
                )}
                <div style={{ fontSize: 10.5, color: T.textMuted, marginTop: 4, display: "flex", gap: 8, alignItems: "center" }}>
                  <span>{e.origine === "auto" ? (e.echeance ? `échéance ${e.echeance.split("-").reverse().join("/")}` : "") : ageLisible(n.created_at)}</span>
                  {cible && <span style={{ color: T.accent, display: "inline-flex", alignItems: "center", gap: 3 }}>
                    <Icon as={ExternalLink} size={9} /> ouvrir
                  </span>}
                </div>
              </button>
            );
              })}
              {g.entrees.length > LIMITES[g.code] && (
                <div style={{ padding: "7px 13px", fontSize: 11, color: T.textSub, borderBottom: `1px solid ${T.border}` }}>
                  et {g.entrees.length - LIMITES[g.code]} autre{g.entrees.length - LIMITES[g.code] > 1 ? "s" : ""} : voir le Tableau de bord
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
