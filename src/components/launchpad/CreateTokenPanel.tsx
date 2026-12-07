import { useState, type ChangeEvent, type FormEvent } from 'react';
import { BigNumber, ethers, type ContractReceipt } from 'ethers';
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
  const { wallet } = useDexContext();
  const { addToken } = useCustomTokens();
  const { data: factory } = useFactoryInfo();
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
    try {
      const fee = factory?.creationFee ?? BigNumber.from(0);
      const receipt = await sendLaunchpadTx<ContractReceipt>('Create token', () =>
        factoryAt(signer).createToken(cleanName, cleanSymbol, { value: fee }),
      );
      if (!receipt) return;

      const created = findTokenCreated(receipt.logs);
      if (!created) {
        toast.error('Token created, but the TokenCreated event was not found');
        return;
      }
      const token = ethers.utils.getAddress(created.token);
      const meta = await fetchTokenMeta(token);
      const displayName = meta.name ?? cleanName;
      const displaySymbol = meta.symbol ?? cleanSymbol;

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
          decimals: meta.decimals,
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
        decimals: meta.decimals,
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
      toast.error('Launch failed', { description: decodeRpcError(launchError) });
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
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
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
          Creation fee: <span className="font-semibold">{fmtEth(factory?.creationFee ?? null)}</span>. The token starts
          trading on its bonding curve as soon as it is created.
        </Notice>

        <button type="submit" disabled={submitting} className={primaryButtonClass}>
          {submitting ? 'Launching…' : initialBuy.trim() ? 'Launch token (step 1 of 2)' : 'Launch token'}
        </button>
      </form>
    </Panel>
  );
}
