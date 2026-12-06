import { Fragment } from "react";
import type { Metadata } from "next";
import { Container } from "@/components/container";
import { HERO_BARS_SELECTOR, HomeBackdrop } from "@/components/home-backdrop";
import { NodeChain } from "@/components/node-chain";
import { HeroButton } from "@/components/hero-button";
import { JsonLd } from "@/components/json-ld";
import { homeGraph } from "@/lib/structured-data";
import { homeChain } from "@/lib/home-chain";
import { ga } from "@/lib/analytics";
import { buildMetadata } from "@/lib/metadata";
import { localizedPath, resolveLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const l = resolveLocale(locale);
  return buildMetadata({ path: "/", locale: l });
}

/**
 * The landing page is the hero and nothing else, and it fits the screen without scrolling (owner, 11-19; CLAUDE.md
 * "Landing page"). Case studies, prices, posts and contact live on their own pages.
 */
export default async function Home({ params }: Props) {
  const { locale } = await params;
  const l = resolveLocale(locale);
  const dict = getDictionary(l);
  const t = dict.home;
  const ledeLines = typeof t.lede === "string" ? [t.lede] : t.lede;

  return (
    <>
      <JsonLd data={homeGraph()} />
      <HomeBackdrop />
      {/* Fills the space below the nav and centres the hero in it: no scroll at 1280×720 and on phones. From 1024 px
          the "What I build" node chain sits right of the text (owner's design 12-06); below that the hero is the text
          alone, so phones still fit.
          From 1024 px the hero's left inset is the nav's own (padding % = of the page width: max(24px, 50% − 488px)),
          so the text keeps the logo's edge, and its right inset is the nav's less 52 px (never under 24 px): the
          chart steps 52 px past the nav's right edge and the text column grows from 528 to 580 px (owner, 12-06:
          "+10%" to the text block). The closed chart's text still ends inside the nav's edge.
          Phones get 12 px of hero padding and a 32 px gap above the buttons (from 640 px: 40 and 40): the four-line lede
          runs 9 rows at 360×740 and scrolled 22 px with 24 + 40 (12-06). The hero centres its content, so taller
          phones show no difference. */}
      <Container className="home-hero flex flex-1 items-center py-3 sm:py-10 lg:max-w-none lg:pr-[max(24px,calc(50%_-_540px))] lg:pl-[max(24px,calc(50%_-_488px))]">
        <div className="grid w-full items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
          {/* From 1024 px the text sizes follow the column (cqi): today's sizes at 528 px, +10% at 580 px, never less
              than today's (a 1024 px window gives 513 px). Text and column scale together, so the topic line stays
              one line and the headline keeps its three lines. Line-heights are unitless, so they scale too. Tablets
              take the +10% sizes outright; phones keep theirs ("understanding" would not fit a 328 px column). */}
          <div className="max-w-3xl lg:@container">
            {/* The H1 carries the topic words (SEO spec T-03, 11-18); the headline, brand voice that names nothing
              searchable, is the line under it, styled as before. */}
            <h1 className="text-muted-foreground text-sm font-semibold tracking-[0.14em] uppercase md:text-[15.4px] lg:text-[length:max(14px,2.655cqi)]">
              {t.h1}
            </h1>
            {/* Balanced wrap from 768 px: a tablet's 720 px column would otherwise leave "data." alone on the third
                line. Phones keep the plain wrap they had. */}
            <p className="mt-4 text-5xl font-semibold tracking-tight sm:text-6xl md:text-[66px] md:text-balance lg:text-[length:max(60px,11.379cqi)]">
              {t.headline.lead}
              <span className="text-primary italic">{t.headline.em1}</span>
              {t.headline.mid}
              <span className="text-primary italic">{t.headline.em2}</span>
              {t.headline.tail}
            </p>

            {/* One paragraph, one line per bunch from 640 px (owner, 12-06). Phones run the bunches on as one
                paragraph: every bunch wraps in their 328-358 px column anyway, and as blocks the lede runs 22 px past
                360×740. The space between the spans keeps a sentence-spaced run for screen readers, copy and
                snippets; a block span collapses it on screen. `text-pretty`: a wrapped bunch keeps no lone word. */}
            <p className="text-muted-foreground mt-6 max-w-2xl text-lg text-pretty md:text-[19.8px] lg:text-[length:max(18px,3.414cqi)]">
              {ledeLines.map((line, i) => (
                <Fragment key={line}>
                  {i > 0 && " "}
                  <span className="sm:block">{line}</span>
                </Fragment>
              ))}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4 sm:mt-10">
              <HeroButton
                href={localizedPath(l, "/work")}
                label={t.cta}
                ga={ga("cta_click", undefined, "work")}
              />
              <HeroButton
                href={localizedPath(l, "/services")}
                label={t.ctaSecondary}
                ga={ga("cta_click", undefined, "services")}
              />
            </div>
          </div>
          <NodeChain
            label={homeChain.label}
            items={homeChain.items.map((it) => ({
              ...it,
              href: localizedPath(l, it.href),
            }))}
            barsSelector={HERO_BARS_SELECTOR}
          />
        </div>
      </Container>
    </>
  );
}
