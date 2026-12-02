import type { Metadata } from "next";
import { Container } from "@/components/container";
import { PageHeader } from "@/components/page-header";
import { PrivacyBody } from "@/components/privacy/privacy-body";
import { buildMetadata } from "@/lib/metadata";
import { resolveLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const l = resolveLocale(locale);
  const t = getDictionary(l).privacy;
  // A legal page, not a search target: linked from the consent card and the ad landing pages (on the site pages those
  // links open the `#privacy` pop-up instead), kept out of the index and the sitemap.
  return buildMetadata({
    title: t.title,
    description: t.metaDescription,
    path: "/privacy",
    locale: l,
    robots: { index: false, follow: true },
  });
}

/**
 * The privacy page (owner, 12-01). Since 12-02 (round 4) the site pages show the same text in a pop-up
 * (`components/privacy/`); this page stays as the no-JS fallback and for the /lp/* pages and the Ads account. The text
 * itself is `PrivacyBody`, shared with the pop-up.
 */
export default async function PrivacyPage({ params }: Props) {
  const { locale } = await params;
  const t = getDictionary(resolveLocale(locale)).privacy;

  return (
    <Container className="py-10 sm:py-12">
      <PageHeader title={t.title}>{t.lede}</PageHeader>
      <PrivacyBody t={t} />
    </Container>
  );
}
