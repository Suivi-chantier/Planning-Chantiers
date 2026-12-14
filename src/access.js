// src/access.js — Gestion centralisée des accès par rôle.
//
// Source unique de vérité pour :
//   1) la liste des pages disponibles par branche (Réno / Invest)
//   2) la liste des rôles disponibles par branche (modifiable depuis Admin → Accès)
//   3) la matrice rôles × pages (qui peut voir quoi)
//
// Stockage Supabase (table planning_config) :
//   - access_roles_renovation     : { items: [{ id, label, color }] }
//   - access_roles_invest         : { items: [{ id, label, color }] }
//   - access_pages_renovation     : { [roleId]: [pageId, ...] }
//   - access_pages_invest         : { [roleId]: [pageId, ...] }
//
// Si la clé n'existe pas, on retombe sur le défaut hardcodé ci-dessous.

import { supabase } from "./supabase";

// ─── PAGES DISPONIBLES PAR BRANCHE ───────────────────────────────────────────
// id = identifiant technique utilisé dans les routes / composants
// label = libellé affiché dans Admin → Accès

export const PAGES_RENOVATION = [
  { id: "dashboard",          label: "Tableau de bord"             },
  // Lot 5 (Refonte Opérations) : la liste Chantiers n'est plus dans le menu ;
  // l'identifiant « chantiers » reste le droit d'ouvrir la FICHE chantier
  // (depuis une opération ou un lien « ouvrir le chantier »).
  { id: "chantiers",          label: "Fiche chantier (via Opérations)" },
  { id: "planning",           label: "Planning semaine"            },
  { id: "bilan-semaine",      label: "Bilan de semaine"            },
  { id: "alertes",            label: "Alertes"                     },
  { id: "retours-terrain",    label: "Retours du terrain"          },
  { id: "planning-mensuel",   label: "Planning mensuel"            },
  { id: "notes-todo",         label: "Notes & To-do"               },
  { id: "notes-ouvriers",     label: "Notes des ouvriers"          },
  // « Commandes » : retirée du menu de admin, conducteur et comptable
  // (décision de François du 30/11/2026 : les corrections se font dans
  // « Saisie commande », devenue « Scanner un document »). La page existe toujours et peut être redonnée
  // dans Réglages → Accès.
  { id: "commandes",          label: "Commandes"                   },
  { id: "capture-cmd",        label: "Scanner un document"         },
  { id: "rapprochement",      label: "Rapprochement factures"      },
  { id: "encours-fournisseurs", label: "Encours fournisseurs"      },
  // Rapprochement factures, tâche 15 : admin SEULEMENT (décision de François
  // du 30/11/2026) — présent uniquement dans la liste par défaut d'admin, qui
  // le reçoit par l'auto-grant de fin de loadAccessConfig.
  { id: "bl-en-attente",      label: "BL en attente de facture"    },
  // Banque et factures, tâche 4 : admin SEULEMENT (décision de François du
  // 02/12/2026) — présent uniquement dans la liste par défaut d'admin, qui le
  // reçoit par l'auto-grant de fin de loadAccessConfig. Les données sont en
  // plus protégées en base (lecture réservée aux administrateurs actifs).
  { id: "banque",             label: "Banque"                      },
  { id: "planning-commandes", label: "Planning commandes (5 sem.)" },
  { id: "equipe",             label: "Équipe"                      },
  { id: "qualite-cr",         label: "Qualité des comptes rendus"  },
  { id: "inventaire-equipes", label: "Inventaire des équipes"      },
  { id: "validation",        label: "Validation fin de journée"   },
  { id: "heures-salaries",    label: "Heures des salariés"         },
  { id: "plans",              label: "Plans"                       },
  { id: "phasage-v2",         label: "Phasage"                     },
  { id: "operations",         label: "Opérations"                  },
  // « Plan v2 » (division de bâtiments) n'est plus une page de Rénovation :
  // depuis le 10/12/2026 (décision de François) c'est l'espace « Profero Plan »
  // du portail, ouvert d'après le rôle (ROLES_PROFERO_PLAN, src/constants.js).
  // L'identifiant « plan_v2 » peut rester dans planning_config.
  // access_pages_renovation : il est ignoré (estPageRenovation ci-dessous).
  // Fiche sécurité, tâche 9 : justificatifs permanents de l'entreprise
  // (admin + conducteur, accord de François du 25/11/2026).
  { id: "justificatifs-entreprise", label: "Justificatifs entreprise" },
  { id: "bibliotheque",       label: "Biblio. ouvrages"            },
  { id: "biblio-materiaux",   label: "Biblio. matériaux"           },
  { id: "suggestions-mat",    label: "Suggestions de matériaux"    },
  { id: "info-client",        label: "Chiffrage"                   },
  { id: "etats-financiers",   label: "États financiers"            },
  { id: "guide-ouvrages",     label: "Guide ouvrages"              },
  { id: "journal-maj",        label: "Journal des MAJ"             },
  { id: "admin",              label: "Réglages"                    },
];

