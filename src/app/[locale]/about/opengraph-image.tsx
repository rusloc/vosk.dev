import { ImageResponse } from "next/og";
import { about } from "@/lib/about";
import { siteConfig } from "@/lib/site";
import { locales } from "@/lib/i18n/config";

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

// The /about share card (spec §10): name and role on the page's cream. The spec wants the photo cropped in; until the
// owner supplies it the right side is the same monogram tile as the page's stand-in photo (MOCK, see the gaps file).
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = `${about.name}, ${about.role}`;

export default function AboutOgImage() {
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
      <div
        style={{
          width: 380,
          height: 380,
          borderRadius: 32,
          background: "#f1e6cd",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            width: 240,
            height: 240,
            borderRadius: 120,
            background: "#1c1917",
            color: "#fff8e7",
            fontSize: 108,
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          KV
        </div>
      </div>
    </div>,
    size,
  );
}
