import { CircleAlert, Loader2, Play } from "lucide-react";
import { useTranslation } from "react-i18next";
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
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { miHealthErrorCodeKey } from "../api";
import { formatTimestamp } from "../format";
import type {
  SyncRun,
  SyncRunStatus,
  SyncRunStreamStatus,
  SyncStatus,
} from "../types";

interface SyncStatusCardProps {
  status: SyncStatus;
  authenticated: boolean;
  reauthorizationRequired: boolean;
  starting: boolean;
  startErrorMessage: string | null;
  startErrorDescription: string | null;
  validationMessage: string | null;
  onStart: () => void;
}

const STREAM_IDS = new Set([
  "profile",
  "daily_activity",
  "daily_heart_rate",
  "daily_spo2",
  "daily_sleep",
  "sleep_sessions",
  "body_measurements",
  "workouts",
]);

function runBadgeVariant(status: SyncRunStatus) {
  if (status === "failed" || status === "partially_failed") {
    return "destructive" as const;
  }
  if (status === "queued" || status === "running") {
    return "default" as const;
  }
  return "secondary" as const;
}

function streamBadgeVariant(status: SyncRunStreamStatus) {
  return status === "failed" ? ("destructive" as const) : ("secondary" as const);
}

function streamLabelKey(stream: string): string {
  return STREAM_IDS.has(stream) ? `sync.streams.${stream}` : "sync.streams.unknown";
}

function safeErrorKey(code: string | null): string | null {
  if (code === null) return null;
  return miHealthErrorCodeKey(code) ?? "errors.sync_failed";
}

export function SyncStatusCard({
  status,
  authenticated,
  reauthorizationRequired,
  starting,
  startErrorMessage,
  startErrorDescription,
  validationMessage,
  onStart,
}: SyncStatusCardProps) {
  const { t } = useTranslation("mi_health");
  const unavailable = t("status.notAvailable");
  const activeRun = status.active_run;
  const selectedRun = activeRun ?? status.last_run;
  const completed = activeRun
    ? activeRun.streams.filter((item) =>
        ["succeeded", "failed", "skipped"].includes(item.status),
      ).length
    : 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("sync.title")}</CardTitle>
        <CardDescription>{t("sync.description")}</CardDescription>
        <CardDescription>{t("sync.processStatusNote")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {startErrorMessage && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle>{startErrorMessage}</AlertTitle>
            {(startErrorDescription || validationMessage) && (
              <AlertDescription>
                {startErrorDescription}
                {validationMessage && (
                  <span className="mt-1 block">{validationMessage}</span>
                )}
              </AlertDescription>
            )}
          </Alert>
        )}
        {reauthorizationRequired && (
          <Alert>
            <CircleAlert />
            <AlertDescription>{t("sync.reauthRequired")}</AlertDescription>
          </Alert>
        )}
        {!selectedRun ? (
          <div className="rounded-lg border border-dashed p-4">
            <h3 className="font-medium">{t("sync.neverSyncedTitle")}</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("sync.neverSyncedDescription")}
            </p>
          </div>
        ) : (
          <section className="space-y-3" aria-labelledby="mi-health-run-summary">
            <div className="flex flex-wrap items-center gap-2">
              <h3 id="mi-health-run-summary" className="font-medium">
                {activeRun ? t("sync.activeRun") : t("sync.latestRun")}
              </h3>
              <span aria-live="polite" aria-atomic="true">
                <Badge variant={runBadgeVariant(selectedRun.status)}>
                  {t(`sync.runStatus.${selectedRun.status}`)}
                </Badge>
              </span>
              {!activeRun && (
                <span className="text-sm text-muted-foreground">
                  {formatTimestamp(
                    selectedRun.finished_at ??
                      selectedRun.started_at ??
                      selectedRun.created_at,
                    unavailable,
                  )}
                </span>
              )}
            </div>
            {activeRun && (
              <p className="text-sm" role="status">
                {t("sync.progress", {
                  completed,
                  total: activeRun.streams.length,
                })}
              </p>
            )}
            {safeErrorKey(selectedRun.error_code) && (
              <Alert variant="destructive">
                <AlertDescription>
                  {t(safeErrorKey(selectedRun.error_code) ?? "errors.sync_failed")}
                </AlertDescription>
              </Alert>
            )}
          </section>
        )}
        <div>
          <Button
            disabled={!authenticated || starting || Boolean(activeRun)}
            onClick={onStart}
          >
            {starting || activeRun ? <Loader2 className="animate-spin" /> : <Play />}
            {starting
              ? t("actions.startingSync")
              : activeRun
                ? t("actions.syncing")
                : t("actions.syncNow")}
          </Button>
        </div>
        <StreamStatusTable status={status} run={selectedRun} />
      </CardContent>
    </Card>
  );
}

