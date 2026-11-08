import { runtimeRequest } from "@/lib/runtime-api";

export interface ExtensionState {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  updated_at: string;
}

export interface ExtensionCatalog {
  items: ExtensionState[];
}

export function getExtensionCatalog(
  signal?: AbortSignal,
): Promise<ExtensionCatalog> {
  return runtimeRequest<ExtensionCatalog>("/api/v1/extensions", { signal });
}

export function setExtensionEnabled(
  extensionId: string,
  enabled: boolean,
  signal?: AbortSignal,
): Promise<ExtensionState> {
  return runtimeRequest<ExtensionState>(
    `/api/v1/extensions/${encodeURIComponent(extensionId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ enabled }),
      signal,
    },
  );
}
