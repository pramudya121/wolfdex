import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft, Rocket } from 'lucide-react';
import CreateTokenPanel from '@/components/launchpad/CreateTokenPanel';

export const Route = createFileRoute('/launchpad_/create')({
  head: () => ({
    meta: [
      { title: 'Launch a Token — WOLFDEX' },
      { name: 'description', content: 'Create a token on the WOLFDEX bonding-curve launchpad.' },
    ],
  }),
  component: LaunchTokenCreatePage,
});

function LaunchTokenCreatePage() {
  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-6">
      <Link
        to="/launchpad"
        className="mb-6 inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to launchpad
      </Link>
      <header className="mb-6 rounded-3xl border border-wolf-border/50 bg-wolf-surface/70 p-6 sm:p-8">
        <div className="mb-3 inline-flex size-11 items-center justify-center rounded-2xl bg-wolf-pink/10 text-wolf-pink">
          <Rocket className="size-5" aria-hidden="true" />
        </div>
        <h1 className="text-balance text-3xl font-black sm:text-4xl">Launch your token</h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
          Set up your token details and choose an optional initial buy. Your purchase quote will be shown for review before you confirm it in your wallet.
        </p>
      </header>
      <div className="mb-6 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <span className="rounded-full border border-wolf-border/40 bg-wolf-surface/60 px-3 py-1">LitVM LiteForge</span>
        <span>Review your details before confirming on-chain.</span>
      </div>
      <CreateTokenPanel />
    </main>
  );
}