export const PAGES_INVEST = [
  { id: "dashboard",        label: "Tableau de bord" },
  { id: "prospection",     label: "Prospection" },
  { id: "crm",             label: "CRM Clients" },
  { id: "sourcing",        label: "Sourcing" },
  { id: "biens",           label: "Biens" },
  { id: "opportunites",    label: "Opportunités" },
  { id: "simulateur",      label: "Simulateur" },
  { id: "etat_des_lieux",  label: "État des lieux" },
  { id: "urbanisme",       label: "Urbanisme" },
  { id: "finance",         label: "Finance" },
  { id: "suivi_financier", label: "Suivi financier" },
  // Actualités immobilières (quotidien) : TOUS les rôles Invest (décision de
  // Matthieu du 14/12/2026 : « Ok pour tous les rôles dans profero invest »).
  // Rien côté Rénovation. La base lit la même liste (invest_peut_voir).
  { id: "actualites",      label: "Actualités immobilières" },
  { id: "admin",           label: "Admin" },
];

// ─── RÔLES PAR DÉFAUT ────────────────────────────────────────────────────────

export const ROLES_DEFAULT_RENOVATION = [
  { id: "admin",      label: "Administrateur",        color: "#FFC200" },
  { id: "conducteur", label: "Conducteur de travaux", color: "#50c878" },
  { id: "commercial", label: "Commercial",            color: "#4db8ff" },
  { id: "comptable",  label: "Comptable",             color: "#c084fc" },
  // Lot 6 (Refonte Opérations) : opérations, chantiers, clients, chiffrage,
  // devis ; valide les étapes Étude et Contrat du cycle de vie
  // (src/Renovation/roleChargeAffaires.mjs).
  { id: "charge_affaires", label: "Chargé d'affaires",  color: "#14b8a6" },
  // Rôle terrain : accède uniquement à l'espace ouvrier dédié (composant
  // EspaceOuvrier, routé au niveau authState), jamais aux pages bureau.
  { id: "ouvrier",    label: "Ouvrier",               color: "#f59e0b" },
];

export const ROLES_DEFAULT_INVEST = [
  { id: "admin",      label: "Administrateur", color: "#d6a84c" },
  { id: "direction",  label: "Direction",      color: "#C9A84C" },
  { id: "commercial", label: "Commercial",     color: "#50c878" },
  { id: "conseiller", label: "Conseiller",     color: "#8B5CF6" },
];

// ─── MATRICE PAR DÉFAUT RÉNOVATION ───────────────────────────────────────────

