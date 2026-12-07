import { useState, type ChangeEvent, type FormEvent } from 'react';
import { ethers, type ContractReceipt } from 'ethers';
import { useNavigate } from '@tanstack/react-router';
import { Rocket } from 'lucide-react';
import { toast } from 'sonner';
import { useDexContext } from '@/context/DexContext';
import { CHAIN_CONFIG } from '@/config/contracts';
import { useCustomTokens } from '@/hooks/useCustomTokens';
import { registerToken, uploadTokenLogo } from '@/hooks/useLaunchpadRegistry';
import { useFactoryInfo } from '@/hooks/useLaunchpad';
import { factoryAt, fetchTokenMeta, findTokenCreated } from '@/lib/launchpad/chain';
import { sendLaunchpadTx } from '@/lib/launchpad/tx';
import { fmtEth } from '@/lib/launchpad/format';
import { decodeRpcError } from '@/lib/rpc';
import { FALLBACK_TOKEN_LOGO, Field, Notice, Panel, inputClass, primaryButtonClass } from './ui';

const MAX_NAME_LENGTH = 32;
const MAX_SYMBOL_LENGTH = 11;
const MAX_LOGO_BYTES = 512 * 1024;
const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const SYMBOL_PATTERN = /^[A-Z0-9]+$/;

interface CreateTokenPanelProps {
  onLaunched?: () => void;
}

