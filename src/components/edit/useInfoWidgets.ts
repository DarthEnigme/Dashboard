"use client";

import { useMemo } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import type { InfoWidgetInfo } from "@/info/types";

export interface InfoWidgetCatalog {
  /** In picker order. */
  list: InfoWidgetInfo[];
  get(type: string): InfoWidgetInfo | undefined;
}

/** The info widgets the server knows (from /api/info); undefined until loaded. */
export function useInfoWidgets(): InfoWidgetCatalog | undefined {
  const { data } = useSWR<InfoWidgetInfo[]>("/api/info", fetcher, { revalidateOnFocus: false });
  return useMemo(() => {
    if (!data) return undefined;
    const byType = new Map(data.map((w) => [w.type, w]));
    return { list: data, get: (type) => byType.get(type) };
  }, [data]);
}