export const ROLE_PAGES_DEFAULT_RENOVATION = {
  admin: [
    "dashboard",
    "chantiers",
    "planning",
    "bilan-semaine",
    "alertes",
    "retours-terrain",
    "planning-mensuel",
    "notes-todo",
    "notes-ouvriers",
    "capture-cmd",
    "rapprochement",
    "encours-fournisseurs",
    "bl-en-attente",
    "banque",
    "planning-commandes",
    "equipe",
    "qualite-cr",
    "inventaire-equipes",
    "validation",
    "heures-salaries",
    "plans",
    "phasage-v2",
    "operations",
    "justificatifs-entreprise",
    "bibliotheque",
    "biblio-materiaux",
    "suggestions-mat",
    "info-client",
    "etats-financiers",
    "guide-ouvrages",
    "journal-maj",
    "admin",
  ],

  conducteur: [
    "dashboard",
    "chantiers",
    "planning",
    "bilan-semaine",
    "alertes",
    "retours-terrain",
    "planning-mensuel",
    "notes-todo",
    "notes-ouvriers",
    "capture-cmd",
    "rapprochement",
    "encours-fournisseurs",
    "planning-commandes",
    "equipe",
    "qualite-cr",
    "inventaire-equipes",
    "validation",
    "heures-salaries",
    "plans",
    "phasage-v2",
    "operations",
    "justificatifs-entreprise",
    "bibliotheque",
    "biblio-materiaux",
    "suggestions-mat",
    "info-client",
    "journal-maj",
  ],

  commercial: [
    "dashboard",
    "chantiers",
    "operations",
    "planning",
    "notes-ouvriers",
    "plans",
    "info-client",
    "journal-maj",
  ],

  comptable: [
    "dashboard",
    "chantiers",
    "bilan-semaine",
    "notes-ouvriers",
    "rapprochement",
    "encours-fournisseurs",
    "biblio-materiaux",
    "phasage-v2",
    "operations",
    "heures-salaries",
    "etats-financiers",
    "journal-maj",
  ],

  // Lot 6 : Opérations, fiche chantier, Chiffrage, Journal des MAJ. Aucune
  // page financière globale ni d'administration (liste dans
  // src/Renovation/roleChargeAffaires.mjs, contrôlée par verif-refonte-lot6).
  charge_affaires: [
    "operations",
    "chantiers",
    "info-client",
    "journal-maj",
  ],

  // Espace ouvrier : identifiants de pages DÉDIÉS, distincts des pages bureau
  // ci-dessus. Ils correspondent aux 6 onglets du composant EspaceOuvrier et
  // ne sont volontairement pas listés dans PAGES_RENOVATION (la matrice Admin
  // ne gère que les pages bureau ; l'espace ouvrier a sa propre navigation).
  ouvrier: [
    "ouvrier-dashboard",
    "ouvrier-planning",
    "ouvrier-chantiers",
    "ouvrier-compte-rendu",
    "ouvrier-demande-commande",
    "ouvrier-notes",
  ],
};

// ─── MATRICE PAR DÉFAUT INVEST ───────────────────────────────────────────────
//
// Important :
// - La clé technique principale doit être "admin"
// - Les alias "Admin" et "Super Admin" sont conservés pour éviter de casser
//   une ancienne configuration ou un profil utilisateur existant.
// - PageInvest utilise souvent profil.role || "admin".
// - Le fallback de sécurité cherche ROLE_PAGES_DEFAULT_INVEST.admin.

const INVEST_ADMIN_PAGES = [
  "dashboard",
  "prospection",
  "crm",
  "sourcing",
  "biens",
  "opportunites",
  "simulateur",
  "etat_des_lieux",
  "urbanisme",
  "finance",
  "suivi_financier",
  "actualites",
  "admin",
];

const INVEST_DIRECTION_PAGES = [
  "dashboard",
  "prospection",
  "crm",
  "sourcing",
  "biens",
  "opportunites",
  "simulateur",
  "etat_des_lieux",
  "urbanisme",
  "finance",
  "suivi_financier",
  "actualites",
];

const INVEST_COMMERCIAL_PAGES = [
  "dashboard",
  "prospection",
  "crm",
  "biens",
  "opportunites",
  "simulateur",
  "etat_des_lieux",
  "urbanisme",
  "actualites",
];

const INVEST_CONSEILLER_PAGES = [
  "dashboard",
  "prospection",
  "crm",
  "biens",
  "opportunites",
  "simulateur",
  "etat_des_lieux",
  "urbanisme",
  "actualites",
];

export const ROLE_PAGES_DEFAULT_INVEST = {
  admin: INVEST_ADMIN_PAGES,

  // Alias conservés pour compatibilité avec les anciens profils / anciennes configs
  Admin: INVEST_ADMIN_PAGES,
  "Super Admin": INVEST_ADMIN_PAGES,

  direction: INVEST_DIRECTION_PAGES,
  Direction: INVEST_DIRECTION_PAGES,

  commercial: INVEST_COMMERCIAL_PAGES,
  Commercial: INVEST_COMMERCIAL_PAGES,

  conseiller: INVEST_CONSEILLER_PAGES,
  Conseiller: INVEST_CONSEILLER_PAGES,
};

