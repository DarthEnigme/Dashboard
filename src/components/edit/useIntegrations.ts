"use client";

import { useMemo } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import type { IntegrationInfo } from "@/integrations/types";

export interface IntegrationCatalog {
  /** In catalog order (grouped by category). */
  list: IntegrationInfo[];
  get(type: string): IntegrationInfo | undefined;
}

/** The integrations the server knows (from /api/integrations); undefined until loaded. */
export function useIntegrations(): IntegrationCatalog | undefined {
  const { data } = useSWR<IntegrationInfo[]>("/api/integrations", fetcher, { revalidateOnFocus: false });
  return useMemo(() => {
    if (!data) return undefined;
    const byType = new Map(data.map((i) => [i.type, i]));
    return { list: data, get: (type) => byType.get(type) };
  }, [data]);
}
