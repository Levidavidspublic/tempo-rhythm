import type { Metadata } from "next";
import { SHARE_PICTURE_PATH } from "./share-picture";

const SITE_ORIGIN = "https://tempoflow.dev";

export const sharePicture = {
  url: `${SITE_ORIGIN}${SHARE_PICTURE_PATH}`,
  type: "image/png",
  width: 512,
  height: 512,
  alt: "Tempo Flow",
};

/** Title, description, address and share picture of one public page. */
export function publicPageMetadata({
  title,
  description,
  path,
}: {
  title: string;
  description: string;
  path: `/${string}`;
}): Metadata {
  const url = `${SITE_ORIGIN}${path}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, images: [sharePicture] },
    twitter: { card: "summary", title, description, images: [sharePicture] },
  };
}
