import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CopilotKit } from "@copilotkit/react-core/v2";
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useMatch,
  useNavigate,
  useParams,
} from "react-router";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppShell } from "@/components/app-shell";
import { RouteState } from "@/components/route-state";
import {
  hasView,
  navItems as extensionNavItems,
  toolCardComponents,
  viewFor,
} from "@/extensions";
import { useExtensionCatalog } from "@/hooks/use-extension-catalog";
import { useTranslation } from "react-i18next";
import { AGENT_ID, createAgent, setAgentThreadId } from "./ag-ui";
import {
  ADMIN_HOME_PATH,
  ADMIN_SCHEDULED_TASKS_PATH,
  CHAT_HOME_PATH,
  chatSessionPath,
  extensionViewPath,
  SCHEDULED_TASKS_PATH,
} from "./chat-route";
import { newThreadId, removeLegacyThreadId } from "./chat-thread";
import {
  deleteSession,
  getSessions,
  renameSession,
  type Session,
} from "./sessions-api";
import type { ViewId } from "./nav";
import ChatPage from "./pages/chat-page";
import ScheduledTasksPage from "./pages/scheduled-tasks-page";

interface ChatState {
  sourceKey: string | null;
  threadId: string;
  hasExplicitThreadId: boolean;
  draftThreadId: string | null;
  draftRunActive: boolean;
}

function createChatState(
  sourceKey: string | null,
  sessionId: string | null,
): ChatState {
  const threadId = sessionId ?? newThreadId();
  return {
    sourceKey,
    threadId,
    hasExplicitThreadId: sessionId !== null,
    draftThreadId: sessionId === null ? threadId : null,
    draftRunActive: false,
  };
}

interface ExtensionRouteProps {
  enabledExtensionIds: ReadonlySet<string>;
  catalogLoading: boolean;
  catalogError: Error | null;
}

function ExtensionRoute({
  enabledExtensionIds,
  catalogLoading,
  catalogError,
}: ExtensionRouteProps) {
  const { t } = useTranslation("common");
  const { viewId } = useParams();

  if (catalogLoading) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground">
        {t("extensions.loading")}
      </div>
    );
  }

  if (catalogError) {
    return (
      <RouteState
        title={t("extensions.loadError")}
        description={t("extensions.loadErrorDescription")}
        actionLabel={t("nav.newChat")}
        actionTo={CHAT_HOME_PATH}
      />
    );
  }

  const view = viewId ? viewFor(viewId, enabledExtensionIds) : undefined;
  if (view) return <view.component />;

  const knownView = viewId ? hasView(viewId) : false;
  return (
    <RouteState
      title={t(knownView ? "extensions.disabledTitle" : "chat.routeNotFound")}
      description={t(
        knownView
          ? "extensions.activeViewDisabled"
          : "extensions.notFoundDescription",
      )}
      actionLabel={t("nav.newChat")}
      actionTo={CHAT_HOME_PATH}
    />
  );
}

