import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CopilotKit } from "@copilotkit/react-core/v2";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppShell } from "@/components/app-shell";
import {
  navItems as extensionNavItems,
  toolCardComponents,
  viewFor,
} from "@/extensions";
import { useExtensionCatalog } from "@/hooks/use-extension-catalog";
import { useTranslation } from "react-i18next";
import { AGENT_ID, createAgent, setAgentThreadId } from "./ag-ui";
import { loadThreadId, resetThreadId, saveThreadId } from "./thread";
import {
  deleteSession,
  getSessions,
  renameSession,
  type Session,
} from "./sessions-api";
import type { ViewId } from "./nav";
import ChatPage from "./pages/chat-page";
import ScheduledTasksPage from "./pages/scheduled-tasks-page";

export default function App() {
  const { t } = useTranslation("common");
  const [threadId, setThreadId] = useState(loadThreadId);
  const [hasExplicitThreadId, setHasExplicitThreadId] = useState(false);
  const [view, setView] = useState<ViewId>("chat");
  const [extensionViewDisabled, setExtensionViewDisabled] = useState(false);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsError, setSessionsError] = useState<Error | null>(null);
  const [agent] = useState(() => createAgent(threadId));
  const extensionCatalog = useExtensionCatalog();
  const enabledExtensionIds = useMemo(
    () =>
      new Set(
        extensionCatalog.catalog?.items
          .filter((extension) => extension.enabled)
          .map((extension) => extension.id),
      ),
    [extensionCatalog.catalog],
  );
  const enabledNavItems = useMemo(
    () => extensionNavItems(enabledExtensionIds),
    [enabledExtensionIds],
  );
  const enabledToolCards = useMemo(
    () => toolCardComponents(enabledExtensionIds),
    [enabledExtensionIds],
  );

  useEffect(() => {
    setAgentThreadId(agent, threadId);
  }, [agent, threadId]);
  const knownSessionIds = useRef<Set<string>>(new Set());
  const abortController = useRef<AbortController | null>(null);

  useEffect(() => {
    knownSessionIds.current = new Set(sessions.map((s) => s.session_id));
  }, [sessions]);

  const refreshSessions = useCallback(async () => {
    abortController.current?.abort();
    const controller = new AbortController();
    abortController.current = controller;
    setSessionsLoading(true);
    try {
      const page = await getSessions({ limit: 20, signal: controller.signal });
      setSessions(page.data);
      setSessionsError(null);
    } catch (error) {
      if (controller.signal.aborted) return;
      setSessionsError(error instanceof Error ? error : new Error(String(error)));
    } finally {
      if (!controller.signal.aborted) {
        setSessionsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    abortController.current = controller;
    getSessions({ limit: 20, signal: controller.signal })
      .then((page) => {
        setSessions(page.data);
        setSessionsError(null);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setSessionsError(error instanceof Error ? error : new Error(String(error)));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setSessionsLoading(false);
        }
      });
    return () => controller.abort();
  }, []);

  const handleResetThread = useCallback(() => {
    setThreadId(resetThreadId());
    setHasExplicitThreadId(false);
    setExtensionViewDisabled(false);
    setView("chat");
  }, []);

  const handleSelectSession = useCallback((sessionId: string) => {
    saveThreadId(sessionId);
    setThreadId(sessionId);
    setHasExplicitThreadId(true);
    setExtensionViewDisabled(false);
    setView("chat");
  }, []);

  const handleSelectView = useCallback((nextView: ViewId) => {
    setExtensionViewDisabled(false);
    setView(nextView);
  }, []);

  const handleRenameSession = useCallback(
    async (sessionId: string, name: string) => {
      const updated = await renameSession(sessionId, name);
      setSessions((current) =>
        current.map((session) =>
          session.session_id === sessionId
            ? { ...session, session_name: updated.session_name }
            : session,
        ),
      );
    },
    [],
  );

  const handleDeleteSession = useCallback(
    async (sessionId: string) => {
      await deleteSession(sessionId);
      setSessions((current) =>
        current.filter((session) => session.session_id !== sessionId),
      );
      if (sessionId === threadId) {
        handleResetThread();
      }
    },
    [threadId, handleResetThread],
  );

  const handleRunFinalized = useCallback(() => {
    if (!knownSessionIds.current.has(threadId)) {
      void refreshSessions();
    }
  }, [threadId, refreshSessions]);

  useEffect(() => {
    if (
      extensionCatalog.catalog &&
      view !== "chat" &&
      view !== "scheduled-tasks" &&
      !viewFor(view, enabledExtensionIds)
    ) {
      setExtensionViewDisabled(true);
      setView("chat");
    }
  }, [enabledExtensionIds, extensionCatalog.catalog, view]);

  const extensionView =
    view === "chat" ? undefined : viewFor(view, enabledExtensionIds);

  return (
    <TooltipProvider>
      <AppShell
        activeView={view}
        activeThreadId={threadId}
        sessions={sessions}
        sessionsLoading={sessionsLoading}
        sessionsError={sessionsError}
        extensionItems={enabledNavItems}
        extensionCatalogLoading={extensionCatalog.loading}
        extensionCatalogError={extensionCatalog.error}
        onSelectView={handleSelectView}
        onResetThread={handleResetThread}
        onSelectSession={handleSelectSession}
        onRenameSession={handleRenameSession}
        onDeleteSession={handleDeleteSession}
        onRefreshSessions={refreshSessions}
      >
        <CopilotKit
          agentId={AGENT_ID}
          selfManagedAgents={{ [AGENT_ID]: agent }}
          showIntelligenceIndicator={false}
        >
          {/* Kept mounted while non-chat views are shown so the conversation
              state survives view switches. */}
          <div
            className={view === "chat" ? "flex h-full flex-col" : "hidden"}
          >
            {extensionViewDisabled && (
              <Alert>
                <AlertDescription>
                  {t("extensions.activeViewDisabled")}
                </AlertDescription>
              </Alert>
            )}
            <div className="min-h-0 flex-1">
              <ChatPage
                threadId={threadId}
                hasExplicitThreadId={hasExplicitThreadId}
                toolCards={enabledToolCards}
                onRunFinalized={handleRunFinalized}
              />
            </div>
          </div>
        </CopilotKit>
        {extensionView && <extensionView.component />}
        {view === "scheduled-tasks" && <ScheduledTasksPage mode="user" />}
      </AppShell>
    </TooltipProvider>
  );
}