export default function CreateTokenPanel({ onLaunched }: CreateTokenPanelProps) {
  const navigate = useNavigate();
  const { wallet, setShowWalletModal } = useDexContext();
  const { addToken } = useCustomTokens();
  const { data: factory, mutate: refreshFactory } = useFactoryInfo();
  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState('');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState('');
  const [initialBuy, setInitialBuy] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const cleanName = name.trim();
  const cleanSymbol = symbol.trim().toUpperCase();

  const handleLogoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) {
      toast.error('Unsupported image', { description: 'Use PNG, JPG, GIF, or WEBP.' });
      event.target.value = '';
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      toast.error('Logo is too large', { description: 'Maximum 512 KB. Compress the image first.' });
      event.target.value = '';
      return;
    }
    setLogoFile(file);
    const reader = new FileReader();
    reader.onload = () => setLogoPreview(String(reader.result ?? ''));
    reader.readAsDataURL(file);
  };

  const validate = (): string | null => {
    if (!wallet.signer) return 'Connect your wallet first';
    if (factory?.creationFee == null) return 'Creation fee is unavailable. Wait for the network and try again.';
    if (!cleanName) return 'Token name is required';
    if (cleanName.length > MAX_NAME_LENGTH) return `Token name must be ${MAX_NAME_LENGTH} characters or less`;
    if (!cleanSymbol) return 'Token symbol is required';
    if (cleanSymbol.length > MAX_SYMBOL_LENGTH) return `Symbol must be ${MAX_SYMBOL_LENGTH} characters or less`;
    if (!SYMBOL_PATTERN.test(cleanSymbol)) return 'Symbol may only contain letters and numbers';
    if (initialBuy.trim() && !/^\d+(?:\.\d{1,18})?$/.test(initialBuy.trim())) {
      return 'Initial buy must be a positive amount with up to 18 decimal places';
    }
    if (initialBuy.trim() && Number(initialBuy) <= 0) return 'Initial buy must be greater than zero';
    return null;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const error = validate();
    const signer = wallet.signer;
    if (error || !signer) {
      toast.error(error ?? 'Connect your wallet first');
      return;
    }

    setSubmitting(true);
    let confirmedHash: string | undefined;
    try {
      const network = await signer.provider?.getNetwork();
      if (!network || network.chainId !== CHAIN_CONFIG.chainId) {
        throw new Error(`Switch your wallet to ${CHAIN_CONFIG.chainName} before launching.`);
      }
      const fee = await factoryAt(signer).creationFee();
      if (!factory?.creationFee || !fee.eq(factory.creationFee)) {
        await refreshFactory();
        toast.error('Creation fee changed', { description: 'Review the updated fee before launching.' });
        return;
      }
      const receipt = await sendLaunchpadTx<ContractReceipt>('Create token', () =>
        factoryAt(signer).createToken(cleanName, cleanSymbol, { value: fee }),
      );
      if (!receipt) return;
      confirmedHash = receipt.transactionHash;

      const created = findTokenCreated(receipt.logs);
      if (!created) {
        toast.warning('Token creation confirmed, but its address could not be found', {
          duration: Infinity,
          description: 'Do not launch again. Check the confirmed transaction in the explorer to find your token.',
          action: {
            label: 'View TX',
            onClick: () => window.open(`${CHAIN_CONFIG.blockExplorer}/tx/${receipt.transactionHash}`, '_blank', 'noopener,noreferrer'),
          },
        });
        return;
      }
      const token = ethers.utils.getAddress(created.token);
      const meta = await fetchTokenMeta(token).catch(() => null);
      const displayName = meta?.name ?? cleanName;
      const displaySymbol = meta?.symbol ?? cleanSymbol;

      let logoUrl: string | null = null;
      if (logoFile) {
        try {
          logoUrl = await uploadTokenLogo(logoFile, token);
        } catch (uploadError) {
          toast.warning('Logo upload failed', {
            description: `Token launched without a custom logo. (${decodeRpcError(uploadError)})`,
          });
        }
      }

      try {
        await registerToken({
          address: token,
          name: displayName,
          symbol: displaySymbol,
          decimals: meta?.decimals ?? 18,
          logo_url: logoUrl,
          creator: wallet.address,
        });
      } catch (registryError) {
        console.warn('Registry insert failed', registryError);
      }

      addToken({
        address: token,
        symbol: displaySymbol,
        name: displayName,
        decimals: meta?.decimals ?? 18,
        logo: logoUrl ?? FALLBACK_TOKEN_LOGO,
      });
      onLaunched?.();
      toast.success('Step 1 of 2 complete: token created', {
        description: initialBuy.trim()
          ? `Next, confirm your initial buy of ${initialBuy.trim()} ${CHAIN_CONFIG.symbol} on the token page (step 2 of 2).`
          : `${displaySymbol} is now trading on its bonding curve.`,
      });
      void navigate({
        to: '/launchpad/$address',
        params: { address: token },
        search: { initialBuy: initialBuy.trim() },
      });
    } catch (launchError) {
      if (confirmedHash) {
        const hash = confirmedHash;
        toast.warning('Token creation confirmed, but follow-up processing failed', {
          duration: Infinity,
          description: 'Do not launch again. Check the transaction in the explorer to find your token.',
          action: {
            label: 'View TX',
            onClick: () => window.open(`${CHAIN_CONFIG.blockExplorer}/tx/${hash}`, '_blank', 'noopener,noreferrer'),
          },
        });
      } else {
        toast.error('Launch failed', { description: decodeRpcError(launchError) });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Panel
      title="Launch a token"
      description="Deploys a bonding-curve token from the factory."
      icon={<Rocket className="h-5 w-5 text-wolf-pink" />}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
        <div className="flex flex-wrap gap-2 text-sm text-muted-foreground">
          <span className="rounded-full border border-wolf-border/40 bg-wolf-surface px-3 py-1">1. Token details</span>
          <span className="rounded-full border border-wolf-border/40 bg-wolf-surface px-3 py-1">2. Confirm in wallet</span>
          <span className="rounded-full border border-wolf-border/40 bg-wolf-surface px-3 py-1">3. Optional initial buy</span>
        </div>
        <Field id="launch-logo" label="Logo (optional)" hint="PNG, JPG, GIF or WEBP, up to 512 KB">
          <div className="mt-1 flex items-center gap-3">
            <div
              className="w-16 h-16 shrink-0 rounded-xl bg-wolf-surface border border-wolf-border/40 overflow-hidden flex items-center justify-center"
              aria-hidden="true"
            >
              {logoPreview ? (
                <img src={logoPreview} alt="" className="w-full h-full object-cover" />
              ) : (
                <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Logo</span>
              )}
            </div>
            <input
              id="launch-logo"
              type="file"
              accept={LOGO_TYPES.join(',')}
              onChange={handleLogoChange}
              disabled={submitting}
              className="block w-full text-xs text-muted-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-wolf-surface file:px-3 file:py-2 file:text-foreground hover:file:bg-wolf-surface-hover"
            />
          </div>
        </Field>

        <Field id="launch-name" label="Token name" hint={`${cleanName.length}/${MAX_NAME_LENGTH}`}>
          <input
            id="launch-name"
            value={name}
            onChange={(event) => setName(event.target.value.slice(0, MAX_NAME_LENGTH))}
            placeholder="WolfDex Pro"
            autoComplete="off"
            disabled={submitting}
            className={inputClass}
          />
        </Field>

        <Field id="launch-symbol" label="Symbol" hint={`${cleanSymbol.length}/${MAX_SYMBOL_LENGTH}`}>
          <input
            id="launch-symbol"
            value={symbol}
            onChange={(event) => setSymbol(event.target.value.slice(0, MAX_SYMBOL_LENGTH))}
            placeholder="WPRO"
            autoComplete="off"
            disabled={submitting}
            className={`${inputClass} uppercase tracking-wider font-bold`}
          />
        </Field>

        <Field
          id="launch-initial-buy"
          label={`Initial buy (${CHAIN_CONFIG.symbol})`}
          hint="Optional · a second wallet confirmation that runs after the token is created"
        >
          <input
            id="launch-initial-buy"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={initialBuy}
            onChange={(event) => setInitialBuy(event.target.value.replace(/,/g, '.'))}
            placeholder="0.0"
            disabled={submitting}
            className={inputClass}
          />
        </Field>

        <Notice>
          <span className="font-semibold">Creation fee: {factory?.creationFee != null ? fmtEth(factory.creationFee) : 'Unavailable'}</span>
          <span className="block text-muted-foreground">The fee is checked again before your wallet confirmation. If it changes, review it before trying again. Network gas fees are additional.</span>
        </Notice>

        {wallet.isConnected ? (
          <button type="submit" disabled={submitting} className={primaryButtonClass}>
            {submitting ? 'Launching…' : initialBuy.trim() ? 'Launch token (step 1 of 2)' : 'Launch token'}
          </button>
        ) : (
          <button type="button" onClick={() => setShowWalletModal(true)} className={primaryButtonClass}>Connect wallet to launch</button>
        )}
      </form>
    </Panel>
  );
}
