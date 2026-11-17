import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  cancelQRChallenge,
  createQRChallenge,
  getBindingStatus,
  getSyncStatus,
  MiHealthApiError,
  miHealthErrorKey,
  pollQRChallenge,
  renewSession,
  startSync,
  unbind,
  validationMessage,
  verifySession,
} from "./api";
import {
  BindingStatusCard,
  type ConnectionOperation,
} from "./components/binding-status";
import { QRBinding } from "./components/qr-binding";
import { SyncStatusCard } from "./components/sync-status";
import type {
  BindingStatus,
  QRChallenge,
  SyncRun,
  SyncStatus,
} from "./types";

type RequestArea = "binding" | "qr" | "session" | "sync" | "start";

interface RequestControl {
  generation: number;
  controller: AbortController | null;
}

interface RequestToken {
  generation: number;
  controller: AbortController;
}

type QRState =
  | { phase: "idle" }
  | { phase: "creating" }
  | {
      phase: "waiting";
      challenge: QRChallenge;
      polling: boolean;
      cancelling: boolean;
      error: unknown;
    }
  | { phase: "owner_action" }
  | { phase: "failed"; errorKey: string };

type SyncStartError =
  | { kind: "api"; error: unknown }
  | { kind: "ambiguous" }
  | null;

const REQUEST_AREAS: RequestArea[] = [
  "binding",
  "qr",
  "session",
  "sync",
  "start",
];

function isDisabled(error: unknown): boolean {
  return (
    error instanceof MiHealthApiError &&
    error.status === 403 &&
    error.code === "extension_disabled"
  );
}

function pollFailureKey(code: string | null): string {
  switch (code) {
    case "challenge_expired":
    case "challenge_not_found":
    case "owner_action_required":
    case "authentication_required":
    case "provider_unavailable":
    case "credential_protection_unavailable":
      return `errors.${code}`;
    default:
      return "errors.request";
  }
}

