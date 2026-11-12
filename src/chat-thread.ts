export function newThreadId(): string {
  return crypto.randomUUID();
}

export function removeLegacyThreadId(): void {
  localStorage.removeItem("spectres.thread_id");
}
