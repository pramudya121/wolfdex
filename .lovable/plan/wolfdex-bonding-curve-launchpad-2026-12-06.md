# WolfDex bonding-curve launchpad

## Goal
Replace the app's use of the legacy fixed-supply launchpad with the user's deployed bonding-curve contracts. Use chain state as the source of truth; the legacy deployment cannot be removed from the blockchain, only retired from the app.

## Build
1. Add the supplied ABIs and addresses for LaunchpadFactory, LaunchToken, BondingCurve, AntiBotManager, FeeManager, ReferralSystem, and LPLocker. Remove the old fixed-supply factory from active app flows.
2. Rebuild token creation around the factory's live `creationFee`, `createToken(name, symbol)` and `TokenCreated` event. Read metadata and curve address from chain, retain existing cross-device logo/registry behavior, and show transaction state and explorer links.
3. Turn Market into a bonding-curve launch market. Use the supplied card reference: compact dark token tiles with large logo art, visible curve state/progress, native price, raised/progress, creator and a clear Buy/Details action. Populate cards from factory data and refresh curve metrics from chain; keep missing metrics explicitly unavailable rather than showing fabricated zeroes.
4. Add a reusable curve trading/detail experience. Read quotes, reserves, price, progress, anti-sniping/cooldown and migration status from the curve; execute payable `buy` and ERC-20-approved `sell` with slippage protection and clear pending/success/failure states. Graduated tokens link into the existing AMM token-detail/trading flow.
5. Connect deployed management contracts through an owner-only Launchpad Controls section for supported factory/curve settings, fees/referrals and LP-lock reads/actions. Gate controls by each contract's on-chain owner and surface unsupported/reverted operations safely.
6. Verify build, focused tests, network/read rendering and transaction preflight behavior. Do not claim a live transaction completed without an authorized wallet and confirmed chain receipt.

## Technical approach
- Keep the existing TanStack routes and wallet/provider patterns.
- Use the exact ABI signatures and behavior from the provided file; do not invent a bonding formula or graduation threshold.
- Reuse the existing token registry for display metadata; read live trading state from contracts rather than adding a second source of truth.
- Keep existing logo upload behavior unchanged in this scope; the previously selected upload-security finding remains separate.
