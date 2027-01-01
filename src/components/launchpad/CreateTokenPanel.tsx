import { useState, type FormEvent } from "react";
import { ethers, type ContractReceipt } from "ethers";
import { useNavigate } from "@tanstack/react-router";
import { useSWRConfig } from "swr";
import { ChevronLeft, ChevronRight, ImagePlus, Rocket } from "lucide-react";
import { toast } from "sonner";
import { useDexContext } from "@/context/DexContext";
import { CHAIN_CONFIG } from "@/config/contracts";
import { useCustomTokens } from "@/hooks/useCustomTokens";
import { registerToken } from "@/hooks/useLaunchpadRegistry";
import { uploadSignedLogo } from "@/lib/logoUpload";
import {
  launchpadMetadataResource,
  normalizeLaunchpadSocialLinks,
  type LaunchpadSocialLinks,
} from "@/lib/launchpad/socialLinks";
import { createWalletAuthorization, type WalletAuthorization } from "@/lib/walletAuthorization";
import { useFactoryInfo } from "@/hooks/useLaunchpad";
import { factoryAt, fetchTokenMeta, findTokenCreated } from "@/lib/launchpad/chain";
import { sendLaunchpadTx } from "@/lib/launchpad/tx";
import { fmtEth } from "@/lib/launchpad/format";
import { decodeRpcError } from "@/lib/rpc";
import LaunchPreview from "./LaunchPreview";
import { FALLBACK_TOKEN_LOGO, Notice, inputClass, secondaryButtonClass } from "./ui";

const STEPS = [
  { title: "Basic info", detail: "Identity and links" },
  { title: "Tokenomics", detail: "Contract settings" },
  { title: "Advanced", detail: "Initial purchase" },
  { title: "Review & deploy", detail: "Final check before deploy" },
];

const SOCIAL_FIELDS: Array<{
  key: keyof LaunchpadSocialLinks;
  label: string;
  placeholder: string;
}> = [
  { key: "website", label: "Website", placeholder: "https://your-project.com" },
  { key: "x", label: "X / Twitter", placeholder: "https://x.com/your-project" },
  { key: "telegram", label: "Telegram", placeholder: "https://t.me/your-community" },
  { key: "discord", label: "Discord", placeholder: "https://discord.gg/your-community" },
  { key: "instagram", label: "Instagram", placeholder: "https://instagram.com/your-project" },
];

/** Retries the post-launch metadata steps so a transient RPC or network blip does not drop the logo. */
async function retryTransient<T>(task: () => Promise<T>, attempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
      }
    }
  }
  throw lastError;
}

