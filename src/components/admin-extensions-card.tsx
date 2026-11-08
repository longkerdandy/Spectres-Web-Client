import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CircleQuestionMark, Loader2 } from "lucide-react";
import {
  setExtensionEnabled,
  type ExtensionCatalog,
  type ExtensionState,
} from "@/extension-state-api";
import { RuntimeApiError } from "@/lib/runtime-api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface AdminExtensionsCardProps {
  catalog: ExtensionCatalog | null;
  loading: boolean;
  error: Error | null;
  onApplyState: (state: ExtensionState) => void;
}

function formatTimestamp(value: string): string {
  const parts = new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  const values: Record<string, string> = {};
  for (const part of parts) values[part.type] = part.value;
  return `${values.year}-${values.month}-${values.day} ${values.hour}:${values.minute}:${values.second}`;
}

export function AdminExtensionsCard({
  catalog,
  loading,
  error,
  onApplyState,
}: AdminExtensionsCardProps) {
  const { t } = useTranslation("common");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [disableTarget, setDisableTarget] = useState<ExtensionState | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const pendingRef = useRef<string | null>(null);
  const updateController = useRef<AbortController | null>(null);

  useEffect(() => () => updateController.current?.abort(), []);

  function mutationError(reason: unknown): string {
    if (reason instanceof RuntimeApiError) {
      if (reason.status === 403) return t("admin.extensions.errors.forbidden");
      if (reason.status === 404) return t("admin.extensions.errors.notFound");
      if (reason.status === 422) return t("admin.extensions.errors.validation");
    }
    return reason instanceof Error ? reason.message : String(reason);
  }

  async function updateExtension(extension: ExtensionState, enabled: boolean) {
    if (pendingRef.current !== null) return;
    pendingRef.current = extension.id;
    const controller = new AbortController();
    updateController.current = controller;
    setPendingId(extension.id);
    setRowErrors((current) => {
      const next = { ...current };
      delete next[extension.id];
      return next;
    });
    try {
      const updated = await setExtensionEnabled(
        extension.id,
        enabled,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      onApplyState(updated);
      setDisableTarget(null);
    } catch (reason: unknown) {
      if (controller.signal.aborted) return;
      setRowErrors((current) => ({
        ...current,
        [extension.id]: mutationError(reason),
      }));
    } finally {
      if (!controller.signal.aborted) {
        pendingRef.current = null;
        updateController.current = null;
        setPendingId(null);
      }
    }
  }

  const catalogForbidden = error instanceof RuntimeApiError && error.status === 403;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t("admin.extensions.title")}</CardTitle>
          <CardDescription>
            {t("admin.extensions.description")}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {t("admin.extensions.disableBoundary")}
          </p>
          {loading && !catalog ? (
            <div className="space-y-2">
              {Array.from({ length: 2 }, (_, index) => (
                <Skeleton key={index} className="h-12 w-full" />
              ))}
            </div>
          ) : error && !catalog ? (
            <Alert variant="destructive">
              <AlertTitle>
                {catalogForbidden
                  ? t("admin.errors.forbidden")
                  : t("admin.errors.request")}
              </AlertTitle>
              <AlertDescription>
                {catalogForbidden
                  ? t("admin.errors.forbiddenDescription")
                  : error.message}
              </AlertDescription>
            </Alert>
          ) : (
            <>
              {catalog?.items.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  {t("admin.extensions.empty")}
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("admin.extensions.columns.id")}</TableHead>
                      <TableHead>{t("admin.extensions.columns.name")}</TableHead>
                      <TableHead>{t("admin.extensions.columns.status")}</TableHead>
                      <TableHead>{t("admin.extensions.columns.updated")}</TableHead>
                      <TableHead className="text-right">
                        {t("admin.extensions.columns.action")}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {catalog?.items.map((extension) => {
                      const isPending = pendingId === extension.id;
                      return (
                        <TableRow key={extension.id}>
                          <TableCell className="font-mono text-sm">
                            {extension.id}
                          </TableCell>
                          <TableCell className="font-medium">
                            <div className="flex items-center gap-1.5">
                              <span>{extension.name}</span>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <button
                                    type="button"
                                    className="inline-flex size-4 items-center justify-center text-muted-foreground hover:text-foreground"
                                    aria-label={t("admin.extensions.showDescription", {
                                      name: extension.name,
                                    })}
                                  >
                                    <CircleQuestionMark className="size-4" />
                                  </button>
                                </TooltipTrigger>
                                <TooltipContent className="max-w-80 whitespace-normal">
                                  {extension.description}
                                </TooltipContent>
                              </Tooltip>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={extension.enabled ? "secondary" : "destructive"}
                            >
                              {extension.enabled
                                ? t("admin.extensions.enabled")
                                : t("admin.extensions.disabled")}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {formatTimestamp(extension.updated_at)}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex flex-col items-end gap-1">
                              <Button
                                variant={extension.enabled ? "destructive" : "outline"}
                                size="sm"
                                disabled={pendingId !== null}
                                onClick={() => {
                                  if (extension.enabled) setDisableTarget(extension);
                                  else void updateExtension(extension, true);
                                }}
                              >
                                {isPending && <Loader2 className="animate-spin" />}
                                {isPending
                                  ? t("admin.extensions.saving")
                                  : extension.enabled
                                    ? t("admin.extensions.disable")
                                    : t("admin.extensions.enable")}
                              </Button>
                              {rowErrors[extension.id] && (
                                <span
                                  role="alert"
                                  className="max-w-64 whitespace-normal text-xs text-destructive"
                                >
                                  {rowErrors[extension.id]}
                                </span>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={disableTarget !== null}
        onOpenChange={(open) => {
          if (!open && pendingId === null) setDisableTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("admin.extensions.confirmTitle")}</DialogTitle>
            <DialogDescription>
              {t("admin.extensions.confirmDescription", {
                extension: disableTarget?.name ?? "",
              })}
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {t("admin.extensions.disableBoundary")}
          </p>
          {disableTarget && rowErrors[disableTarget.id] && (
            <p role="alert" className="text-sm text-destructive">
              {rowErrors[disableTarget.id]}
            </p>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={pendingId !== null}>
                {t("admin.extensions.cancel")}
              </Button>
            </DialogClose>
            <Button
              variant="destructive"
              disabled={pendingId !== null || disableTarget === null}
              onClick={() => {
                if (disableTarget) void updateExtension(disableTarget, false);
              }}
            >
              {pendingId !== null && <Loader2 className="animate-spin" />}
              {pendingId !== null
                ? t("admin.extensions.saving")
                : t("admin.extensions.confirmDisable")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
