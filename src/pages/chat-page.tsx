import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from "react";
import {
  CopilotChat,
  CopilotChatConfigurationProvider,
  useAgent,
  useDefaultRenderTool,
} from "@copilotkit/react-core/v2";
import type { CopilotChatLabels } from "@copilotkit/react-core/v2";
import type { Message } from "@ag-ui/core";
import { useTranslation } from "react-i18next";
import { AGENT_ID } from "@/ag-ui";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { RuntimeApiError } from "@/lib/runtime-api";
import { getSession, type SessionMessage } from "@/sessions-api";

/** Keys of `CopilotChatLabels` sourced from the `common` namespace. */
const LABEL_KEYS = [
  "chatInputPlaceholder",
  "chatInputToolbarStartTranscribeButtonLabel",
  "chatInputToolbarCancelTranscribeButtonLabel",
  "chatInputToolbarFinishTranscribeButtonLabel",
  "chatInputToolbarAddButtonLabel",
  "chatInputToolbarToolsButtonLabel",
  "assistantMessageToolbarCopyCodeLabel",
  "assistantMessageToolbarCopyCodeCopiedLabel",
  "assistantMessageToolbarCopyMessageLabel",
  "assistantMessageToolbarThumbsUpLabel",
  "assistantMessageToolbarThumbsDownLabel",
  "assistantMessageToolbarReadAloudLabel",
  "assistantMessageToolbarRegenerateLabel",
  "userMessageToolbarCopyMessageLabel",
  "userMessageToolbarEditMessageLabel",
  "chatDisclaimerText",
  "chatToggleOpenLabel",
  "chatToggleCloseLabel",
  "modalHeaderTitle",
  "welcomeMessageText",
] as const satisfies readonly (keyof CopilotChatLabels)[];

function flattenContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (
          part &&
          typeof part === "object" &&
          "text" in part &&
          typeof part.text === "string"
        ) {
          return part.text;
        }
        return "";
      })
      .join("");
  }
  return "";
}

function toAgUiMessages(history: SessionMessage[] | undefined): Message[] {
  if (!history) return [];
  return history
    .filter(
      (msg): msg is SessionMessage & { role: "user" | "assistant" } =>
        msg.role === "user" || msg.role === "assistant",
    )
    .map((msg) => ({
      id: crypto.randomUUID(),
      role: msg.role,
      content: flattenContent(msg.content),
    }));
}

interface ChatPageProps {
  threadId: string;
  hasExplicitThreadId: boolean;
  restoreHistory: boolean;
  toolCards: ComponentType[];
  onRunInitialized?: () => void;
  onRunFinalized?: () => void;
  onNewChat: () => void;
}

type HistoryStatus = "loading" | "ready" | "not-found" | "error";
type HistoryState = { threadId: string; status: HistoryStatus };

function ChatContent({
  threadId,
  hasExplicitThreadId,
  restoreHistory,
  onRunInitialized,
  onRunFinalized,
  onNewChat,
}: ChatPageProps) {
  useDefaultRenderTool();
  const { agent } = useAgent({ agentId: AGENT_ID });
  const agentRef = useRef(agent);
  const runHandlersRef = useRef({
    hasExplicitThreadId,
    onRunInitialized,
    onRunFinalized,
  });
  const [historyState, setHistoryState] = useState<HistoryState>(() => ({
    threadId,
    status: restoreHistory ? "loading" : "ready",
  }));
  const [retryVersion, setRetryVersion] = useState(0);
  const historyStatus =
    historyState.threadId === threadId
      ? historyState.status
      : restoreHistory
        ? "loading"
        : "ready";

  useEffect(() => {
    agentRef.current = agent;
  }, [agent]);

  useEffect(() => {
    runHandlersRef.current = {
      hasExplicitThreadId,
      onRunInitialized,
      onRunFinalized,
    };
  }, [hasExplicitThreadId, onRunFinalized, onRunInitialized]);

  useEffect(() => {
    const controller = new AbortController();
    agentRef.current.setMessages([]);
    if (!restoreHistory) return () => controller.abort();

    getSession(threadId, controller.signal)
      .then((session) => {
        if (controller.signal.aborted) return;
        agentRef.current.setMessages(toAgUiMessages(session.chat_history));
        setHistoryState({ threadId, status: "ready" });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setHistoryState({
          threadId,
          status:
            error instanceof RuntimeApiError && error.status === 404
              ? "not-found"
              : "error",
        });
      });
    return () => controller.abort();
  }, [restoreHistory, retryVersion, threadId]);

  useEffect(() => {
    const subscription = agent.subscribe({
      onRunInitialized: () => {
        const handlers = runHandlersRef.current;
        if (!handlers.hasExplicitThreadId) handlers.onRunInitialized?.();
      },
      onRunFinalized: () => {
        runHandlersRef.current.onRunFinalized?.();
      },
    });
    return () => subscription.unsubscribe();
  }, [agent]);

  const { t } = useTranslation("common");
  const labels: Partial<CopilotChatLabels> = useMemo(
    () =>
      Object.fromEntries(
        LABEL_KEYS.map((key) => [key, t(`chat.labels.${key}`)]),
      ),
    [t],
  );

  if (historyStatus === "not-found" || historyStatus === "error") {
    const notFound = historyStatus === "not-found";
    return (
      <div className="flex h-full items-center justify-center p-6">
        <Alert className="max-w-md">
          <AlertTitle>
            {t(notFound ? "chat.unavailable" : "chat.loadError")}
          </AlertTitle>
          <AlertDescription>
            {t(
              notFound
                ? "chat.unavailableDescription"
                : "chat.loadErrorDescription",
            )}
          </AlertDescription>
          <div className="mt-4 flex gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setHistoryState({ threadId, status: "loading" });
                setRetryVersion((version) => version + 1);
              }}
            >
              {t("session.retry")}
            </Button>
            <Button onClick={onNewChat}>{t("nav.newChat")}</Button>
          </div>
        </Alert>
      </div>
    );
  }

  return (
    <CopilotChat
      className="h-full"
      labels={labels}
      isConnecting={historyStatus === "loading"}
    />
  );
}

export default function ChatPage(props: ChatPageProps) {
  return (
    <CopilotChatConfigurationProvider
      agentId={AGENT_ID}
      threadId={props.threadId}
      hasExplicitThreadId={props.hasExplicitThreadId}
    >
      {props.toolCards.map((ToolCards, index) => (
        <ToolCards key={index} />
      ))}
      <ChatContent {...props} />
    </CopilotChatConfigurationProvider>
  );
}