export default function CreateTokenPanel({ onLaunched }: { onLaunched?: () => void }) {
  const navigate = useNavigate();
  const { mutate } = useSWRConfig();
  const { wallet, setShowWalletModal } = useDexContext();
  const { addToken } = useCustomTokens();
  const { data: factory, mutate: refreshFactory } = useFactoryInfo();
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [socialInput, setSocialInput] = useState<LaunchpadSocialLinks>({});
  const [initialBuy, setInitialBuy] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirmedHash, setConfirmedHash] = useState<string | null>(null);
  const cleanName = name.trim();
  const cleanSymbol = symbol.trim().toUpperCase();
  const socialLinkCount = Object.values(socialInput).filter((value) => value?.trim()).length;

  const validateDetails = () => {
    if (cleanName.length < 2 || cleanName.length > 32)
      return "Token name must contain 2–32 characters.";
    if (cleanSymbol.length < 2 || cleanSymbol.length > 11 || !/^[A-Z0-9]+$/.test(cleanSymbol))
      return "Symbol must contain 2–11 letters or numbers.";
    try {
      normalizeLaunchpadSocialLinks(socialInput);
    } catch (error) {
      return error instanceof Error ? error.message : "Check the social links and try again.";
    }
    return null;
  };
  const validateBuy = () => {
    if (!initialBuy.trim()) return null;
    if (
      !/^\d+(?:\.\d{1,18})?$/.test(initialBuy.trim()) ||
      ethers.utils.parseEther(initialBuy.trim()).isZero()
    )
      return "Enter a positive initial buy with up to 18 decimal places.";
    return null;
  };
  const next = () => {
    const error = step === 0 ? validateDetails() : step === 2 ? validateBuy() : null;
    if (error) {
      toast.error(error);
      return;
    }
    setStep((current) => Math.min(current + 1, 3));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (step !== 3 || submitting || confirmedHash) return;
    const error = validateDetails() || validateBuy();
    if (error) {
      toast.error(error);
      return;
    }
    const signer = wallet.signer;
    if (!signer) {
      setShowWalletModal(true);
      return;
    }
    if (factory?.creationFee == null) {
      toast.error("Creation fee is unavailable. Try again when the network is reachable.");
      return;
    }
    setSubmitting(true);
    let transactionHash: string | undefined;
    try {
      const network = await signer.provider?.getNetwork();
      if (!network || network.chainId !== CHAIN_CONFIG.chainId)
        throw new Error(`Switch your wallet to ${CHAIN_CONFIG.chainName} before launching.`);
      const fee = await factoryAt(signer).creationFee();
      if (!fee.eq(factory.creationFee)) {
        await refreshFactory();
        toast.error("Creation fee changed", {
          description: "Review the updated fee before launching.",
        });
        return;
      }
      const receipt = await sendLaunchpadTx<ContractReceipt>("Create token", () =>
        factoryAt(signer).createToken(cleanName, cleanSymbol, { value: fee }),
      );
      if (!receipt) return;
      const confirmedTxHash = receipt.transactionHash;
      transactionHash = confirmedTxHash;
      setConfirmedHash(confirmedTxHash);
      const created = findTokenCreated(receipt.logs);
      if (!created)
        throw new Error(
          "The confirmed transaction did not include a recognizable TokenCreated event.",
        );
      const token = ethers.utils.getAddress(created.token);
      const meta = await fetchTokenMeta(token).catch(() => null);
      const displayName = meta?.name ?? cleanName;
      const displaySymbol = meta?.symbol ?? cleanSymbol;
      const socialLinks = normalizeLaunchpadSocialLinks(socialInput);
      let authorization: WalletAuthorization | null = null;
      let logoUrl: string | null = null;
      let logoUploadFailed: string | null = null;
      let registryUpdateFailed: string | null = null;
      if (logoFile || Object.keys(socialLinks).length > 0) {
        try {
          const creatorAddress = await signer.getAddress();
          authorization = await createWalletAuthorization(
            signer,
            creatorAddress,
            "launchpad-metadata",
            window.location.origin,
            launchpadMetadataResource(token, socialLinks),
          );
        } catch (authError) {
          registryUpdateFailed =
            authError instanceof Error ? authError.message : "Metadata signature was cancelled.";
        }
      }
      if (logoFile && authorization) {
        try {
          logoUrl = await retryTransient(() =>
            uploadSignedLogo(logoFile, authorization, "launchpad-metadata"),
          );
        } catch (uploadError) {
          logoUploadFailed =
            uploadError instanceof Error ? uploadError.message : "Logo upload failed.";
        }
      }
      try {
        await retryTransient(() =>
          registerToken(confirmedTxHash, logoUrl, socialLinks, authorization),
        );
        void mutate((key) => Array.isArray(key) && key[0] === "launchpad:tokens");
      } catch (registerError) {
        registryUpdateFailed =
          registerError instanceof Error ? registerError.message : "Registry update failed.";
      }
      addToken({
        address: token,
        symbol: displaySymbol,
        name: displayName,
        decimals: meta?.decimals ?? 18,
        logo: logoUrl || FALLBACK_TOKEN_LOGO,
      });
      onLaunched?.();
      toast.success("Token created", {
        description: initialBuy.trim()
          ? "Your token is live. Review the quote and confirm the initial buy on its page."
          : `${displaySymbol} was created and is available in the launchpad.`,
      });
      if (registryUpdateFailed) {
        toast.warning("Token is live, but its profile links or logo could not be saved.", {
          description: `${registryUpdateFailed} You can upload your logo anytime under Curve management on the token page.`,
        });
      }
      if (logoUploadFailed) {
        toast.warning("Token created, but its logo was not uploaded.", {
          description: `${logoUploadFailed} You can upload it anytime under Curve management on the token page.`,
        });
      }
      void navigate({
        to: "/launchpad/$address",
        params: { address: token },
        search: { initialBuy: initialBuy.trim() },
      });
    } catch (launchError) {
      if (transactionHash) {
        toast.warning("Token creation confirmed, but follow-up processing failed", {
          duration: Infinity,
          description: "Do not launch again. Check the confirmed transaction in the explorer.",
          action: {
            label: "View TX",
            onClick: () =>
              window.open(
                `${CHAIN_CONFIG.blockExplorer}/tx/${transactionHash}`,
                "_blank",
                "noopener,noreferrer",
              ),
          },
        });
      } else toast.error("Launch failed", { description: decodeRpcError(launchError) });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-balance text-3xl font-black">
            <Rocket className="size-6 text-sky-400" aria-hidden="true" />
            Launch a Token
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Four steps to launch your token on {CHAIN_CONFIG.chainName}.
          </p>
        </div>
        <div className="flex gap-2 text-right text-sm">
          <div className="rounded-xl border border-wolf-border/50 bg-wolf-surface/60 px-4 py-2">
            <span className="block text-xs text-muted-foreground">Balance</span>
            <span>
              {wallet.isConnected
                ? `${Number(wallet.balance).toFixed(4)} ${CHAIN_CONFIG.symbol}`
                : "—"}
            </span>
          </div>
          <div className="rounded-xl border border-sky-600/40 bg-wolf-surface/60 px-4 py-2">
            <span className="block text-xs text-muted-foreground">Creation fee</span>
            <span className="font-semibold text-sky-400">
              {factory?.creationFee != null ? fmtEth(factory.creationFee) : "Unavailable"}
            </span>
          </div>
        </div>
      </header>
      <ol
        className="my-8 grid grid-cols-4 gap-2 border-b border-wolf-border/50"
        aria-label="Launch progress"
      >
        {STEPS.map((item, index) => (
          <li
            key={item.title}
            aria-current={step === index ? "step" : undefined}
            className={`border-b-2 pb-3 text-center ${step === index ? "border-sky-500 text-foreground" : "border-transparent text-muted-foreground"}`}
          >
            <span
              className={`mx-auto mb-2 flex size-8 items-center justify-center rounded-full border text-xs font-bold ${step === index ? "border-sky-500 bg-sky-600 text-sky-50" : "border-wolf-border bg-wolf-surface"}`}
            >
              {index + 1}
            </span>
            <span className="block text-xs font-semibold sm:text-sm">{item.title}</span>
            <span className="mt-1 hidden text-xs sm:block">{item.detail}</span>
          </li>
        ))}
      </ol>
      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,2fr)_minmax(220px,0.85fr)]">
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-wolf-border/50 bg-wolf-surface p-5 text-foreground sm:p-6"
          noValidate
        >
          {step === 0 && (
            <div className="flex flex-col gap-5">
              <div>
                <label htmlFor="launch-logo" className="text-sm font-semibold">
                  Token logo (optional)
                </label>
                <div className="mt-2 flex items-center gap-3 rounded-xl border border-dashed border-wolf-border/70 bg-background/50 p-4">
                  <ImagePlus className="size-8 shrink-0 text-sky-400" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <input
                      id="launch-logo"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={submitting}
                      onChange={(event) => {
                        const file = event.target.files?.[0] ?? null;
                        if (!file) {
                          setLogoFile(null);
                          return;
                        }
                        if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
                          toast.error("Unsupported logo format", {
                            description: "Choose a PNG, JPG, or WEBP image.",
                          });
                          event.target.value = "";
                          setLogoFile(null);
                          return;
                        }
                        if (file.size === 0 || file.size > 5 * 1024 * 1024) {
                          toast.error("Invalid logo size", {
                            description: "Choose an image smaller than 5 MB.",
                          });
                          event.target.value = "";
                          setLogoFile(null);
                          return;
                        }
                        setLogoFile(file);
                      }}
                      className="block w-full text-sm text-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-sky-600 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-sky-50"
                    />
                    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                      PNG, JPG, or WEBP · max 5 MB. Links and logo (if added) are saved after launch
                      with one wallet signature.
                    </p>
                    {logoFile && (
                      <div className="mt-2 flex items-center justify-between gap-3 text-xs">
                        <p className="min-w-0 truncate text-foreground">
                          Selected: {logoFile.name}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setLogoFile(null);
                            const input = document.getElementById(
                              "launch-logo",
                            ) as HTMLInputElement | null;
                            if (input) input.value = "";
                          }}
                          className="shrink-0 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="launch-name" className="text-sm font-semibold">
                    Token name *
                  </label>
                  <input
                    id="launch-name"
                    maxLength={32}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Litecoin Virtual Machine Token"
                    disabled={submitting}
                    className={inputClass}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    2–32 characters · {name.length}/32
                  </p>
                </div>
                <div>
                  <label htmlFor="launch-symbol" className="text-sm font-semibold">
                    Symbol (ticker) *
                  </label>
                  <input
                    id="launch-symbol"
                    maxLength={11}
                    value={symbol}
                    onChange={(event) => setSymbol(event.target.value.toUpperCase())}
                    placeholder="LVM"
                    disabled={submitting}
                    className={inputClass}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    2–11 letters or numbers · {symbol.length}/11
                  </p>
                </div>
              </div>
              <fieldset className="rounded-xl border border-wolf-border/50 p-4">
                <legend className="px-1 text-sm font-semibold">
                  Website &amp; social profiles
                </legend>
                <p className="mb-4 text-xs leading-relaxed text-muted-foreground">
                  Add the official links creators want shown with this token. Only secure HTTPS
                  links are accepted; all fields are optional.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  {SOCIAL_FIELDS.map(({ key, label, placeholder }) => (
                    <div key={key}>
                      <label htmlFor={`launch-social-${key}`} className="text-sm font-medium">
                        {label}
                      </label>
                      <input
                        id={`launch-social-${key}`}
                        type="url"
                        inputMode="url"
                        autoComplete="url"
                        maxLength={500}
                        value={socialInput[key] ?? ""}
                        onChange={(event) =>
                          setSocialInput((current) => ({ ...current, [key]: event.target.value }))
                        }
                        placeholder={placeholder}
                        disabled={submitting}
                        className={inputClass}
                      />
                    </div>
                  ))}
                </div>
              </fieldset>
            </div>
          )}
          {step === 1 && (
            <div className="flex flex-col gap-4">
              <div>
                <h2 className="text-xl font-bold">Tokenomics</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Supply and bonding curve parameters are determined by the deployed contracts.
                </p>
              </div>
              <Notice>
                These values cannot be customized through the factory&apos;s createToken function.
                The actual token supply and curve data will be available after deployment.
              </Notice>
            </div>
          )}
          {step === 2 && (
            <div className="flex flex-col gap-4">
              <div>
                <h2 className="text-xl font-bold">Advanced</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Optionally prepare an initial purchase after deployment.
                </p>
              </div>
              <div>
                <label htmlFor="launch-initial-buy" className="text-sm font-semibold">
                  Initial buy ({CHAIN_CONFIG.symbol})
                </label>
                <input
                  id="launch-initial-buy"
                  inputMode="decimal"
                  value={initialBuy}
                  onChange={(event) => setInitialBuy(event.target.value.replace(/,/g, "."))}
                  placeholder="0.0"
                  disabled={submitting}
                  className={inputClass}
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Optional. This is a separate transaction; review the quote on the token page.
                </p>
              </div>
              <Notice>
                Social links are saved to the public token registry after launch. The initial buy is
                a separate wallet transaction so you can review its live quote and limits first.
              </Notice>
            </div>
          )}
          {step === 3 && (
            <div className="flex flex-col gap-4">
              <div>
                <h2 className="text-xl font-bold">Review &amp; deploy</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Review your token before confirming in your wallet.
                </p>
              </div>
              <dl className="grid gap-3 rounded-xl bg-background/50 p-4 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Name</dt>
                  <dd className="break-all font-semibold">{cleanName}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Symbol</dt>
                  <dd className="font-semibold">{cleanSymbol}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Creation fee</dt>
                  <dd className="font-semibold">
                    {factory?.creationFee != null ? fmtEth(factory.creationFee) : "Unavailable"}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Initial buy</dt>
                  <dd className="font-semibold">
                    {initialBuy.trim() ? `${initialBuy.trim()} ${CHAIN_CONFIG.symbol}` : "None"}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Creator links</dt>
                  <dd className="font-semibold">
                    {socialLinkCount ? `${socialLinkCount} added` : "None"}
                  </dd>
                </div>
              </dl>
              <Notice>
                Gas fees are additional. The creation fee is checked again before confirmation. An
                initial buy requires a separate transaction.
              </Notice>
              {confirmedHash && (
                <Notice tone="warn">
                  Creation was confirmed. Do not submit again.{" "}
                  <a
                    className="underline"
                    href={`${CHAIN_CONFIG.blockExplorer}/tx/${confirmedHash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    View transaction
                  </a>
                  .
                </Notice>
              )}
            </div>
          )}
          <div className="mt-6 flex items-center justify-between gap-3 border-t border-wolf-border/40 pt-5">
            <button
              type="button"
              disabled={step === 0 || submitting || !!confirmedHash}
              onClick={() => setStep((current) => current - 1)}
              className={`${secondaryButtonClass} inline-flex items-center gap-1`}
            >
              <ChevronLeft className="size-4" /> Back
            </button>
            <span className="text-xs text-muted-foreground">{step + 1} of 4</span>
            {step < 3 ? (
              <button
                key="next"
                type="button"
                onClick={next}
                className={`${secondaryButtonClass} inline-flex items-center gap-1`}
              >
                Next <ChevronRight className="size-4" />
              </button>
            ) : (
              <button
                key="submit"
                type="submit"
                disabled={submitting || !!confirmedHash}
                className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-sky-50 disabled:opacity-50"
              >
                {submitting ? "Launching…" : wallet.isConnected ? "Launch token" : "Connect wallet"}
              </button>
            )}
          </div>
        </form>
        <LaunchPreview name={name} symbol={symbol} logoFile={logoFile} />
      </div>
    </div>
  );
}
