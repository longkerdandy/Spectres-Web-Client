import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router";
import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import {
  getDirectoryUsers,
  getRuntimeInfo,
  type DirectoryPage,
  type RuntimeInfo,
} from "@/admin-api";
import { logtoAdminEndpoint } from "@/auth";
import {
  ADMIN_HOME_PATH,
  ADMIN_SCHEDULED_TASKS_PATH,
  CHAT_HOME_PATH,
  SCHEDULED_TASKS_PATH,
} from "@/chat-route";
import { AdminExtensionsCard } from "@/components/admin-extensions-card";
import { AppShell } from "@/components/app-shell";
import { RouteState } from "@/components/route-state";
import { useExtensionCatalog } from "@/hooks/use-extension-catalog";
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
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TooltipProvider } from "@/components/ui/tooltip";
import { RuntimeApiError } from "@/lib/runtime-api";
import ScheduledTasksPage from "@/pages/scheduled-tasks-page";

interface RequestFailure {
  message: string;
  status?: number;
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

function failure(error: unknown): RequestFailure {
  return {
    message: error instanceof Error ? error.message : String(error),
    status: error instanceof RuntimeApiError ? error.status : undefined,
  };
}

function formatFirstSeen(value?: number | null): string {
  if (value == null) return "—";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "short",
    timeStyle: "short",
    hourCycle: "h23",
  }).format(new Date(value * 1000));
}

function RequestError({
  error,
  onRetry,
}: {
  error: RequestFailure;
  onRetry: () => void;
}) {
  const { t } = useTranslation("common");
  const forbidden = error.status === 403;
  return (
    <Alert variant="destructive">
      <AlertTitle>
        {forbidden ? t("admin.errors.forbidden") : t("admin.errors.request")}
      </AlertTitle>
      <AlertDescription>
        <p>{forbidden ? t("admin.errors.forbiddenDescription") : error.message}</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
          {t("admin.retry")}
        </Button>
      </AlertDescription>
    </Alert>
  );
}

function SystemOverview() {
  const { t } = useTranslation("common");
  const [info, setInfo] = useState<RuntimeInfo | null>(null);
  const [error, setError] = useState<RequestFailure | null>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void getRuntimeInfo(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setInfo(result);
      })
      .catch((reason: unknown) => {
        if (!isAbort(reason) && !controller.signal.aborted) {
          setError(failure(reason));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [revision]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("admin.system.title")}</CardTitle>
        <CardDescription>{t("admin.system.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {Array.from({ length: 5 }, (_, index) => (
              <Skeleton key={index} className="h-12" />
            ))}
          </div>
        ) : error ? (
          <RequestError error={error} onRetry={() => setRevision((value) => value + 1)} />
        ) : info ? (
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <dt className="text-xs text-muted-foreground">{t("admin.system.name")}</dt>
              <dd className="mt-1 font-medium">{info.name}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{t("admin.system.agentOsVersion")}</dt>
              <dd className="mt-1 font-medium">{info.os_version}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{t("admin.system.agnoVersion")}</dt>
              <dd className="mt-1 font-medium">{info.agno_version}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{t("admin.system.authMode")}</dt>
              <dd className="mt-1 font-medium">{info.auth_mode}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">{t("admin.system.userIsolation")}</dt>
              <dd className="mt-1 font-medium">
                {info.user_isolation ? t("admin.system.enabled") : t("admin.system.disabled")}
              </dd>
            </div>
          </dl>
        ) : null}
      </CardContent>
    </Card>
  );
}

