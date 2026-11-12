import type { ComponentType } from "react";
import type { ExtensionDefinition, ExtensionNavItem, ExtensionView } from "./types";

/**
 * A extension nav item as handed to the shell: the manifest entry plus the
 * translation namespace of the owning extension (its manifest `id`), so the
 * shell renders `t(`${namespace}:${labelKey}`)` without extension internals.
 */
export interface ExtensionNavEntry extends ExtensionNavItem {
  namespace: string;
}

/**
 * Extension registry.
 *
 * Discovery is build-time: every `src/extensions/<id>/index.ts` is eagerly
 * bundled and its default export is taken as the extension manifest. Activation
 * filters only the presentation selectors; disabled code remains bundled.
 * Broken manifests fail typecheck/build or registry initialization rather than
 * degrading silently.
 *
 * This glob is the platform's only scan of the extensions tree; everything
 * else a extension contributes (nav items, views, locale bundles) arrives
 * through the typed manifest.
 */

const modules = import.meta.glob<{ default: ExtensionDefinition }>(
  "./*/index.ts",
  { eager: true },
);

export const extensions: ExtensionDefinition[] = Object.values(modules).map(
  (module) => module.default,
);

const extensionIds = new Set<string>();
const navIds = new Set<string>();
const viewIds = new Set<string>();
const coreViewIds = new Set(["chat", "scheduled-tasks"]);
const snakeCaseId = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;

for (const extension of extensions) {
  if (!snakeCaseId.test(extension.id)) {
    throw new Error(`Extension id must be snake_case: ${extension.id}`);
  }
  if (extensionIds.has(extension.id)) {
    throw new Error(`Duplicate Extension id: ${extension.id}`);
  }
  extensionIds.add(extension.id);

  const extensionViewIds = new Set<string>();
  for (const view of extension.contributes.views ?? []) {
    if (!view.id.trim()) {
      throw new Error(`Extension view id cannot be empty: ${extension.id}`);
    }
    if (coreViewIds.has(view.id)) {
      throw new Error(`Extension view id is reserved: ${view.id}`);
    }
    if (viewIds.has(view.id)) {
      throw new Error(`Duplicate Extension view id: ${view.id}`);
    }
    extensionViewIds.add(view.id);
    viewIds.add(view.id);
  }

  for (const item of extension.contributes.navItems ?? []) {
    if (!item.id.trim()) {
      throw new Error(`Extension navigation id cannot be empty: ${extension.id}`);
    }
    if (navIds.has(item.id)) {
      throw new Error(`Duplicate Extension navigation id: ${item.id}`);
    }
    if (!extensionViewIds.has(item.id)) {
      throw new Error(
        `Extension navigation item has no matching view: ${extension.id}/${item.id}`,
      );
    }
    navIds.add(item.id);
  }
}

function enabledExtensions(enabledIds: ReadonlySet<string>) {
  return extensions.filter((extension) => enabledIds.has(extension.id));
}

/** Enabled nav items contributed to the sidebar, in scan order. */
export function navItems(
  enabledIds: ReadonlySet<string>,
): ExtensionNavEntry[] {
  return enabledExtensions(enabledIds).flatMap((extension) =>
    (extension.contributes.navItems ?? []).map((item) => ({
      ...item,
      namespace: extension.id,
    })),
  );
}

/** The enabled view contributed for `id`, if any extension provides one. */
export function viewFor(
  id: string,
  enabledIds: ReadonlySet<string>,
): ExtensionView | undefined {
  for (const extension of enabledExtensions(enabledIds)) {
    const view = extension.contributes.views?.find((view) => view.id === id);
    if (view) return view;
  }
  return undefined;
}

export function hasView(id: string): boolean {
  return viewIds.has(id);
}

/** Enabled tool-card registrar components, in scan order. */
export function toolCardComponents(
  enabledIds: ReadonlySet<string>,
): ComponentType[] {
  return enabledExtensions(enabledIds).flatMap(
    (extension) => extension.contributes.toolCards ?? [],
  );
}
