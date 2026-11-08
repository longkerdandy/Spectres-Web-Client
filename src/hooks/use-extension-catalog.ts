import { useCallback, useEffect, useState } from "react";
import {
  getExtensionCatalog,
  type ExtensionCatalog,
  type ExtensionState,
} from "@/extension-state-api";

interface CatalogState {
  catalog: ExtensionCatalog | null;
  loading: boolean;
  error: Error | null;
}

export function useExtensionCatalog() {
  const [state, setState] = useState<CatalogState>({
    catalog: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    void getExtensionCatalog(controller.signal)
      .then((catalog) => {
        if (!controller.signal.aborted) {
          setState({ catalog, loading: false, error: null });
        }
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            catalog: null,
            loading: false,
            error: reason instanceof Error ? reason : new Error(String(reason)),
          });
        }
      });
    return () => controller.abort();
  }, []);

  const applyExtensionState = useCallback((updated: ExtensionState) => {
    setState((current) => ({
      ...current,
      catalog: current.catalog
        ? {
            items: current.catalog.items.map((item) =>
              item.id === updated.id ? updated : item,
            ),
          }
        : null,
    }));
  }, []);

  return { ...state, applyExtensionState };
}
