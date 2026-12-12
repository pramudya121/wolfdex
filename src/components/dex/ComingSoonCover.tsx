import { Link } from '@tanstack/react-router';
import { Construction } from 'lucide-react';

/** Replaces an unfinished page for visitors. The page itself is not rendered, so its data never loads. */
export function ComingSoonCover() {
  return (
    <section
      aria-labelledby="coming-soon-title"
      className="wolf-card mx-auto flex min-h-96 max-w-lg flex-col items-center justify-center rounded-2xl p-10 text-center"
    >
      <Construction aria-hidden="true" className="size-10 text-wolf-gold" />
      <h1 id="coming-soon-title" className="wolf-gradient-text mt-6 text-6xl font-bold">
        Soon
      </h1>
      <p className="mt-3 text-sm text-muted-foreground">This page is still being built. Check back soon.</p>
      <Link
        to="/"
        className="wolf-btn-primary mt-6 inline-flex items-center rounded-xl px-5 py-2.5 text-sm font-medium"
      >
        Back to home
      </Link>
    </section>
  );
}

/** Shown above an unfinished page to owner and manager wallets, who can still open it. */
export function ComingSoonNotice() {
  return (
    <div
      role="status"
      className="mx-auto mb-4 max-w-5xl rounded-xl border border-wolf-gold/40 bg-wolf-gold/10 px-4 py-2.5"
    >
      <p className="text-xs text-wolf-gold">
        This page is marked Soon. Visitors see the cover instead; only owner and manager wallets can open it.
      </p>
    </div>
  );
}
