// Supabase Edge Function — send-mission-daily-reminders
// Envoie chaque jour une relance Gmail pour les tâches ouvertes dont la date d'échéance est atteinte ou dépassée.
//
// Tâche 14b du portail client Invest : quand le responsable de la tâche est « Client »,
// le client reçoit la relance au MODÈLE UNIQUE des e-mails clients (HTML + texte,
// ../_partage/emailsMissionClient.mjs), jamais la relance interne (règle de relance,
// lien Drive). Si le modèle refuse de construire l'e-mail, rien ne part : l'erreur est
// écrite sur la tâche (notification_status « erreur_relance »), comme une erreur d'envoi.
// La relance aux collaborateurs est inchangée (texte brut).
//
// Décision de Matthieu (11/12/2026) : aucune relance à un client tant que le réglage
// planning_config « relance_quotidienne_clients » ne vaut pas exactement
// { "envoi_reel": true } (absent, illisible ou autre valeur = coupé). Coupé : les tâches
// « Client » ne sont ni envoyées, ni marquées relancées, ni marquées en erreur ; elles
// sont comptées à part dans la réponse (bloque_clients + bloque_clients_motif).

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  estResponsableClient, construireEmailRelanceClient, lireInterrupteurRelanceClients,
  CLE_RELANCE_CLIENTS, RESPONSABLE_CLIENT,
} from "../_partage/emailsMissionClient.mjs";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function required(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Secret Supabase manquant : ${name}`);
  return value;
}

function base64UrlEncode(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function encodeHeader(value: string): string {
  const bytes = new TextEncoder().encode(value || "");
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

function buildMime({ from, to, subject, body }: { from: string; to: string; subject: string; body: string }) {
  return [
    `From: Profero Invest <${from}>`,
    `To: ${to}`,
    `Subject: ${encodeHeader(subject || "Relance Profero Invest")}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: 8bit",
    "",
    body || "",
  ].join("\r\n");
}

function base64Lignes(input: string): string {
  const bytes = new TextEncoder().encode(input || "");
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return (btoa(binary).match(/.{1,76}/g) || [""]).join("\r\n");
}

// E-mail client : texte ET HTML (multipart/alternative), contenu en base64 (lignes courtes, accents sûrs).
function buildMimeClient({ from, to, subject, body, html }: { from: string; to: string; subject: string; body: string; html: string }) {
  const frontiere = "profero-invest-" + crypto.randomUUID();
  return [
    `From: Profero Invest <${from}>`,
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${frontiere}"`,
    "",
    `--${frontiere}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    base64Lignes(body),
    `--${frontiere}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    base64Lignes(html),
    `--${frontiere}--`,
    "",
  ].join("\r\n");
}

async function getGmailAccessToken() {
  const clientId = required("GMAIL_CLIENT_ID");
  const clientSecret = required("GMAIL_CLIENT_SECRET");
  const refreshToken = required("GMAIL_REFRESH_TOKEN");

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  const tokenText = await res.text();
  let tokenJson: any = {};
  try { tokenJson = JSON.parse(tokenText); } catch { tokenJson = { raw: tokenText }; }

  if (!res.ok || !tokenJson.access_token) {
    const detail = tokenJson.error_description || tokenJson.error || tokenJson.raw || res.status;
    throw new Error(`Token Gmail refusé : ${detail}`);
  }
  return tokenJson.access_token as string;
}

async function sendGmailMessage(accessToken: string, payload: { to: string; subject: string; body: string; html?: string }) {
  const sender = required("GMAIL_SENDER_EMAIL");
  const raw = base64UrlEncode(payload.html
    ? buildMimeClient({ from: sender, to: payload.to, subject: payload.subject, body: payload.body, html: payload.html })
    : buildMime({
      from: sender,
      to: payload.to,
      subject: payload.subject,
      body: payload.body,
    }));

  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ raw }),
  });

  const gmailText = await res.text();
  let gmailJson: any = {};
  try { gmailJson = JSON.parse(gmailText); } catch { gmailJson = { raw: gmailText }; }

  if (!res.ok) {
    const detail = gmailJson?.error?.message || gmailJson?.error || gmailJson.raw || res.status;
    throw new Error(`Gmail API refusée : ${detail}`);
  }
  return gmailJson;
}

