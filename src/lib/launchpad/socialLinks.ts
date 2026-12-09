import { ethers } from "ethers";

export const SOCIAL_LINK_FIELDS = ["website", "x", "telegram", "discord", "instagram"] as const;
export type SocialLinkField = (typeof SOCIAL_LINK_FIELDS)[number];
export type LaunchpadSocialLinks = Partial<Record<SocialLinkField, string>>;

const SOCIAL_HOSTS: Record<Exclude<SocialLinkField, "website">, string[]> = {
  x: ["x.com", "twitter.com"],
  telegram: ["t.me", "telegram.me"],
  discord: ["discord.com", "discord.gg"],
  instagram: ["instagram.com"],
};

export function normalizeLaunchpadSocialLinks(value: unknown): LaunchpadSocialLinks {
  if (value === undefined || value === null) return {};
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Enter valid social profile links.");
  }

  const input = value as Record<string, unknown>;
  const result: LaunchpadSocialLinks = {};
  for (const field of SOCIAL_LINK_FIELDS) {
    const raw = input[field];
    if (raw === undefined || raw === null || raw === "") continue;
    if (typeof raw !== "string" || raw.length > 500) {
      throw new Error("Each social link must be 500 characters or fewer.");
    }

    const value = raw.trim();
    if (!value) continue;
    const withProtocol = /^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`;
    let url: URL;
    try {
      url = new URL(withProtocol);
    } catch {
      throw new Error(`Enter a valid ${field === "x" ? "X" : field} URL.`);
    }

    const hostname = url.hostname.toLowerCase();
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      !hostname.includes(".") ||
      hostname.endsWith(".")
    ) {
      throw new Error("Social links must use a secure HTTPS URL.");
    }

    if (field !== "website") {
      const allowedHosts = SOCIAL_HOSTS[field];
      if (!allowedHosts.includes(hostname)) {
        throw new Error(`Use an official ${field === "x" ? "X / Twitter" : field} URL.`);
      }
    }

    result[field] = url.toString();
  }
  return result;
}

export function launchpadMetadataResource(tokenAddress: string, links: LaunchpadSocialLinks) {
  const address = ethers.utils.getAddress(tokenAddress).toLowerCase();
  const digest = ethers.utils.keccak256(ethers.utils.toUtf8Bytes(JSON.stringify(links)));
  return `${address}:${digest}`;
}

export function tokenAddressFromMetadataResource(resource: string): string | null {
  const [address, digest, extra] = resource.split(":");
  if (
    extra !== undefined ||
    !/^0x[0-9a-f]{40}$/i.test(address ?? "") ||
    !/^0x[0-9a-f]{64}$/i.test(digest ?? "")
  ) {
    return null;
  }
  try {
    return ethers.utils.getAddress(address);
  } catch {
    return null;
  }
}
