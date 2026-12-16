import { createFileRoute } from "@tanstack/react-router";
import NftView from "@/components/dex/NftView";

export const Route = createFileRoute("/nft")({
  head: () => ({
    meta: [
      { title: "WolfDex OG Passport NFT — Official Early Supporters" },
      {
        name: "description",
        content:
          "Discover the WolfDex OG Passport, the official early supporter NFT with exclusive benefits for the WolfDex ecosystem on LitVM.",
      },
      { property: "og:title", content: "WolfDex OG Passport NFT" },
      {
        property: "og:description",
        content:
          "Secure your place in the Wolf Pack with the official WolfDex early supporter NFT.",
      },
      {
        property: "og:image",
        content:
          "https://hebbkx1anhila5yf.public.blob.vercel-storage.com/WolfDex%20OG%20Passport.PNG-zDzcrxNAXuSZMlSGFb1nBVEJT6X6ai.png",
      },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: NftView,
});
