import { z } from "zod";
import { serviceSlugSchema } from "../catalogue/schema.js";
import { enquirySourcePages } from "../enquiries/schema.js";
import { mediaPathPattern } from "../media/storage.js";

const text = (title: string, max = 160) => z.string().trim().min(1).max(max).regex(/^[^\u0000]*$/u).meta({ title });
const copy = (title: string) => text(title, 2400);
const https = (title: string) => z.url({
  protocol: /^https$/,
  hostname: z.regexes.domain,
}).max(2048).refine((value) => {
  const url = URL.parse(value);
  return Boolean(url && !url.username && !url.password);
}).meta({ title });
const instagram = (title: string) => https(title).refine((value) =>
  ["instagram.com", "www.instagram.com"].includes(URL.parse(value)?.hostname ?? ""),
);
const mediaUrl = (title: string, kind: "photo" | "reel") => z.string().max(2048)
  .refine((value) => mediaPathPattern.test(value) || https(title).safeParse(value).success)
  .meta({ title, "x-media-kind": kind });
const image = z.strictObject({ url: mediaUrl("Image URL", "photo"), alt: text("Alternative text") });
const reel = z.strictObject({
  url: mediaUrl("Reel URL", "reel"),
  caption: text("Reel caption").optional(),
  poster: image.meta({ title: "Reel cover photograph" }).optional(),
});
const images = (title: string, max = 20) => z.array(image).max(max).meta({ title });
const cta = text("Appointment button label", 80).optional();
const heading = text("Page title");
const look = z.strictObject({
  title: text("Look title"),
  description: copy("Description").optional(),
  photo: image.meta({ title: "Photo" }).optional(),
  reel: reel.meta({ title: "Reel" }).optional(),
  beforePhoto: image.meta({ title: "Before photo" }).optional(),
});
const includesMedia = (entry: z.output<typeof look>) => Boolean(entry.photo || entry.reel);

export const pageKey = z.enum(enquirySourcePages);
export type PageKey = z.output<typeof pageKey>;

export const pageLabels: Record<PageKey, string> = {
  home: "Home",
  "our-services": "Our Services",
  "bridal-groom": "Bridal & Groom",
  "our-artists": "Our Artists",
  gallery: "Our Work / Gallery",
  contact: "Contact Us",
};

export const pageSchemas = {
  home: z.strictObject({
    heading,
    heroIntro: copy("Hero introduction").optional(),
    heroImage: image.meta({ title: "Hero photograph" }).optional(),
    brandIntroduction: copy("Brand introduction").optional(),
    featuredServiceSlugs: z.array(serviceSlugSchema.meta({ title: "Service slug" })).max(12)
      .refine((slugs) => new Set(slugs).size === slugs.length).meta({ title: "Featured makeup experiences" }).optional(),
    bridalShowcase: images("Bridal showcase").optional(),
    reasons: z.array(z.strictObject({
      title: text("Reason title"), description: copy("Reason description"),
    })).max(12).meta({ title: "Why Makeup Lounge" }).optional(),
    instagramProfile: instagram("Instagram profile URL").optional(),
    instagramPreview: z.array(z.strictObject({
      postUrl: instagram("Instagram post URL"), photo: image.meta({ title: "Preview photograph" }),
    })).max(12).meta({ title: "Instagram preview" }).optional(),
    appointmentLabel: cta,
  }),
  "our-services": z.strictObject({ heading, introduction: copy("Introduction").optional(), appointmentLabel: cta }),
  "bridal-groom": z.strictObject({
    heading,
    bridalMakeup: copy("Bridal makeup").optional(),
    groomLooks: copy("Groom looks").optional(),
    portfolio: z.array(look.refine(includesMedia)).max(24).meta({ title: "Wedding portfolio" }).optional(),
    transformations: z.array(look.refine(includesMedia)).max(24).meta({ title: "Bridal transformations" }).optional(),
    appointmentLabel: cta,
  }),
  "our-artists": z.strictObject({
    heading,
    artists: z.array(z.strictObject({
      name: text("Artist name"),
      photo: image.meta({ title: "Artist photograph" }),
      expertise: copy("Expertise").optional(),
      specializations: z.array(text("Specialization")).max(20).meta({ title: "Specializations" }).optional(),
      introduction: copy("Professional introduction").optional(),
    })).max(40).meta({ title: "Artist profiles" }).optional(),
  }),
  gallery: z.strictObject({
    heading,
    items: z.array(look.extend({
      category: z.enum(["bridal", "party", "transformation", "groom"]).meta({ title: "Category" }),
    }).refine(includesMedia)).max(60).meta({ title: "Portfolio photos and reels" }).optional(),
  }),
  contact: z.strictObject({
    heading,
    brandAssociation: copy("Hair Rap by YOYO association").optional(),
    address: copy("Address and location").optional(),
    mapUrl: https("Map URL").optional(),
    phone: text("Contact phone", 40).optional(),
    email: z.email().max(254).meta({ title: "Contact email" }).optional(),
    websiteUrl: https("Website URL").optional(),
    appointmentLabel: cta,
  }),
} satisfies Record<PageKey, z.ZodObject>;

export const pageChange = z.discriminatedUnion("action", [
  z.strictObject({ action: z.enum(["save", "publish"]), version: z.int().min(0), content: z.record(z.string(), z.unknown()) }),
  z.strictObject({ action: z.literal("unpublish"), version: z.int().min(0) }),
]);