export default function MiHealthPage() {
  const { t } = useTranslation("mi_health");
  const [binding, setBinding] = useState<BindingStatus | null>(null);
  const [bindingLoading, setBindingLoading] = useState(true);
  const [bindingError, setBindingError] = useState<unknown>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [syncLoading, setSyncLoading] = useState(true);
  const [syncReadError, setSyncReadError] = useState<unknown>(null);
  const [syncStartError, setSyncStartError] = useState<SyncStartError>(null);
  const [startingSync, setStartingSync] = useState(false);
  const [qr, setQr] = useState<QRState>({ phase: "idle" });
  const [sessionOperation, setSessionOperation] =
    useState<ConnectionOperation>(null);
  const [sessionError, setSessionError] = useState<unknown>(null);
  const [unbindOpen, setUnbindOpen] = useState(false);
  const [disabled, setDisabled] = useState(false);

  const mountedRef = useRef(false);
  const disabledRef = useRef(false);
  const syncStartPendingRef = useRef(false);
  const sessionPendingRef = useRef(false);
  const qrMutationPendingRef = useRef(false);
  const previousActiveRunRef = useRef<string | null>(null);
  const requestsRef = useRef<Record<RequestArea, RequestControl>>({
    binding: { generation: 0, controller: null },
    qr: { generation: 0, controller: null },
    session: { generation: 0, controller: null },
    sync: { generation: 0, controller: null },
    start: { generation: 0, controller: null },
  });

  const beginRequest = useCallback((area: RequestArea): RequestToken => {
    const current = requestsRef.current[area];
    current.generation += 1;
    current.controller?.abort();
    const controller = new AbortController();
    current.controller = controller;
    return { generation: current.generation, controller };
  }, []);

  const finishRequest = useCallback((area: RequestArea, token: RequestToken) => {
    const current = requestsRef.current[area];
    if (
      current.generation === token.generation &&
      current.controller === token.controller
    ) {
      current.controller = null;
    }
  }, []);

  const cancelRequest = useCallback((area: RequestArea) => {
    const current = requestsRef.current[area];
    current.generation += 1;
    current.controller?.abort();
    current.controller = null;
  }, []);

  const isCurrent = useCallback((area: RequestArea, token: RequestToken) => {
    return (
      mountedRef.current &&
      !disabledRef.current &&
      requestsRef.current[area].generation === token.generation
    );
  }, []);

  const disablePage = useCallback((error: unknown): boolean => {
    if (!isDisabled(error)) return false;
    disabledRef.current = true;
    for (const area of REQUEST_AREAS) {
      const current = requestsRef.current[area];
      current.generation += 1;
      current.controller?.abort();
      current.controller = null;
    }
    syncStartPendingRef.current = false;
    sessionPendingRef.current = false;
    qrMutationPendingRef.current = false;
    setStartingSync(false);
    setSessionOperation(null);
    setQr({ phase: "idle" });
    setUnbindOpen(false);
    setDisabled(true);
    return true;
  }, []);

  const loadBinding = useCallback(async () => {
    if (disabledRef.current) return;
    const token = beginRequest("binding");
    setBindingLoading(true);
    setBindingError(null);
    try {
      const result = await getBindingStatus(token.controller.signal);
      if (isCurrent("binding", token)) {
        setBinding(result);
        setBindingLoading(false);
      }
    } catch (error) {
      if (!isCurrent("binding", token) || token.controller.signal.aborted) return;
      if (disablePage(error)) return;
      setBindingError(error);
      setBindingLoading(false);
    } finally {
      finishRequest("binding", token);
    }
  }, [beginRequest, disablePage, finishRequest, isCurrent]);

  const loadSyncStatus = useCallback(
    async (background = false) => {
      if (disabledRef.current) return;
      if (background && requestsRef.current.sync.controller) return;
      const token = beginRequest("sync");
      if (!background) {
        setSyncLoading(true);
        setSyncReadError(null);
      }
      try {
        const result = await getSyncStatus(token.controller.signal);
        if (isCurrent("sync", token)) {
          setSyncStatus(result);
          setSyncReadError(null);
          setSyncLoading(false);
        }
      } catch (error) {
        if (!isCurrent("sync", token) || token.controller.signal.aborted) return;
        if (disablePage(error)) return;
        setSyncReadError(error);
        setSyncLoading(false);
        if (
          error instanceof MiHealthApiError &&
          (error.code === "not_bound" || error.code === "authentication_required")
        ) {
          void loadBinding();
        }
      } finally {
        finishRequest("sync", token);
      }
    },
    [beginRequest, disablePage, finishRequest, isCurrent, loadBinding],
  );

  useEffect(() => {
    const requests = requestsRef.current;
    mountedRef.current = true;
    void loadBinding();
    void loadSyncStatus();
    return () => {
      mountedRef.current = false;
      for (const area of REQUEST_AREAS) {
        const current = requests[area];
        current.generation += 1;
        current.controller?.abort();
        current.controller = null;
      }
    };
  }, [loadBinding, loadSyncStatus]);

  const activeRunId = syncStatus?.active_run?.id ?? null;

  useEffect(() => {
    if (!activeRunId || disabled) return;
    const interval = window.setInterval(() => {
      void loadSyncStatus(true);
    }, 2000);
    return () => {
      window.clearInterval(interval);
      cancelRequest("sync");
    };
  }, [activeRunId, cancelRequest, disabled, loadSyncStatus]);

  useEffect(() => {
    const previous = previousActiveRunRef.current;
    if (previous && !activeRunId && !disabled) void loadBinding();
    previousActiveRunRef.current = activeRunId;
  }, [activeRunId, disabled, loadBinding]);

  const pollChallenge = useCallback(
    async (challenge: QRChallenge, token: RequestToken) => {
      setQr({
        phase: "waiting",
        challenge,
        polling: true,
        cancelling: false,
        error: null,
      });
      try {
        const result = await pollQRChallenge(
          challenge.challenge_id,
          token.controller.signal,
        );
        if (!isCurrent("qr", token)) return;
        if (result.state === "authenticated" && result.binding) {
          setQr({ phase: "idle" });
          setBinding(result.binding);
          setBindingError(null);
          void loadBinding();
          void loadSyncStatus();
        } else if (result.state === "waiting") {
          setQr({
            phase: "waiting",
            challenge,
            polling: false,
            cancelling: false,
            error: null,
          });
        } else if (result.state === "owner_action_required") {
          setQr({ phase: "owner_action" });
        } else {
          setQr({
            phase: "failed",
            errorKey:
              result.state === "failed"
                ? pollFailureKey(result.failure_code)
                : "errors.request",
          });
        }
      } catch (error) {
        if (!isCurrent("qr", token) || token.controller.signal.aborted) return;
        if (disablePage(error)) return;
        if (
          error instanceof MiHealthApiError &&
          (error.code === "challenge_expired" ||
            error.code === "challenge_not_found")
        ) {
          setQr({ phase: "failed", errorKey: miHealthErrorKey(error) });
        } else if (
          error instanceof MiHealthApiError &&
          error.code === "owner_action_required"
        ) {
          setQr({ phase: "owner_action" });
        } else {
          setQr({
            phase: "waiting",
            challenge,
            polling: false,
            cancelling: false,
            error,
          });
        }
      } finally {
        finishRequest("qr", token);
      }
    },
    [disablePage, finishRequest, isCurrent, loadBinding, loadSyncStatus],
  );

  async function startChallenge() {
    if (
      disabledRef.current ||
      qrMutationPendingRef.current ||
      binding?.status === "authenticated"
    ) {
      return;
    }
    qrMutationPendingRef.current = true;
    const token = beginRequest("qr");
    setQr({ phase: "creating" });
    try {
      const challenge = await createQRChallenge(token.controller.signal);
      if (!isCurrent("qr", token)) return;
      void pollChallenge(challenge, token);
    } catch (error) {
      if (!isCurrent("qr", token) || token.controller.signal.aborted) return;
      if (disablePage(error)) return;
      setQr({ phase: "failed", errorKey: miHealthErrorKey(error) });
      finishRequest("qr", token);
    } finally {
      qrMutationPendingRef.current = false;
    }
  }

  async function cancelChallenge() {
    if (
      qr.phase !== "waiting" ||
      qrMutationPendingRef.current ||
      disabledRef.current
    ) {
      return;
    }
    qrMutationPendingRef.current = true;
    const { challenge } = qr;
    const token = beginRequest("qr");
    setQr({
      phase: "waiting",
      challenge,
      polling: false,
      cancelling: true,
      error: null,
    });
    try {
      await cancelQRChallenge(challenge.challenge_id, token.controller.signal);
      if (isCurrent("qr", token)) setQr({ phase: "idle" });
    } catch (error) {
      if (!isCurrent("qr", token) || token.controller.signal.aborted) return;
      if (disablePage(error)) return;
      if (
        error instanceof MiHealthApiError &&
        error.code === "challenge_not_found"
      ) {
        setQr({ phase: "failed", errorKey: miHealthErrorKey(error) });
      } else {
        setQr({
          phase: "waiting",
          challenge,
          polling: false,
          cancelling: false,
          error,
        });
      }
    } finally {
      qrMutationPendingRef.current = false;
      finishRequest("qr", token);
    }
  }

  async function retryPoll() {
    if (
      qr.phase !== "waiting" ||
      qr.polling ||
      qr.cancelling ||
      disabledRef.current
    ) {
      return;
    }
    const token = beginRequest("qr");
    await pollChallenge(qr.challenge, token);
  }

  async function runSessionOperation(operation: "verify" | "renew") {
    if (
      disabledRef.current ||
      sessionPendingRef.current ||
      binding?.status !== "authenticated"
    ) {
      return;
    }
    sessionPendingRef.current = true;
    const token = beginRequest("session");
    setSessionOperation(operation);
    setSessionError(null);
    try {
      const result = await (operation === "verify"
        ? verifySession(token.controller.signal)
        : renewSession(token.controller.signal));
      if (isCurrent("session", token)) setBinding(result);
    } catch (error) {
      if (!isCurrent("session", token) || token.controller.signal.aborted) return;
      if (disablePage(error)) return;
      setSessionError(error);
      if (
        error instanceof MiHealthApiError &&
        (error.code === "authentication_required" || error.code === "not_bound")
      ) {
        void loadBinding();
      }
    } finally {
      sessionPendingRef.current = false;
      if (isCurrent("session", token)) setSessionOperation(null);
      finishRequest("session", token);
    }
  }

  async function confirmUnbind() {
    if (
      disabledRef.current ||
      sessionPendingRef.current ||
      !binding ||
      binding.status === "unbound" ||
      syncStatus?.active_run
    ) {
      return;
    }
    sessionPendingRef.current = true;
    const token = beginRequest("session");
    setSessionOperation("unbind");
    setSessionError(null);
    try {
      await unbind(token.controller.signal);
      if (!isCurrent("session", token)) return;
      setUnbindOpen(false);
      setBinding({
        status: "unbound",
        region: "cn",
        bound_at: null,
        last_verified_at: null,
        last_renewed_at: null,
      });
      setSyncStatus(null);
      setSyncReadError(null);
      setSyncStartError(null);
      setQr({ phase: "idle" });
    } catch (error) {
      if (!isCurrent("session", token) || token.controller.signal.aborted) return;
      if (disablePage(error)) return;
      setUnbindOpen(false);
      setSessionError(error);
      if (
        error instanceof MiHealthApiError &&
        error.code === "sync_in_progress"
      ) {
        void loadSyncStatus();
      } else if (
        error instanceof MiHealthApiError &&
        error.code === "not_bound"
      ) {
        void loadBinding();
      }
    } finally {
      sessionPendingRef.current = false;
      if (isCurrent("session", token)) setSessionOperation(null);
      finishRequest("session", token);
    }
  }

  async function beginSync() {
    if (
      disabledRef.current ||
      syncStartPendingRef.current ||
      binding?.status !== "authenticated" ||
      syncStatus?.active_run
    ) {
      return;
    }
    syncStartPendingRef.current = true;
    const token = beginRequest("start");
    setStartingSync(true);
    setSyncStartError(null);
    try {
      const run: SyncRun = await startSync(token.controller.signal);
      if (!isCurrent("start", token)) return;
      const active = run.status === "queued" || run.status === "running";
      setSyncStatus((current) => ({
        active_run: active ? run : null,
        last_run: active ? (current?.last_run ?? null) : run,
        streams: current?.streams ?? [],
      }));
    } catch (error) {
      if (!isCurrent("start", token) || token.controller.signal.aborted) return;
      if (disablePage(error)) return;
      if (error instanceof TypeError) {
        setSyncStartError({ kind: "ambiguous" });
        void loadSyncStatus();
      } else {
        setSyncStartError({ kind: "api", error });
        if (error instanceof MiHealthApiError) {
          if (error.code === "sync_in_progress") void loadSyncStatus();
          if (error.code === "not_bound" || error.code === "authentication_required") {
            void loadBinding();
          }
        }
      }
    } finally {
      syncStartPendingRef.current = false;
      if (isCurrent("start", token)) setStartingSync(false);
      finishRequest("start", token);
    }
  }

  const activeSync = Boolean(syncStatus?.active_run);
  const showSync = binding?.status !== "unbound";
  const startErrorMessage = syncStartError
    ? syncStartError.kind === "ambiguous"
      ? t("errors.network")
      : t(miHealthErrorKey(syncStartError.error))
    : null;
  const startErrorDescription = syncStartError?.kind === "ambiguous"
    ? t("sync.startUnknown")
    : null;
  const startValidation = syncStartError?.kind === "api"
    ? validationMessage(syncStartError.error)
    : null;

  return (
    <div className="flex h-full flex-col">
      <header className="border-b px-6 py-4">
        <h1 className="text-lg font-semibold">{t("page.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("page.description")}</p>
      </header>
      <div className="flex-1 overflow-auto px-6 py-4">
        <div className="mx-auto max-w-7xl space-y-4">
          {disabled ? (
            <Alert>
              <CircleAlert />
              <AlertTitle>{t("disabled.title")}</AlertTitle>
              <AlertDescription>{t("disabled.description")}</AlertDescription>
            </Alert>
          ) : (
            <>
              {bindingLoading && (
                <div
                  className="flex items-center gap-2 text-sm text-muted-foreground"
                  role="status"
                >
                  <Loader2 className="size-4 animate-spin" />
                  {t("loading")}
                </div>
              )}
              {bindingError && (
                <Alert variant="destructive">
                  <CircleAlert />
                  <AlertTitle>{t(miHealthErrorKey(bindingError))}</AlertTitle>
                  <AlertDescription>
                    {validationMessage(bindingError)}
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-3"
                      onClick={() => void loadBinding()}
                    >
                      {t("actions.retryStatus")}
                    </Button>
                  </AlertDescription>
                </Alert>
              )}
              {binding && binding.status !== "unbound" && (
                <BindingStatusCard
                  binding={binding}
                  pending={sessionOperation}
                  activeSync={activeSync}
                  errorMessage={
                    sessionError ? t(miHealthErrorKey(sessionError)) : null
                  }
                  validationMessage={validationMessage(sessionError)}
                  onVerify={() => void runSessionOperation("verify")}
                  onRenew={() => void runSessionOperation("renew")}
                  onUnbind={() => setUnbindOpen(true)}
                />
              )}
              {binding?.status === "reauth_required" && (
                <Alert>
                  <CircleAlert />
                  <AlertTitle>{t("status.reauth_required")}</AlertTitle>
                  <AlertDescription>{t("connection.reauthNeeded")}</AlertDescription>
                </Alert>
              )}
              {binding && (binding.status !== "authenticated" || qr.phase !== "idle") && (
                <QRBinding
                  mode={
                    qr.phase === "waiting"
                      ? "waiting"
                      : qr.phase === "owner_action"
                        ? "owner_action_required"
                        : qr.phase === "failed"
                          ? "failed"
                          : "initial"
                  }
                  reauthorizing={binding.status === "reauth_required"}
                  challenge={qr.phase === "waiting" ? qr.challenge : null}
                  starting={qr.phase === "creating"}
                  polling={qr.phase === "waiting" && qr.polling}
                  cancelling={qr.phase === "waiting" && qr.cancelling}
                  errorMessage={
                    qr.phase === "waiting" && qr.error
                      ? t(miHealthErrorKey(qr.error))
                      : qr.phase === "failed"
                        ? t(qr.errorKey)
                        : null
                  }
                  validationMessage={
                    qr.phase === "waiting" ? validationMessage(qr.error) : null
                  }
                  onStart={() => void startChallenge()}
                  onCancel={() => void cancelChallenge()}
                  onRetryPoll={() => void retryPoll()}
                />
              )}
              {showSync && syncLoading && !syncStatus && (
                <div
                  className="flex items-center gap-2 text-sm text-muted-foreground"
                  role="status"
                >
                  <Loader2 className="size-4 animate-spin" />
                  {t("actions.refreshingStatus")}
                </div>
              )}
              {showSync && syncReadError && !syncStatus && (
                <Alert variant="destructive">
                  <CircleAlert />
                  <AlertTitle>{t(miHealthErrorKey(syncReadError))}</AlertTitle>
                  <AlertDescription>
                    {validationMessage(syncReadError)}
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-3"
                      onClick={() => void loadSyncStatus()}
                    >
                      {t("actions.retrySyncStatus")}
                    </Button>
                  </AlertDescription>
                </Alert>
              )}
              {showSync && syncReadError && syncStatus && (
                <Alert variant="destructive">
                  <CircleAlert />
                  <AlertTitle>{t(miHealthErrorKey(syncReadError))}</AlertTitle>
                  <AlertDescription>
                    {t("sync.statusStale")}
                    {validationMessage(syncReadError) && (
                      <span className="mt-1 block">
                        {validationMessage(syncReadError)}
                      </span>
                    )}
                  </AlertDescription>
                </Alert>
              )}
              {showSync && syncStatus && (
                <SyncStatusCard
                  status={syncStatus}
                  authenticated={binding?.status === "authenticated"}
                  reauthorizationRequired={binding?.status === "reauth_required"}
                  starting={startingSync}
                  startErrorMessage={startErrorMessage}
                  startErrorDescription={startErrorDescription}
                  validationMessage={startValidation}
                  onStart={() => void beginSync()}
                />
              )}
            </>
          )}
        </div>
      </div>
      <Dialog
        open={unbindOpen}
        onOpenChange={(open) => {
          if (!open && sessionOperation === "unbind") return;
          setUnbindOpen(open);
        }}
      >
        <DialogContent showCloseButton={sessionOperation !== "unbind"}>
          <DialogHeader>
            <DialogTitle>{t("unbind.title")}</DialogTitle>
            <DialogDescription>{t("unbind.description")}</DialogDescription>
          </DialogHeader>
          {activeSync && (
            <Alert>
              <AlertDescription>{t("sync.activeUnbind")}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={sessionOperation === "unbind"}>
                {t("actions.cancel")}
              </Button>
            </DialogClose>
            <Button
              variant="destructive"
              disabled={
                sessionOperation !== null ||
                !binding ||
                binding.status === "unbound" ||
                activeSync
              }
              onClick={() => void confirmUnbind()}
            >
              {sessionOperation === "unbind" && (
                <Loader2 className="animate-spin" />
              )}
              {sessionOperation === "unbind"
                ? t("actions.unbinding")
                : t("unbind.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