export default function AdminPage() {
  const { t } = useTranslation("common");
  const location = useLocation();
  const navigate = useNavigate();
  const extensionCatalog = useExtensionCatalog();
  const [page, setPage] = useState(1);
  const [directory, setDirectory] = useState<DirectoryPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<RequestFailure | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setDirectory(null);
    void getDirectoryUsers(page, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setDirectory(result);
      })
      .catch((reason: unknown) => {
        if (!isAbort(reason) && !controller.signal.aborted) {
          setError(failure(reason));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [page, revision]);

  const totalPages = Math.max(1, directory?.meta.total_pages ?? 1);
  const view =
    location.pathname === ADMIN_HOME_PATH
      ? "overview"
      : location.pathname === ADMIN_SCHEDULED_TASKS_PATH
        ? "scheduled-tasks"
        : "";
  const roleUnavailable = (
    <RouteState
      title={t("chat.routeUnavailable")}
      description={t("chat.routeUnavailableDescription")}
      actionLabel={t("admin.title")}
      actionTo={ADMIN_HOME_PATH}
    />
  );

  return (
    <TooltipProvider>
      <AppShell
        mode="admin"
        activeView={view}
        onSelectView={(nextView) => {
          const path =
            nextView === "scheduled-tasks"
              ? ADMIN_SCHEDULED_TASKS_PATH
              : ADMIN_HOME_PATH;
          if (location.pathname !== path) navigate(path);
        }}
      >
        <Routes>
          <Route path="/" element={<Navigate to={ADMIN_HOME_PATH} replace />} />
          <Route
            path={ADMIN_SCHEDULED_TASKS_PATH}
            element={<ScheduledTasksPage mode="admin" />}
          />
          <Route path={ADMIN_HOME_PATH} element={(
        <main className="h-full overflow-y-auto">
          <div className="mx-auto flex max-w-6xl flex-col gap-6 p-4 md:p-8">
            <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <h1 className="text-2xl font-semibold">{t("admin.title")}</h1>
                <p className="text-sm text-muted-foreground">{t("admin.description")}</p>
              </div>
              <Button variant="outline" asChild>
                <a href={logtoAdminEndpoint()} target="_blank" rel="noreferrer">
                  {t("admin.openLogto")}
                  <ExternalLink />
                </a>
              </Button>
            </header>

            <SystemOverview />

            <AdminExtensionsCard
              catalog={extensionCatalog.catalog}
              loading={extensionCatalog.loading}
              error={extensionCatalog.error}
              onApplyState={extensionCatalog.applyExtensionState}
            />

            <Card>
              <CardHeader>
                <CardTitle>{t("admin.directory.title")}</CardTitle>
                <CardDescription>{t("admin.directory.description")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {loading ? (
                  <div className="space-y-2">
                    {Array.from({ length: 5 }, (_, index) => (
                      <Skeleton key={index} className="h-12 w-full" />
                    ))}
                  </div>
                ) : error ? (
                  <RequestError error={error} onRetry={() => setRevision((value) => value + 1)} />
                ) : directory?.data.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    {t("admin.directory.empty")}
                  </p>
                ) : directory ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t("admin.directory.user")}</TableHead>
                        <TableHead>{t("admin.directory.email")}</TableHead>
                        <TableHead>{t("admin.directory.firstSeen")}</TableHead>
                        <TableHead>{t("admin.directory.status")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {directory.data.map((user) => (
                        <TableRow key={user.id}>
                          <TableCell>
                            <div className="font-medium">{user.name || user.email || user.id}</div>
                            <div className="max-w-64 truncate text-xs text-muted-foreground">{user.id}</div>
                          </TableCell>
                          <TableCell>{user.email || "—"}</TableCell>
                          <TableCell>{formatFirstSeen(user.created_at)}</TableCell>
                          <TableCell>
                            <Badge variant={user.disabled ? "destructive" : "secondary"}>
                              {user.disabled ? t("admin.directory.disabled") : user.status}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : null}

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-sm text-muted-foreground">
                    {t("admin.directory.page", {
                      page: directory?.meta.page ?? page,
                      total: totalPages,
                      count: directory?.meta.total_count ?? 0,
                    })}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={loading || page <= 1}
                      onClick={() => setPage((value) => value - 1)}
                    >
                      <ChevronLeft />
                      {t("admin.directory.previous")}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={loading || page >= totalPages}
                      onClick={() => setPage((value) => value + 1)}
                    >
                      {t("admin.directory.next")}
                      <ChevronRight />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </main>
          )} />
          <Route path={CHAT_HOME_PATH} element={roleUnavailable} />
          <Route path="/chat/:sessionId" element={roleUnavailable} />
          <Route path={SCHEDULED_TASKS_PATH} element={roleUnavailable} />
          <Route path="/extensions/:viewId" element={roleUnavailable} />
          <Route
            path="*"
            element={
              <RouteState
                title={t("chat.routeNotFound")}
                description={t("chat.routeNotFoundDescription")}
                actionLabel={t("admin.title")}
                actionTo={ADMIN_HOME_PATH}
              />
            }
          />
        </Routes>
      </AppShell>
    </TooltipProvider>
  );
}
