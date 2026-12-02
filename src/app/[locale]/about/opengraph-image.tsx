import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { about } from "@/lib/about";
import { siteConfig } from "@/lib/site";
import { locales } from "@/lib/i18n/config";

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

// The /about share card (spec §10): name and role on the page's cream, the owner's photo on the right (12-02). Satori
// does not read WebP, so the card draws the JPEG copy (`about.photo.og`), read from `public/` when it is prerendered.
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = `${about.name}, ${about.role}`;

export default async function AboutOgImage() {
  const photo = await readFile(join(process.cwd(), "public", about.photo.og));
  const photoSrc = `data:image/jpeg;base64,${photo.toString("base64")}`;
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 96px",
        background: "#fff8e7",
        color: "#1c1917",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", width: 640 }}>
        <div style={{ fontSize: 92, fontWeight: 700, letterSpacing: -3 }}>
          {about.name}
        </div>
        <div
          style={{
            fontSize: 40,
            fontWeight: 500,
            marginTop: 20,
            color: "#57534e",
            lineHeight: 1.25,
          }}
        >
          {about.role}
        </div>
        <div style={{ fontSize: 28, marginTop: 40, color: "#6b6358" }}>
          {`${new URL(siteConfig.url).host}/about`}
        </div>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- Satori draws a plain img, next/image does not apply */}
      <img
        src={photoSrc}
        alt=""
        width={380}
        height={380}
        style={{ borderRadius: 32, objectFit: "cover" }}
      />
    </div>,
    size,
  );
}