export default function App() {
  const { t } = useTranslation("common");
  const navigate = useNavigate();
  const location = useLocation();
  const newChatMatch = useMatch(CHAT_HOME_PATH);
  const sessionMatch = useMatch("/chat/:sessionId");
  const scheduledTasksMatch = useMatch(SCHEDULED_TASKS_PATH);
  const extensionMatch = useMatch("/extensions/:viewId");
  const routeSessionId = sessionMatch?.params.sessionId ?? null;
  const chatRouteKey = newChatMatch
    ? "new"
    : routeSessionId
      ? `session:${routeSessionId}`
      : null;
  const [chatState, setChatState] = useState<ChatState>(() =>
    createChatState(chatRouteKey, routeSessionId),
  );
  const [sessions, setSessions] = useState<Session[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsError, setSessionsError] = useState<Error | null>(null);
  const [agent] = useState(() => createAgent(chatState.threadId));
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
    removeLegacyThreadId();
  }, []);

  useEffect(() => {
    if (!chatRouteKey) return;
    setChatState((current) =>
      current.sourceKey === chatRouteKey
        ? current
        : createChatState(chatRouteKey, routeSessionId),
    );
  }, [chatRouteKey, routeSessionId]);

  useEffect(() => {
    setAgentThreadId(agent, chatState.threadId);
  }, [agent, chatState.threadId]);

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

  const navigatePage = useCallback(
    (path: string, replace = false) => {
      if (location.pathname === path) return;
      navigate(path, { replace });
    },
    [location.pathname, navigate],
  );

  const startNewChat = useCallback(
    (replace = false) => {
      setChatState(createChatState("new", null));
      navigatePage(CHAT_HOME_PATH, replace);
    },
    [navigatePage],
  );

  const handleResetThread = useCallback(() => {
    startNewChat();
  }, [startNewChat]);

  const handleRecoverWithNewChat = useCallback(() => {
    startNewChat(true);
  }, [startNewChat]);

  const handleSelectSession = useCallback(
    (sessionId: string) => {
      navigatePage(chatSessionPath(sessionId));
    },
    [navigatePage],
  );

  const handleSelectView = useCallback(
    (nextView: ViewId) => {
      if (nextView === "chat") {
        navigatePage(CHAT_HOME_PATH);
      } else if (nextView === "scheduled-tasks") {
        navigatePage(SCHEDULED_TASKS_PATH);
      } else {
        navigatePage(extensionViewPath(nextView));
      }
    },
    [navigatePage],
  );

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
      if (routeSessionId === sessionId) {
        startNewChat(true);
      } else if (
        chatState.hasExplicitThreadId &&
        chatState.threadId === sessionId
      ) {
        setChatState(createChatState(null, null));
      }
    },
    [chatState.hasExplicitThreadId, chatState.threadId, routeSessionId, startNewChat],
  );

  const handleRunInitialized = useCallback(() => {
    if (!newChatMatch) return;
    const threadId = chatState.threadId;
    setChatState((current) => ({
      ...current,
      sourceKey: `session:${threadId}`,
      hasExplicitThreadId: true,
      draftThreadId: threadId,
      draftRunActive: true,
    }));
    navigate(chatSessionPath(threadId), { replace: true });
  }, [chatState.threadId, navigate, newChatMatch]);

  const handleRunFinalized = useCallback(() => {
    setChatState((current) =>
      current.draftRunActive ? { ...current, draftRunActive: false } : current,
    );
    if (!knownSessionIds.current.has(chatState.threadId)) {
      void refreshSessions();
    }
  }, [chatState.threadId, refreshSessions]);

  const activeView: ViewId = chatRouteKey
    ? "chat"
    : scheduledTasksMatch
      ? "scheduled-tasks"
      : extensionMatch?.params.viewId ?? "";
  const restoreHistory =
    chatState.hasExplicitThreadId &&
    chatState.threadId !== chatState.draftThreadId;
  const roleUnavailable = (
    <RouteState
      title={t("chat.routeUnavailable")}
      description={t("chat.routeUnavailableDescription")}
      actionLabel={t("nav.newChat")}
      actionTo={CHAT_HOME_PATH}
    />
  );

  return (
    <TooltipProvider>
      <AppShell
        activeView={activeView}
        activeThreadId={
          chatRouteKey && chatState.hasExplicitThreadId
            ? chatState.threadId
            : undefined
        }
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
          <div
            className={chatRouteKey ? "flex h-full flex-col" : "hidden"}
          >
            <div className="min-h-0 flex-1">
              <ChatPage
                threadId={chatState.threadId}
                hasExplicitThreadId={chatState.hasExplicitThreadId}
                draftRunActive={chatState.draftRunActive}
                restoreHistory={restoreHistory}
                toolCards={enabledToolCards}
                onRunInitialized={handleRunInitialized}
                onRunFinalized={handleRunFinalized}
                onNewChat={handleRecoverWithNewChat}
              />
            </div>
          </div>
        </CopilotKit>
        <Routes>
          <Route
            path="/"
            element={<Navigate to={CHAT_HOME_PATH} replace />}
          />
          <Route path={CHAT_HOME_PATH} element={null} />
          <Route path="/chat/:sessionId" element={null} />
          <Route
            path={SCHEDULED_TASKS_PATH}
            element={<ScheduledTasksPage mode="user" />}
          />
          <Route
            path="/extensions/:viewId"
            element={
              <ExtensionRoute
                enabledExtensionIds={enabledExtensionIds}
                catalogLoading={extensionCatalog.loading}
                catalogError={extensionCatalog.error}
              />
            }
          />
          <Route path={ADMIN_HOME_PATH} element={roleUnavailable} />
          <Route
            path={ADMIN_SCHEDULED_TASKS_PATH}
            element={roleUnavailable}
          />
          <Route
            path="*"
            element={
              <RouteState
                title={t("chat.routeNotFound")}
                description={t("chat.routeNotFoundDescription")}
                actionLabel={t("nav.newChat")}
                actionTo={CHAT_HOME_PATH}
              />
            }
          />
        </Routes>
      </AppShell>
    </TooltipProvider>
  );
}
