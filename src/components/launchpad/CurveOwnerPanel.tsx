import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ethers } from "ethers";
import { ImagePlus, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { BONDING_CURVE_ABI } from "@/config/launchpadAbis";
import { useDexContext } from "@/context/DexContext";
import { useContractWrite } from "@/hooks/useContractWrite";
import { useLaunchpadAdmin } from "@/hooks/useLaunchpadAdmin";
import { updateTokenMetadata, type RegistryToken } from "@/hooks/useLaunchpadRegistry";
import { uploadSignedLogo } from "@/lib/logoUpload";
import {
  launchpadMetadataResource,
  normalizeLaunchpadSocialLinks,
  type LaunchpadSocialLinks,
} from "@/lib/launchpad/socialLinks";
import { createWalletAuthorization } from "@/lib/walletAuthorization";
import type { CurveDetail } from "@/lib/launchpad/chain";
import {
  fmtEth,
  parseEthInput,
  parseWholeNumber,
  sameAddress,
  shortAddress,
} from "@/lib/launchpad/format";
import OwnershipControls from "./OwnershipControls";
import {
  Field,
  Notice,
  Panel,
  Stat,
  TokenLogoImage,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "./ui";

const PROFILE_SOCIAL_FIELDS: Array<{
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

interface CurveOwnerPanelProps {
  detail: CurveDetail;
  registryToken?: RegistryToken;
  onChanged: () => void;
}

function SubSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      aria-labelledby={id}
      className="space-y-4 pt-5 border-t border-wolf-border/30 first:border-t-0 first:pt-0"
    >
      <h3 id={id} className="text-sm font-semibold">
        {title}
      </h3>
      {children}
    </section>
  );
}

export default function CurveOwnerPanel({
  detail,
  registryToken,
  onChanged,
}: CurveOwnerPanelProps) {
  const { wallet } = useDexContext();
  const { isAdmin } = useLaunchpadAdmin();
  const account = wallet.address;
  const isCreator = sameAddress(detail.creator, account);
  const isCurveOwner = sameAddress(detail.curveOwner, account);
  const canEditProfile = isCreator || isAdmin;
  const { pending, run } = useContractWrite(detail.curve, BONDING_CURVE_ABI, onChanged);

  const [fees, setFees] = useState({ protocol: "", creator: "" });
  const [recipient, setRecipient] = useState("");
  const [antiSnipe, setAntiSnipe] = useState({
    maxBuyEth: "",
    maxBuyPerWallet: "",
    durationSeconds: "",
    cooldownSeconds: "",
  });
  const [profileLogoFile, setProfileLogoFile] = useState<File | null>(null);
  const [profileLogoPreview, setProfileLogoPreview] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const [socialDraft, setSocialDraft] = useState<LaunchpadSocialLinks>(() => {
    try {
      return normalizeLaunchpadSocialLinks(registryToken?.social_links);
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      setSocialDraft(normalizeLaunchpadSocialLinks(registryToken?.social_links));
    } catch {
      setSocialDraft({});
    }
  }, [registryToken?.social_links]);

  useEffect(() => {
    if (!profileLogoFile) {
      setProfileLogoPreview(null);
      return;
    }
    const url = URL.createObjectURL(profileLogoFile);
    setProfileLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [profileLogoFile]);

  const submitProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!wallet.signer || !account || profileSaving) return;
    let cleanSocialLinks: LaunchpadSocialLinks;
    try {
      cleanSocialLinks = normalizeLaunchpadSocialLinks(socialDraft);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Enter valid social profile links.");
      return;
    }

    setProfileSaving(true);
    try {
      const authorization = await createWalletAuthorization(
        wallet.signer,
        account,
        "launchpad-metadata",
        window.location.origin,
        launchpadMetadataResource(detail.token, cleanSocialLinks),
      );
      let uploadedLogoUrl: string | undefined;
      if (profileLogoFile) {
        uploadedLogoUrl = await uploadSignedLogo(
          profileLogoFile,
          authorization,
          "launchpad-metadata",
        );
      }
      await updateTokenMetadata(detail.token, uploadedLogoUrl, cleanSocialLinks, authorization);
      setProfileLogoFile(null);
      const fileInput = document.getElementById("curve-profile-logo") as HTMLInputElement | null;
      if (fileInput) fileInput.value = "";
      onChanged();
      toast.success("Token profile updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update token profile.");
    } finally {
      setProfileSaving(false);
    }
  };

  const submitFees = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const protocolBps = parseWholeNumber(fees.protocol);
    const creatorBps = parseWholeNumber(fees.creator);
    if (protocolBps === null || creatorBps === null) {
      toast.error("Fees must be whole basis-point values");
      return;
    }
    if (detail.maxFeeBps !== null && protocolBps + creatorBps > detail.maxFeeBps) {
      toast.error(`Total fees cannot exceed ${detail.maxFeeBps} bps`);
      return;
    }
    void run("fees", "Update fees", (curve) => curve.setFees(protocolBps, creatorBps)).then(
      (ok) => {
        if (ok) setFees({ protocol: "", creator: "" });
      },
    );
  };

  const submitRecipient = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ethers.utils.isAddress(recipient)) {
      toast.error("Enter a valid recipient address");
      return;
    }
    void run("recipient", "Update fee recipient", (curve) => curve.setFeeRecipient(recipient)).then(
      (ok) => {
        if (ok) setRecipient("");
      },
    );
  };

  const submitAntiSnipe = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const maxBuy = parseEthInput(antiSnipe.maxBuyEth);
    const maxBuyPerWallet = parseEthInput(antiSnipe.maxBuyPerWallet);
    const duration = parseWholeNumber(antiSnipe.durationSeconds);
    const cooldown = parseWholeNumber(antiSnipe.cooldownSeconds);
    if (!maxBuy || !maxBuyPerWallet || duration === null || cooldown === null) {
      toast.error("Enter ETH limits and whole-second durations");
      return;
    }
    void run("anti-snipe", "Update anti-snipe", (curve) =>
      curve.setAntiSnipeConfig(maxBuy, maxBuyPerWallet, duration, cooldown),
    );
  };

  const hasCreatorFee =
    detail.accumulatedCreatorFee !== null && !detail.accumulatedCreatorFee.isZero();
  const canGraduate = !detail.graduated && detail.graduationReady === true;

  return (
    <Panel
      title="Curve management"
      description="Token profile, creator fees, graduation, and curve owner controls"
      icon={<Settings2 className="h-5 w-5 text-wolf-pink" />}
    >
      <div className="space-y-6">
        <SubSection id="migration-heading" title="Graduation">
          <p className="text-sm text-muted-foreground">
            {detail.graduated
              ? `Graduated to the AMM pair ${shortAddress(detail.pair)}.`
              : detail.graduationReady
                ? "The curve is ready. Anyone can graduate it to the AMM."
                : "Graduation opens when the curve reaches its target."}
          </p>
          {canGraduate && (
            <button
              type="button"
              disabled={pending !== null}
              onClick={() => void run("graduate", "Graduate token", (curve) => curve.graduate())}
              className={primaryButtonClass}
            >
              {pending === "graduate" ? "Graduating…" : "Graduate to AMM"}
            </button>
          )}
        </SubSection>

        {canEditProfile && (
          <SubSection id="profile-heading" title="Token logo & social links">
            <form onSubmit={(event) => void submitProfile(event)} className="space-y-4">
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-dashed border-wolf-border/60 bg-wolf-dark/40 p-4">
                <TokenLogoImage
                  src={profileLogoPreview || registryToken?.logo_url}
                  alt={`${detail.symbol ?? "Token"} logo preview`}
                  className="size-14 shrink-0 rounded-xl border border-wolf-border/40 object-cover bg-wolf-surface"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <label
                    htmlFor="curve-profile-logo"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground"
                  >
                    <ImagePlus className="size-4 text-wolf-pink" aria-hidden="true" />
                    Upload new logo (PNG, JPG, WEBP · max 5 MB)
                  </label>
                  <input
                    id="curve-profile-logo"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={profileSaving}
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      if (!file) {
                        setProfileLogoFile(null);
                        return;
                      }
                      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
                        toast.error("Choose a PNG, JPG, or WEBP image.");
                        event.target.value = "";
                        setProfileLogoFile(null);
                        return;
                      }
                      if (file.size === 0 || file.size > 5 * 1024 * 1024) {
                        toast.error("Choose an image smaller than 5 MB.");
                        event.target.value = "";
                        setProfileLogoFile(null);
                        return;
                      }
                      setProfileLogoFile(file);
                    }}
                    className="block w-full text-xs text-muted-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-wolf-pink file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Signed with your wallet and stored securely on the server (no gas fee).
                  </p>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {PROFILE_SOCIAL_FIELDS.map(({ key, label, placeholder }) => (
                  <Field key={key} id={`curve-social-${key}`} label={label}>
                    <input
                      id={`curve-social-${key}`}
                      type="url"
                      inputMode="url"
                      maxLength={500}
                      value={socialDraft[key] ?? ""}
                      onChange={(event) =>
                        setSocialDraft((prev) => ({ ...prev, [key]: event.target.value }))
                      }
                      placeholder={placeholder}
                      disabled={profileSaving}
                      className={inputClass}
                    />
                  </Field>
                ))}
              </div>
              <button
                type="submit"
                disabled={profileSaving || pending !== null}
                className={primaryButtonClass}
              >
                {profileSaving ? "Saving profile…" : "Save logo & profile"}
              </button>
            </form>
          </SubSection>
        )}

        {isCreator && (
          <SubSection id="creator-heading" title="Creator">
            <dl className="grid grid-cols-2 gap-3">
              <Stat label="Pending creator fees" value={fmtEth(detail.accumulatedCreatorFee)} />
              <Stat
                label="Creator fee rate"
                value={
                  detail.creatorFeeBps === null
                    ? "Unavailable"
                    : `${(detail.creatorFeeBps / 100).toFixed(2)}%`
                }
              />
            </dl>
            <button
              type="button"
              disabled={!hasCreatorFee || pending !== null}
              onClick={() =>
                void run("claim", "Claim creator fees", (curve) => curve.claimCreatorFee())
              }
              className={primaryButtonClass}
            >
              {pending === "claim" ? "Claiming…" : "Claim creator fees"}
            </button>
          </SubSection>
        )}

        {isCurveOwner && (
          <>
            <SubSection id="migration-owner-heading" title="Migration recovery">
              <div className="flex flex-wrap gap-2">
                {detail.migrationInProgress && (
                  <button
                    type="button"
                    disabled={pending !== null}
                    onClick={() =>
                      void run("retry", "Retry migration", (curve) => curve.retryMigration())
                    }
                    className={secondaryButtonClass}
                  >
                    Retry migration
                  </button>
                )}
                {!detail.graduated && (
                  <button
                    type="button"
                    disabled={pending !== null}
                    onClick={() =>
                      void run("force", "Force graduate", (curve) => curve.forceGraduate())
                    }
                    className={secondaryButtonClass}
                  >
                    Force graduate
                  </button>
                )}
              </div>
            </SubSection>

            <SubSection id="pause-heading" title="Trading state">
              <button
                type="button"
                disabled={pending !== null || detail.paused === null}
                onClick={() =>
                  void run(
                    detail.paused ? "unpause" : "pause",
                    detail.paused ? "Unpause curve" : "Pause curve",
                    (curve) => (detail.paused ? curve.unpause() : curve.pause()),
                  )
                }
                className={secondaryButtonClass}
              >
                {detail.paused ? "Unpause trading" : "Pause trading"}
              </button>
            </SubSection>

            <SubSection id="fees-heading" title="Fees">
              <form onSubmit={submitFees} className="grid sm:grid-cols-2 gap-3">
                <Field
                  id="fee-protocol"
                  label="Protocol fee (bps)"
                  hint={`Current ${detail.protocolFeeBps}`}
                >
                  <input
                    id="fee-protocol"
                    inputMode="numeric"
                    value={fees.protocol}
                    onChange={(event) =>
                      setFees((prev) => ({ ...prev, protocol: event.target.value }))
                    }
                    placeholder={String(detail.protocolFeeBps)}
                    className={inputClass}
                  />
                </Field>
                <Field
                  id="fee-creator"
                  label="Creator fee (bps)"
                  hint={`Current ${detail.creatorFeeBps}`}
                >
                  <input
                    id="fee-creator"
                    inputMode="numeric"
                    value={fees.creator}
                    onChange={(event) =>
                      setFees((prev) => ({ ...prev, creator: event.target.value }))
                    }
                    placeholder={String(detail.creatorFeeBps)}
                    className={inputClass}
                  />
                </Field>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={pending !== null}
                    className={secondaryButtonClass}
                  >
                    {pending === "fees" ? "Saving…" : "Update fees"}
                  </button>
                </div>
              </form>
              <form onSubmit={submitRecipient} className="space-y-3">
                <Field
                  id="curve-recipient"
                  label="Fee recipient"
                  hint={`Current ${shortAddress(detail.feeRecipient)}`}
                >
                  <input
                    id="curve-recipient"
                    value={recipient}
                    onChange={(event) => setRecipient(event.target.value.trim())}
                    placeholder="0x…"
                    autoComplete="off"
                    spellCheck={false}
                    className={inputClass}
                  />
                </Field>
                <button type="submit" disabled={pending !== null} className={secondaryButtonClass}>
                  {pending === "recipient" ? "Saving…" : "Update recipient"}
                </button>
              </form>
            </SubSection>

            <SubSection id="anti-snipe-heading" title="Anti-snipe configuration">
              <form onSubmit={submitAntiSnipe} className="grid sm:grid-cols-2 gap-3">
                <Field id="antisnipe-max-buy" label="Max buy per tx (ETH)">
                  <input
                    id="antisnipe-max-buy"
                    inputMode="decimal"
                    value={antiSnipe.maxBuyEth}
                    onChange={(event) =>
                      setAntiSnipe((prev) => ({ ...prev, maxBuyEth: event.target.value }))
                    }
                    placeholder="0.0"
                    className={inputClass}
                  />
                </Field>
                <Field id="antisnipe-max-wallet" label="Max per wallet (ETH)">
                  <input
                    id="antisnipe-max-wallet"
                    inputMode="decimal"
                    value={antiSnipe.maxBuyPerWallet}
                    onChange={(event) =>
                      setAntiSnipe((prev) => ({ ...prev, maxBuyPerWallet: event.target.value }))
                    }
                    placeholder="0.0"
                    className={inputClass}
                  />
                </Field>
                <Field id="antisnipe-duration" label="Window (seconds)">
                  <input
                    id="antisnipe-duration"
                    inputMode="numeric"
                    value={antiSnipe.durationSeconds}
                    onChange={(event) =>
                      setAntiSnipe((prev) => ({ ...prev, durationSeconds: event.target.value }))
                    }
                    placeholder={String(detail.antiSnipeDuration ?? 0)}
                    className={inputClass}
                  />
                </Field>
                <Field id="antisnipe-cooldown" label="Cooldown (seconds)">
                  <input
                    id="antisnipe-cooldown"
                    inputMode="numeric"
                    value={antiSnipe.cooldownSeconds}
                    onChange={(event) =>
                      setAntiSnipe((prev) => ({ ...prev, cooldownSeconds: event.target.value }))
                    }
                    placeholder={String(detail.cooldownSeconds ?? 0)}
                    className={inputClass}
                  />
                </Field>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={pending !== null}
                    className={secondaryButtonClass}
                  >
                    {pending === "anti-snipe" ? "Saving…" : "Update anti-snipe"}
                  </button>
                </div>
              </form>
            </SubSection>

            <SubSection id="curve-ownership-heading" title="Curve ownership">
              <OwnershipControls
                idPrefix="curve-owner"
                contractLabel="this bonding curve"
                address={detail.curve}
                abi={BONDING_CURVE_ABI}
                owner={detail.curveOwner}
                onChanged={onChanged}
              />
            </SubSection>
          </>
        )}

        {!isCreator && !isCurveOwner && (
          <Notice>Creator and curve-owner controls appear here for their wallets.</Notice>
        )}
      </div>
    </Panel>
  );
}
