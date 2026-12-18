import type { InfoWidgetDefinition, InfoWidgetInfo } from "./types";
import { clock, finance, greeting, status, stocks, tasks, trip } from "./local";
import { weather } from "./weather";
import { resources } from "./resources";
import { glancesInfo } from "./glances";
import { prometheusInfo } from "./prometheus";
import { markets } from "./markets";
import { currency } from "./currency";

// The info widget registry. Each widget is one definition (label, form, schema and, when the
// server fetches its data, that fetch) in its own module; to add one, write it and list it here.
// The editor's picker and form, which settings are masked and the check before a save
// (lib/config/checkSettings.ts) are read from these definitions. Server-only: the browser gets
// infoWidgetCatalog() from /api/info.

/** In the editor's picker order. */
export const infoWidgetList: readonly InfoWidgetDefinition[] = [
  greeting, clock, trip, stocks, tasks, status, finance,
  weather, resources, glancesInfo, prometheusInfo, markets, currency,
];

const byType = new Map(infoWidgetList.map((w) => [w.type, w]));

/** The definition behind an info widget's `type`, if there is one. */
export const getInfoWidget = (type: string): InfoWidgetDefinition | undefined => byType.get(type);

/** The browser's view of an info widget: its label and form, no code or schema. */
export const infoWidgetInfo = ({ type, label, fields }: InfoWidgetDefinition): InfoWidgetInfo => ({ type, label, fields });

/** Every info widget's info, in picker order (served at /api/info). */
export const infoWidgetCatalog = (): InfoWidgetInfo[] => infoWidgetList.map(infoWidgetInfo);