function StreamStatusTable({ status, run }: { status: SyncStatus; run: SyncRun | null }) {
  const { t } = useTranslation("mi_health");
  const unavailable = t("status.notAvailable");
  const healthByStream = new Map(status.streams.map((stream) => [stream.stream, stream]));
  const runByStream = new Map(run?.streams.map((stream) => [stream.stream, stream]));
  const streamIds = [
    ...new Set([
      ...status.streams.map((stream) => stream.stream),
      ...(run?.streams.map((stream) => stream.stream) ?? []),
    ]),
  ];

  return (
    <section className="space-y-3 border-t pt-4" aria-labelledby="mi-health-stream-table">
      <div>
        <h3 id="mi-health-stream-table" className="font-medium">
          {t("sync.streamTableTitle")}
        </h3>
        <p className="text-sm text-muted-foreground">
          {t("sync.streamTableDescription")}
        </p>
      </div>
      <Table className="min-w-[900px]">
        <TableCaption className="sr-only">
          {t("sync.streamTableCaption")}
        </TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{t("sync.columns.stream")}</TableHead>
            <TableHead>{t("sync.columns.dataCoverage")}</TableHead>
            <TableHead>{t("sync.columns.currentHealth")}</TableHead>
            <TableHead>{t("sync.columns.runOutcome")}</TableHead>
            <TableHead>{t("sync.columns.backfill")}</TableHead>
            <TableHead>{t("sync.columns.details")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {streamIds.map((streamId) => {
            const health = healthByStream.get(streamId);
            const runStream = runByStream.get(streamId);
            const runErrorKey = safeErrorKey(runStream?.error_code ?? null);
            const healthErrorKey = health?.status === "failed"
              ? safeErrorKey(health.last_error_code)
              : null;
            const detailErrorKey = runStream?.failure_stage
              ? null
              : (runErrorKey ?? healthErrorKey);
            const hasDetails = Boolean(runStream?.failure_stage || detailErrorKey);

            return (
              <TableRow key={streamId}>
                <TableCell className="font-medium whitespace-normal">
                  {t(streamLabelKey(streamId))}
                </TableCell>
                <TableCell>
                  {health?.last_successful_window_end
                    ? t("sync.coverageThrough", {
                        time: formatTimestamp(health.last_successful_window_end, unavailable),
                      })
                    : unavailable}
                </TableCell>
                <TableCell>
                  {health ? (
                    <Badge variant={health.status === "failed" ? "destructive" : "secondary"}>
                      {t(`sync.healthStatus.${health.status}`)}
                    </Badge>
                  ) : (
                    <span className="text-muted-foreground">{unavailable}</span>
                  )}
                </TableCell>
                <TableCell>
                  {runStream ? (
                    <div className="space-y-1">
                      <Badge variant={streamBadgeVariant(runStream.status)}>
                        {t(`sync.streamStatus.${runStream.status}`)}
                      </Badge>
                      {["succeeded", "failed"].includes(runStream.status) && (
                        <p className="text-xs text-muted-foreground">
                          {t("sync.processedRecords", { count: runStream.record_count })}
                        </p>
                      )}
                    </div>
                  ) : (
                    <span className="text-muted-foreground">{unavailable}</span>
                  )}
                </TableCell>
                <TableCell>
                  {health ? (
                    <Badge variant={health.backfill_completed ? "outline" : "default"}>
                      {health.backfill_completed
                        ? t("sync.backfillComplete")
                        : t("sync.backfillIncomplete")}
                    </Badge>
                  ) : (
                    unavailable
                  )}
                </TableCell>
                <TableCell className="max-w-72 whitespace-normal">
                  {hasDetails ? (
                    <div className="space-y-1 text-xs">
                      {runStream?.failure_stage && (
                        <p className="text-destructive">
                          {t(`sync.failureStage.${runStream.failure_stage}`)}
                        </p>
                      )}
                      {detailErrorKey && (
                        <p className="text-destructive">{t(detailErrorKey)}</p>
                      )}
                      {health?.status === "failed" && health.last_failed_at && (
                        <p className="text-muted-foreground">
                          {t("sync.lastFailureAt")}: {formatTimestamp(health.last_failed_at, unavailable)}
                        </p>
                      )}
                    </div>
                  ) : (
                    t("sync.noDetails")
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </section>
  );
}