function frDate(value?: string | null) {
  if (!value) return "—";
  try { return new Date(value).toLocaleDateString("fr-FR"); } catch { return value; }
}

function clientName(action: any) {
  const c = action?.client || {};
  return `${c.prenom || ""} ${c.nom || ""}`.trim() || c.email || "Client";
}

function joursDeRetard(action: any, todayIso: string) {
  const due = action?.due_date || todayIso;
  return Math.max(0, Math.floor((new Date(todayIso).getTime() - new Date(due).getTime()) / 86400000));
}

function buildReminder(action: any, todayIso: string) {
  const name = clientName(action);
  const due = action?.due_date || todayIso;
  const daysLate = joursDeRetard(action, todayIso);
  const subject = `[Profero Invest] Relance tâche échue — ${action?.action_title || "Action mission"}`;
  const body = [
    `Bonjour ${action?.responsable || ""},`,
    "",
    `Relance automatique : cette tâche est arrivée à échéance${daysLate > 0 ? ` depuis ${daysLate} jour(s)` : " aujourd'hui"}.`,
    "",
    `Client : ${name}`,
    `Étape : ${action?.step_label || "—"}`,
    `Action : ${action?.action_title || "—"}`,
    `Date échéance : ${frDate(due)}`,
    action?.relance_rule ? `Règle de relance : ${action.relance_rule}` : null,
    action?.justificatif_drive_url ? `Pièce liée : ${action.justificatif_drive_url}` : null,
    "",
    "Merci de traiter l'action ou de mettre à jour son statut dans l'application Profero.",
    "",
    "Bonne journée,",
    "Profero Invest",
  ].filter(Boolean).join("\n");
  return { subject, body };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    const todayIso = String(body?.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const limit = Math.min(Number(body?.limit || 100), 200);

    const supabaseUrl = required("SUPABASE_URL");
    const serviceRoleKey = required("SUPABASE_SERVICE_ROLE_KEY");
    const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

    // Interrupteur de la relance aux clients : lu AVANT toute lecture des tâches et tout envoi.
    const { data: cfgRelance, error: eCfgRelance } = await supabase
      .from("planning_config").select("value").eq("key", CLE_RELANCE_CLIENTS).maybeSingle();
    const relanceClients = lireInterrupteurRelanceClients(eCfgRelance ? null : cfgRelance?.value ?? null, { erreurLecture: !!eCfgRelance });

    // Coupé : les tâches « Client » ne sont pas lues dans la liste à envoyer (elles ne sont jamais
    // marquées relancées, elles ne doivent pas occuper la limite au détriment des collaborateurs).
    let requete = supabase
      .from("invest_mission_actions")
      .select("*, client:invest_clients(id,nom,prenom,email)")
      .in("status", ["a_faire", "en_cours", "bloque"])
      .eq("due_reminder_enabled", true)
      .lte("due_date", todayIso);
    if (!relanceClients.envoiReel) requete = requete.or(`responsable.is.null,responsable.neq.${RESPONSABLE_CLIENT}`);
    const { data: candidates, error: queryError } = await requete
      .order("due_date", { ascending: true })
      .limit(limit);

    if (queryError) throw new Error(`Lecture actions impossible : ${queryError.message}`);

    // Tâches « Client » retenues par l'interrupteur : comptées à part (l'impossibilité reste visible).
    let bloqueClients: number | null = 0;
    let bloqueClientsErreur: string | null = null;
    if (!relanceClients.envoiReel) {
      const { count, error: eCount } = await supabase
        .from("invest_mission_actions")
        .select("id", { count: "exact", head: true })
        .in("status", ["a_faire", "en_cours", "bloque"])
        .eq("due_reminder_enabled", true)
        .lte("due_date", todayIso)
        .eq("responsable", RESPONSABLE_CLIENT)
        .not("responsable_email", "is", null)
        .or(`last_reminder_sent_at.is.null,last_reminder_sent_at.lt.${todayIso}`);
      if (eCount) { bloqueClients = null; bloqueClientsErreur = `comptage des relances clients retenues impossible : ${eCount.message}`; }
      else bloqueClients = count ?? 0;
    }

    const dues = (candidates || []).filter((a: any) => {
      if (!a?.responsable_email) return false;
      const last = a?.last_reminder_sent_at ? String(a.last_reminder_sent_at).slice(0, 10) : "";
      return !last || last < todayIso;
    });
    // Filet : une tâche « Client » écrite autrement (espaces) passée par la requête est retenue ici aussi.
    const retenuesIci = relanceClients.envoiReel ? [] : dues.filter((a: any) => estResponsableClient(a?.responsable));
    if (bloqueClients !== null) bloqueClients += retenuesIci.length;
    const actions = relanceClients.envoiReel ? dues : dues.filter((a: any) => !estResponsableClient(a?.responsable));

    const accessToken = actions.length ? await getGmailAccessToken() : "";
    let sent = 0;
    let skipped = (candidates || []).length - dues.length;
    const errors: Array<{ id: string; error: string }> = [];

    for (const action of actions) {
      try {
        // Responsable « Client » : relance au modèle unique des e-mails clients (lève une erreur si
        // l'e-mail ne peut pas être construit : rien ne part, l'erreur est notée sur la tâche).
        const pourClient = estResponsableClient(action?.responsable);
        if (pourClient && !relanceClients.envoiReel) continue; // jamais atteint (filtré plus haut) : garde-fou
        const courrielClient = pourClient
          ? construireEmailRelanceClient({ action, client: action?.client || {}, joursRetard: joursDeRetard(action, todayIso) })
          : null;
        const { subject, body } = courrielClient ? { subject: courrielClient.sujet, body: courrielClient.texte } : buildReminder(action, todayIso);
        const gmail = await sendGmailMessage(accessToken, { to: action.responsable_email, subject, body, html: courrielClient?.html });
        const now = new Date().toISOString();
        const { error: updateError } = await supabase.from("invest_mission_actions").update({
          last_reminder_sent_at: now,
          reminder_count: Number(action.reminder_count || 0) + 1,
          reminder_error: null,
          notification_status: "relance_envoyee",
          notification_subject: subject,
          notification_body: body,
          notification_prepared_at: now,
          notification_last_recipient: action.responsable_email,
          gmail_message_id: gmail.id || action.gmail_message_id || null,
          updated_at: now,
        }).eq("id", action.id);
        if (updateError) throw new Error(`Email envoyé, mais mise à jour Supabase impossible : ${updateError.message}`);
        sent += 1;
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        errors.push({ id: action.id, error: message });
        await supabase.from("invest_mission_actions").update({
          reminder_error: message,
          notification_status: "erreur_relance",
          notification_error: message,
          updated_at: new Date().toISOString(),
        }).eq("id", action.id);
      }
    }

    return json({
      ok: true, date: todayIso, candidates: (candidates || []).length, sent, skipped, errors,
      relance_clients: relanceClients.envoiReel ? "autorisée" : "coupée",
      bloque_clients: bloqueClients,
      bloque_clients_motif: relanceClients.envoiReel ? null : relanceClients.motif,
      ...(bloqueClientsErreur ? { bloque_clients_erreur: bloqueClientsErreur } : {}),
    }, 200);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("send-mission-daily-reminders error:", message);
    return json({ error: message }, 500);
  }
});