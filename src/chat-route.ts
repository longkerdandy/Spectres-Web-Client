export const CHAT_HOME_PATH = "/chat";
export const SCHEDULED_TASKS_PATH = "/scheduled-tasks";
export const ADMIN_HOME_PATH = "/admin";
export const ADMIN_SCHEDULED_TASKS_PATH = "/admin/scheduled-tasks";

export function chatSessionPath(sessionId: string): string {
  return `/chat/${encodeURIComponent(sessionId)}`;
}

export function extensionViewPath(viewId: string): string {
  return `/extensions/${encodeURIComponent(viewId)}`;
}
