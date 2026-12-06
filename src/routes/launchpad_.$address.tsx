import { createFileRoute } from '@tanstack/react-router';
import LaunchTokenDetailView from '@/components/launchpad/LaunchTokenDetailView';

export const Route = createFileRoute('/launchpad_/$address')({
  head: () => ({
    meta: [
      { title: 'Bonding Curve Token | WOLFDEX' },
      {
        name: 'description',
        content: 'Trade a launchpad token on its bonding curve and follow its graduation to the AMM.',
      },
    ],
  }),
  component: LaunchTokenRoute,
});

function LaunchTokenRoute() {
  const { address } = Route.useParams();
  return <LaunchTokenDetailView address={address} />;
}
