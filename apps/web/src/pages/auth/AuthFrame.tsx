import type { FormEvent, ReactNode } from "react";

/**
 * Minimal frame for the remaining local pages (invite join, MCP consent).
 * NESTRA has no login screen: the local owner session is minted by the
 * desktop stack, so this is only a centered card shell.
 */
export const submitClass = "w-full";

export function AuthFrame({
  title,
  onSubmit,
  surface: _surface,
  children,
}: {
  title: ReactNode;
  onSubmit: (event: FormEvent) => void;
  surface?: boolean;
  children: ReactNode;
}) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4 py-10 text-foreground">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md rounded-2xl border border-border bg-card p-8 shadow-sm"
      >
        <p className="text-center text-sm font-semibold tracking-[0.3em] text-muted-foreground">
          NESTRA
        </p>
        <h1 className="mt-4 text-center text-2xl font-semibold">{title}</h1>
        <div className="mt-8">{children}</div>
      </form>
    </main>
  );
}