// ─── HELPERS ─────────────────────────────────────────────────────────────────

function normalizeRoleId(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, "_")
    .toLowerCase();
}

function uniqueArray(arr) {
  return Array.from(new Set((arr || []).filter(Boolean)));
}

function getDefaults(branch) {
  if (branch === "invest") {
    return {
      pages:     PAGES_INVEST,
      roles:     ROLES_DEFAULT_INVEST,
      rolePages: ROLE_PAGES_DEFAULT_INVEST,
      keyRoles:  "access_roles_invest",
      keyPages:  "access_pages_invest",
    };
  }

  return {
    pages:     PAGES_RENOVATION,
    roles:     ROLES_DEFAULT_RENOVATION,
    rolePages: ROLE_PAGES_DEFAULT_RENOVATION,
    keyRoles:  "access_roles_renovation",
    keyPages:  "access_pages_renovation",
  };
}

function getDefaultPagesForRole(def, roleId) {
  if (!roleId) return [];

  if (Array.isArray(def.rolePages?.[roleId])) {
    return def.rolePages[roleId];
  }

  const normalized = normalizeRoleId(roleId);

  if (Array.isArray(def.rolePages?.[normalized])) {
    return def.rolePages[normalized];
  }

  if (normalized === "super_admin" || normalized === "admin" || normalized === "administrateur") {
    return def.rolePages.admin || [];
  }

  if (normalized === "direction") {
    return def.rolePages.direction || [];
  }

  if (normalized === "commercial") {
    return def.rolePages.commercial || [];
  }

  if (normalized === "conseiller") {
    return def.rolePages.conseiller || [];
  }

  return [];
}

function normalizeSavedRolePages(rolePages, branch) {
  if (!rolePages || typeof rolePages !== "object") return {};

  const next = { ...rolePages };

  if (branch === "invest") {
    // Compatibilité anciennes clés
    if (Array.isArray(next["Admin"]) && !Array.isArray(next.admin)) {
      next.admin = next["Admin"];
    }

    if (Array.isArray(next["Super Admin"]) && !Array.isArray(next.admin)) {
      next.admin = next["Super Admin"];
    }

    if (Array.isArray(next["Direction"]) && !Array.isArray(next.direction)) {
      next.direction = next["Direction"];
    }

    if (Array.isArray(next["Commercial"]) && !Array.isArray(next.commercial)) {
      next.commercial = next["Commercial"];
    }

    if (Array.isArray(next["Conseiller"]) && !Array.isArray(next.conseiller)) {
      next.conseiller = next["Conseiller"];
    }
  }

  return next;
}

// ─── CHARGEMENT ──────────────────────────────────────────────────────────────
//
// Renvoie { roles, rolePages } pour la branche donnée, avec fallback propre.
// Si la config Supabase est absente ou incomplète, on complète avec les défauts.
// Si une nouvelle page est ajoutée, l'admin la récupère automatiquement.

export async function loadAccessConfig(branch = "renovation") {
  const def = getDefaults(branch);

  let roles = def.roles;
  let rolePages = { ...def.rolePages };

  try {
    const { data } = await supabase
      .from("planning_config")
      .select("key,value")
      .in("key", [def.keyRoles, def.keyPages]);

    if (Array.isArray(data)) {
      for (const row of data) {
        if (
          row.key === def.keyRoles &&
          row.value &&
          Array.isArray(row.value.items) &&
          row.value.items.length > 0
        ) {
          roles = row.value.items.map((x) => ({
            id:    x.id    || normalizeRoleId(x.label) || "role",
            label: x.label || x.id || "Rôle",
            color: x.color || "#888888",
          }));
        }

        if (
          row.key === def.keyPages &&
          row.value &&
          typeof row.value === "object" &&
          !Array.isArray(row.value)
        ) {
          rolePages = {
            ...rolePages,
            ...normalizeSavedRolePages(row.value, branch),
          };
        }
      }
    }
  } catch (e) {
    console.warn("loadAccessConfig:", e?.message || e);
  }

  // Garantir une entrée propre pour chaque rôle connu.
  for (const r of roles) {
    if (!Array.isArray(rolePages[r.id])) {
      const fallbackPages = getDefaultPagesForRole(def, r.id);
      rolePages[r.id] = Array.isArray(fallbackPages) ? [...fallbackPages] : [];
    }
  }

  // Sécurité spécifique Invest : garantir les alias admin principaux.
  if (branch === "invest") {
    const adminPages = uniqueArray([
      ...(rolePages.admin || []),
      ...(rolePages.Admin || []),
      ...(rolePages["Super Admin"] || []),
      ...(def.rolePages.admin || []),
    ]);

    rolePages.admin = adminPages;
    rolePages.Admin = adminPages;
    rolePages["Super Admin"] = adminPages;
  }

  // Auto-grant admin pour les nouvelles pages de la branche.
  // Évite qu'une nouvelle page comme "prospection" reste invisible.
  const adminDefault = def.rolePages.admin || [];
  const adminSaved = rolePages.admin || [];
  const adminMissing = adminDefault.filter((p) => !adminSaved.includes(p));

  if (adminMissing.length > 0) {
    rolePages.admin = uniqueArray([...adminSaved, ...adminMissing]);

    if (branch === "invest") {
      rolePages.Admin = rolePages.admin;
      rolePages["Super Admin"] = rolePages.admin;
    }
  }

  return { roles, rolePages };
}

