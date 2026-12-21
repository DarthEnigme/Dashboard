import { redirect } from "next/navigation";
import { fileHash, loadConfig, readRaw } from "@/lib/config/load";
import { maskRaw, sanitize } from "@/lib/config/sanitize";
import { canEdit, clientAuth } from "@/lib/auth";
import { configVersion } from "@/lib/config/watch";
import { viewerPrefs } from "@/lib/userLook";
import { hasOwnLook, withPrefs } from "@/lib/look";
import { SettingsApp } from "@/components/settings/SettingsApp";

export const dynamic = "force-dynamic";

export const metadata = { title: "Settings" };

export default async function Settings() {
  if (!(await canEdit())) {
    const auth = await clientAuth();
    redirect(auth.user ? "/" : auth.needsSetup ? "/setup" : "/login");
  }
  const version = configVersion();
  const hash = fileHash("settings");
  const initial = (maskRaw("settings", readRaw("settings")) ?? {}) as Record<string, unknown>;
  const fallback = sanitize(loadConfig()).settings;
  // The admin's own look, if they have one: the page keeps it until they edit the global look.
  const prefs = await viewerPrefs();
  const own = hasOwnLook(prefs) ? withPrefs(fallback, prefs) : undefined;
  return <SettingsApp initial={initial} hash={hash} fallback={fallback} own={own} version={version} />;
}
