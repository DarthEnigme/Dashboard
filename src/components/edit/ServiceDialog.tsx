"use client";

import { useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import type { FieldSpec } from "@/integrations/fields";
import { imagesFor, suggest } from "@/integrations/catalog";
import { useIntegrations } from "./useIntegrations";
import { IntegrationPicker } from "./IntegrationPicker";
import { TestConnection } from "./TestConnection";
import { testIntegration, type SavedService } from "./integrationTest";
import { withIntegration, type RawService } from "./serviceForm";
import type { Discovered } from "./DiscoveredPanel";
import { checkFields } from "@/lib/checkFields";
import { tileSizes } from "@/lib/config/schema";
import { visibleField } from "./fields";
import { Icon } from "../Icon";
import { Dialog } from "./Dialog";
import { FieldInput, inputClass, type FormValue } from "./FieldInput";
import { useT } from "@/i18n/client";
import { msg } from "@/i18n";

export type { RawService };


const base: FieldSpec[] = [
  { key: "name", label: msg("Name"), required: true },
  { key: "href", label: msg("Link"), placeholder: "https://service.local" },
  { key: "description", label: msg("Description") },
];

const sizeSpec: FieldSpec = {
  key: "size",
  label: msg("Tile size"),
  kind: "select",
  options: [...tileSizes],
  help: msg("wide = twice the width, tall = with latency chart and lists, large = both. For any other size, drag the tile's corner in the editor's layout."),
};

const iconSpec: FieldSpec = {
  key: "icon",
  label: msg("Icon"),
  placeholder: msg("proxmox, mdi-server, si-docker or a URL"),
  help: msg("Names come from dashboardicons.com."),
};

const recordSpec: FieldSpec = {
  key: "record",
  label: msg("Record history"),
  kind: "boolean",
  help: msg("Store this widget's numbers every minute: charts on the service page, and sparklines on the tile."),
};

const thresholdSpec: FieldSpec = {
  key: "thresholds",
  label: msg("Alert thresholds"),
  kind: "yaml",
  placeholder: msg("CPU: { above: 90, for: 5 }     # minutes past the limit before alerting\n\"Disk /\": { above: 85 }\nBattery: { below: 20 }"),
  help: msg("Per field label. The field turns red past its limit; the alert channels hear about it (and when it's back)."),
};

interface Props {
  title: string;
  initial: RawService;
  /** The service as it is saved (its names in services.yaml), when editing one: where masked secrets come from. */
  saved?: SavedService;
  /** Containers found by Docker discovery: their images help suggest an integration. */
  containers?: Discovered[];
  onClose: () => void;
  onSave: (s: RawService) => Promise<void>;
}

export function ServiceDialog({ title, initial, saved, containers = [], onClose, onSave }: Props) {
  const t = useT();
  const [s, setS] = useState<RawService>(initial);
  const [error, setError] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const set = (k: string, v: unknown) => setS((cur) => ({ ...cur, [k]: v }));
  // A size made by resizing ({ cols, height }) stays as it is unless a preset is picked.
  const customSize = s.size && typeof s.size === "object" ? t("Custom (from resizing)") : undefined;
  const pingMode = s.ping === true ? "link" : typeof s.ping === "string" ? "custom" : typeof s.ping === "object" ? s.ping.type : "off";
  const checkSpec = typeof s.ping === "object" ? checkFields[s.ping.type] : undefined;
  const widgetType = s.widget?.type ?? "";
  const integrations = useIntegrations();
  const widgetSpec = integrations?.get(widgetType);
  const experimental = widgetSpec?.stability === "experimental";
  const container = typeof s.widget?.container === "string" ? s.widget.container : undefined;
  const { name, href, icon } = s;
  const suggested = useMemo(
    () => (integrations ? suggest({ name, href, icon }, integrations.list, { images: imagesFor({ name, container }, containers) }) : []),
    [integrations, name, href, icon, container, containers],
  );

  const setWidgetType = (type: string) => {
    setFieldErrors({});
    setS((cur) => withIntegration(cur, type, integrations?.get(type), initial.widget, t));
  };
  const setWidgetField = (k: string, v: unknown) => {
    setFieldErrors((cur) => Object.fromEntries(Object.entries(cur).filter(([key]) => key !== k)));
    set("widget", { ...s.widget!, [k]: v });
  };

  const submit = async () => {
    if (!s.name?.trim()) return setError(t("Name is required"));
    const missing = widgetSpec?.fields.find((f) => f.required && (s.widget?.[f.key] ?? "") === "");
    if (missing) return setError(`${t(widgetSpec?.label ?? widgetType)}: ${t("{field} is required", { field: t(missing.label) })}`);
    if (pingMode === "link" && !s.href) return setError(t("Pinging the link requires a link"));
    if (pingMode === "http" && !s.href && !(s.ping as { url?: string }).url) return setError(t("Set a URL for the HTTP check, or a link"));
    const missingCheck = checkSpec?.fields.find((f) => f.required && ((s.ping as Record<string, unknown>)[f.key] ?? "") === "");
    if (missingCheck) return setError(t("Status check: {field} is required", { field: t(missingCheck.label) }));
    setBusy(true);
    try {
      // The integration's own schema, on the server (it has the code and the saved secrets).
      if (widgetSpec) {
        const { errors } = await testIntegration({ widget: s.widget, saved, validateOnly: true });
        if (errors) {
          setFieldErrors(errors);
          return setError(`${t(widgetSpec.label)}: ${errors[""] ? t(errors[""]) : t("check the highlighted settings")}`);
        }
      }
      await onSave(s);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title={title} onClose={onClose} onSubmit={submit} error={error} busy={busy}>
      {base.map((f, i) => (
        <FieldInput key={f.key} spec={f} autoFocus={i === 0} value={s[f.key] as FormValue} onChange={(v) => set(f.key, v)} />
      ))}

      <div className="flex items-end gap-3">
        <div className="flex-1">
          <FieldInput spec={iconSpec} value={s.icon} onChange={(v) => set("icon", v)} />
        </div>
        <div className="glass mb-[1.4rem] grid h-12 w-12 shrink-0 place-items-center rounded-xl">
          <Icon icon={s.icon} name={s.name || "?"} size={32} />
        </div>
      </div>

      <FieldInput
        spec={customSize ? { ...sizeSpec, options: [customSize, ...tileSizes] } : sizeSpec}
        value={customSize ?? s.size}
        onChange={(v) => set("size", v === customSize ? s.size : v)}
      />
      <FieldInput spec={visibleField} value={s.visible} onChange={(v) => set("visible", v)} />

      <div className="flex flex-col gap-1.5">
        <label htmlFor="f-ping" className="text-xs font-medium text-muted">{t("Status check")}</label>
        <div className="flex gap-2">
          <select
            id="f-ping"
            value={pingMode}
            onChange={(e) => {
              const v = e.target.value;
              const keep = typeof initial.ping === "object" && initial.ping.type === v ? initial.ping : { type: v };
              set("ping", v === "link" ? true : v === "custom" ? "" : v === "off" ? undefined : keep);
            }}
            className={`${inputClass} w-44 shrink-0`}
          >
            <option value="off">{t("Off")}</option>
            <option value="link">{t("Ping link")}</option>
            <option value="custom">{t("Custom URL")}</option>
            {Object.entries(checkFields).map(([type, c]) => (
              <option key={type} value={type}>
                {t(c.label)}
              </option>
            ))}
          </select>
          {pingMode === "custom" && (
            <input
              value={s.ping as string}
              onChange={(e) => set("ping", e.target.value)}
              placeholder={t("http://10.0.0.5:8080/health")}
              className={inputClass}
              required
            />
          )}
        </div>
        {checkSpec && (
          <div className="mt-1 grid gap-3 rounded-2xl border border-line p-3 sm:grid-cols-2">
            {checkSpec.fields.map((f) => (
              <FieldInput
                key={f.key}
                spec={f}
                value={(s.ping as Record<string, unknown>)[f.key] as FormValue}
                onChange={(v) => set("ping", { ...(s.ping as object), [f.key]: v })}
              />
            ))}
          </div>
        )}
        {pingMode !== "off" && (
          <label className="mt-1 flex cursor-pointer items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={s.alert !== false}
              onChange={(e) => set("alert", e.target.checked ? undefined : false)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            {t("Send down/up alerts for this service")}
          </label>
        )}
      </div>

      <div className="flex flex-col gap-4 rounded-2xl border border-line p-4">
        <IntegrationPicker value={widgetType} onChange={setWidgetType} catalog={integrations} suggested={suggested} />
        {experimental && (
          <p className="text-xs text-muted">{t("Experimental: built from the API docs and tested on recorded responses, not yet on a live server. If a field is wrong or empty, please open an issue.")}</p>
        )}
        {widgetSpec?.docs && (
          <a href={widgetSpec.docs} target="_blank" rel="noreferrer" className="-mt-2 flex w-fit items-center gap-1 text-xs text-accent hover:underline">
            {t("{name} API docs", { name: t(widgetSpec.label) })} <ExternalLink className="h-3 w-3" aria-hidden />
          </a>
        )}
        {widgetSpec?.fields.map((f) => (
          <FieldInput key={f.key} spec={f} value={s.widget?.[f.key] as FormValue} error={fieldErrors[f.key]} onChange={(v) => setWidgetField(f.key, v)} />
        ))}
        {widgetSpec && <TestConnection widget={s.widget} saved={saved} name={s.name} onInvalid={setFieldErrors} />}
        {widgetType && (
          <>
            <FieldInput
              spec={recordSpec}
              value={s.widget?.record as FormValue}
              onChange={(v) => set("widget", { ...s.widget!, record: v || undefined })}
            />
            <FieldInput
              spec={thresholdSpec}
              value={s.widget?.thresholds as FormValue}
              onChange={(v) => set("widget", { ...s.widget!, thresholds: v })}
            />
          </>
        )}
        {widgetSpec && (
          <p className="text-xs text-muted/80">
            {t("Secrets can reference environment variables, e.g.")}{" "}<code className="text-fg">{"{{HOMEPAGE_VAR_MY_KEY}}"}</code>.
          </p>
        )}
      </div>
    </Dialog>
  );
}