// ─── SAUVEGARDE ──────────────────────────────────────────────────────────────

export async function saveAccessConfig(branch, { roles, rolePages }) {
  const def = getDefaults(branch);

  const cleanRoles = Array.isArray(roles) ? roles : def.roles;
  const cleanRolePages = rolePages && typeof rolePages === "object" ? rolePages : def.rolePages;

  const rolesPayload = { items: cleanRoles };
  const pagesPayload = { ...cleanRolePages };

  const { error: e1 } = await supabase
    .from("planning_config")
    .upsert(
      { key: def.keyRoles, value: rolesPayload },
      { onConflict: "key" }
    );

  const { error: e2 } = await supabase
    .from("planning_config")
    .upsert(
      { key: def.keyPages, value: pagesPayload },
      { onConflict: "key" }
    );

  return { error: e1 || e2 || null };
}

// ─── CHECK D'ACCÈS ───────────────────────────────────────────────────────────
//
// canAccess(rolePages, role, page)
// Retourne true si le rôle a accès à la page.
// Sécurisé contre les rôles non trouvés, anciennes clés Admin / Super Admin,
// ou rolePages incomplet.

export function canAccess(rolePages, role, page) {
  if (!rolePages || !role || !page) return false;

  const direct = rolePages[role];
  if (Array.isArray(direct)) return direct.includes(page);

  const normalized = normalizeRoleId(role);

  const normalizedMatch = rolePages[normalized];
  if (Array.isArray(normalizedMatch)) return normalizedMatch.includes(page);

  if (
    normalized === "admin" ||
    normalized === "super_admin" ||
    normalized === "administrateur"
  ) {
    const adminPages =
      rolePages.admin ||
      rolePages.Admin ||
      rolePages["Super Admin"] ||
      [];

    return Array.isArray(adminPages) ? adminPages.includes(page) : false;
  }

  if (normalized === "direction") {
    const directionPages = rolePages.direction || rolePages.Direction || [];
    return Array.isArray(directionPages) ? directionPages.includes(page) : false;
  }

  if (normalized === "commercial") {
    const commercialPages = rolePages.commercial || rolePages.Commercial || [];
    return Array.isArray(commercialPages) ? commercialPages.includes(page) : false;
  }

  if (normalized === "conseiller") {
    const conseillerPages = rolePages.conseiller || rolePages.Conseiller || [];
    return Array.isArray(conseillerPages) ? conseillerPages.includes(page) : false;
  }

  return false;
}

// Vrai si l'identifiant est une page bureau de Rénovation. Une page inconnue
// (retirée, ou passée dans un autre espace comme « plan_v2 ») que la liste
// enregistrée en base contiendrait encore est ainsi ignorée par MainApp.
export function estPageRenovation(page) {
  return PAGES_RENOVATION.some((p) => p.id === page);
}

// ─── LISTE DES PAGES D'UNE BRANCHE ───────────────────────────────────────────

export function pagesForBranch(branch) {
  return branch === "invest" ? PAGES_INVEST : PAGES_RENOVATION;
}
