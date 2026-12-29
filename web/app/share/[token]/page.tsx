import { SharedAlbumShell } from "@/components/SharedAlbumShell";
import { fetchSharedAlbum } from "@/lib/media-client";

export const dynamic = "force-dynamic";

interface SharePageProps {
  params: Promise<{ token: string }>;
}

export default async function ShareAlbumPage({ params }: SharePageProps) {
  const { token } = await params;
  const shared = await fetchSharedAlbum(token);

  if (!shared) {
    return (
      <main className="archival-container flex min-h-screen items-center justify-center bg-[var(--bg-paper)] py-12 text-[var(--ink-primary)]">
        <div className="w-full max-w-md border border-[var(--ink-primary)] bg-[var(--bg-elevated)] p-6 text-center sm:p-8">
          <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--ink-muted)]">
            Shared Album · Unavailable
          </p>
          <h1 className="mt-2 font-serif text-2xl font-normal tracking-[-0.02em] sm:text-3xl">
            Share Link Unavailable or Expired
          </h1>
          <p className="mt-3 text-xs leading-relaxed text-[var(--ink-muted)] sm:text-sm">
            This share token has either expired, been revoked by the owner, or
            does not exist in the vault.
          </p>
        </div>
      </main>
    );
  }

  return <SharedAlbumShell shared={shared} />;
}
