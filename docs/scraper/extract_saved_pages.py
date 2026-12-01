"""Extract company data from startup.ch profile pages saved in a browser ("save as complete").

Usage:  py -I extract_saved_pages.py "C:\\Users\\vosk\\Downloads\\ch-startup"  [out.csv]

Reads every *.htm / *.html file directly in the folder (not the *_files subfolders), stdlib only, as text.
- name:        the profile's <h1> (falls back to og:title, then the <title> before " - startup.ch")
- website:     the link inside <p class="startup-webpage-link"> ("Website:" box)
- profile:     https://www.startup.ch/<slug>, the slug taken from the canonical link. A browser "save as" rewrites the
               canonical to a local file such as "..._files/inkocell-therapeutics_RBmu.htm", so the suffix is stripped.
- tagline:     <h5 class="startup-short-descript"> (first one)
- description: <p class="profile-description"> (full text; the meta description is truncated)
- city:        <p class="headquarters"> ("Headquarter:")
- founded:     <p class="foundation-date">
- technology / page_sectors: the "Technology:" and "Sectors:" pill lists (<li class="sector-pill">)
- funding:     rows of the table in <div class="founding-table">: AMOUNT CHF | DATE | TYPE | LINK.
               Amounts use the Swiss separator (150'000); "Undisclosed" or empty means no amount.
"""

from __future__ import annotations

import csv
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlparse

BASE = "https://www.startup.ch/"


class ProfileParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.h1 = ""
        self.og_title = ""
        self.title = ""
        self.canonical = ""
        self.website = ""
        self.tagline = ""
        self.description = ""
        self.city = ""
        self.founded = ""
        self.pill_groups: dict[str, list[str]] = {}
        self.funding: list[list[str]] = []  # [amount, date, type, link]
        self._cap: str | None = None  # which text field is being captured
        self._tagline_done = False
        self._in_web_p = False
        self._sectors_label = ""
        self._in_sectors = False
        self._in_sectors_p = False
        self._in_pill = False
        self._in_funding = False
        self._row: list[str] | None = None
        self._in_td = False
        self.linkedin: list[str] = []  # every linkedin.com/company|in link on the page, in order
        self.mailto: list[str] = []
        self.visible_text: list[str] = []
        self._skip = 0  # inside <script>/<style>

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v or "") for k, v in attrs}
        cls = a.get("class", "").split()
        if tag in ("script", "style"):
            self._skip += 1
        if tag == "a":
            href = a.get("href", "").strip()
            if re.search(r"linkedin\.com/(company|in)/", href, re.I):
                self.linkedin.append(href)
            elif href.lower().startswith("mailto:"):
                self.mailto.append(href[7:])
        if tag == "h1" and not self.h1:
            self._cap = "h1"
        elif tag == "title":
            self._cap = "title"
        elif tag == "meta" and a.get("property") == "og:title":
            self.og_title = a.get("content", "").strip()
        elif tag == "link" and a.get("rel", "").lower() == "canonical":
            self.canonical = a.get("href", "")
        elif tag == "h5" and "startup-short-descript" in cls and not self._tagline_done:
            self._cap = "tagline"
        elif tag == "p" and "profile-description" in cls and not self.description:
            self._cap = "description"
        elif tag == "p" and "headquarters" in cls and not self.city:
            self._cap = "city"
        elif tag == "p" and "foundation-date" in cls and not self.founded:
            self._cap = "founded"
        elif tag == "p" and "startup-webpage-link" in cls:
            self._in_web_p = True
        elif tag == "a" and self._in_web_p and not self.website:
            self.website = a.get("href", "").strip()
        elif tag == "div" and "sectors" in cls:
            self._in_sectors, self._sectors_label = True, ""
        elif tag == "p" and self._in_sectors:
            self._in_sectors_p = True
        elif tag == "li" and "sector-pill" in cls and self._in_sectors:
            self._in_pill = True
            self.pill_groups.setdefault(self._sectors_label, []).append("")
        elif tag == "div" and "founding-table" in cls:
            self._in_funding = True
        elif tag == "tr" and self._in_funding:
            self._row = []
        elif tag == "td" and self._row is not None:
            self._row.append("")
            self._in_td = True
        elif tag == "a" and self._in_td and self._row is not None and len(self._row) == 4:
            self._row[3] = a.get("href", "").strip()

    def handle_endtag(self, tag):
        if tag in ("script", "style") and self._skip:
            self._skip -= 1
        if tag in ("h1", "title", "h5", "p") and self._cap:
            if self._cap == "tagline":
                self._tagline_done = True
            self._cap = None
        if tag == "p":
            self._in_web_p = False
            if self._in_sectors_p:
                self._in_sectors_p = False
        elif tag == "li":
            self._in_pill = False
        elif tag == "ul" and self._in_sectors:
            self._in_sectors = False
        elif tag == "td":
            self._in_td = False
        elif tag == "tr" and self._row is not None:
            if self._row:
                self.funding.append([clean(c) for c in self._row])
            self._row = None
        elif tag == "table" and self._in_funding:
            self._in_funding = False

    def handle_data(self, data):
        if not self._skip:
            self.visible_text.append(data)
        if self._cap == "h1":
            self.h1 += data
        elif self._cap == "title":
            self.title += data
        elif self._cap == "tagline":
            self.tagline += data
        elif self._cap == "description":
            self.description += data
        elif self._cap == "city":
            self.city += data
        elif self._cap == "founded":
            self.founded += data
        if self._in_sectors_p:
            self._sectors_label += data.strip().rstrip(":")
        elif self._in_pill:
            group = self.pill_groups[self._sectors_label]
            group[-1] += data
        elif self._in_td and self._row is not None and len(self._row) <= 3:
            self._row[-1] += data


def clean(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def profile_url(canonical: str) -> str:
    if not canonical:
        return ""
    u = urlparse(unquote(canonical))
    path = u.path
    if u.hostname and "startup.ch" in u.hostname:
        # some profiles have no slug: the canonical is index.cfm?page=137888&profil_id=NNNNN, kept whole
        return BASE + path.strip("/") + (f"?{u.query}" if u.query else "")
    stem = Path(path).name.rsplit(".", 1)[0]  # "inkocell-therapeutics_RBmu"
    # drop the save tool's 4-char suffix (may hold "-" or "_": "_RJn-", "_zG_a", "__kWv"), then its
    # collision counter ("rhonexum_002" when "rhonexum.htm" was already saved; the _files folder holds both)
    slug = re.sub(r"_[A-Za-z0-9_-]{4}$", "", stem)
    slug = re.sub(r"_\d{3}$", "", slug)
    return BASE + slug if slug else ""


def parse_amount(text: str) -> int | None:
    """150'000 -> 150000; "Undisclosed", "n/a" or empty -> None."""
    digits = re.sub(r"['’`\s,.]", "", text)
    return int(digits) if digits.isdigit() else None


def strip_label(text: str, label: str) -> str:
    text = clean(text)
    return clean(text[len(label):]) if text.lower().startswith(label.lower()) else text


def comment_fields(text: str, name: str) -> dict:
    """The raw <!-- --> fields between the report anchor and the <h1>. Verified on all 84 pages (29 comments each):
    0 flag, 1 logo, 2 first name, 3 last name, 4 street, 5 postcode, 6 city, 7 + 8 company name, 9 website,
    13 id, 14 + 15 UID (CHE-...), 16 date. Anchored on the company name pair, not on line offsets."""
    i = text.find("fgBerichtAnker")
    j = text.find("<h1", i)
    if i < 0 or j < 0:
        return {}
    cs = [clean(c) for c in re.findall(r"<!--(.*?)-->", text[i:j], re.S)]
    k = next((n for n in range(5, len(cs) - 9) if cs[n] == name and cs[n + 1] == name), None)
    if k is None:
        return {}
    uids = [u for u in (cs[k + 7], cs[k + 8]) if re.fullmatch(r"CHE-\d{3}\.\d{3}\.\d{3}", u)]
    return {
        "contact_first": cs[k - 5], "contact_last": cs[k - 4], "street": cs[k - 3],
        "postcode": cs[k - 2], "reg_city": cs[k - 1],
        "uid": uids[0] if uids else "",
        "uid_alt": uids[1] if len(uids) > 1 and uids[1] != uids[0] else "",
    }


def linkedin_norm(href: str) -> tuple[str, str]:
    """-> ("company"|"in", canonical https://www.linkedin.com/<kind>/<id>/)."""
    m = re.search(r"linkedin\.com/(company|in)/([^/?#\s]+)", unquote(href), re.I)
    return (m.group(1).lower(), f"https://www.linkedin.com/{m.group(1).lower()}/{m.group(2)}/") if m else ("", "")


EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}")


def extract(file: Path) -> dict:
    p = ProfileParser()
    text = file.read_text(encoding="utf-8", errors="replace")
    p.feed(text)
    name = clean(p.h1) or p.og_title or clean(p.title).split(" - startup.ch")[0]
    li_company, li_person = [], []
    for href in p.linkedin:
        kind, url = linkedin_norm(href)
        if not url or "/company/venturelab/" in url.lower():  # the site's own footer link
            continue
        bucket = li_company if kind == "company" else li_person
        if url not in bucket:
            bucket.append(url)
    emails = sorted(set(p.mailto) | set(EMAIL_RE.findall(" ".join(p.visible_text))))
    funding = [
        {"amount_text": r[0], "amount": parse_amount(r[0]), "date": r[1] if len(r) > 1 else "",
         "type": r[2] if len(r) > 2 else "", "link": r[3] if len(r) > 3 else ""}
        for r in p.funding
    ]
    return {
        "company_name": name,
        "website_url": p.website,
        "website_host": (urlparse(p.website).hostname or "") if p.website else "",
        "profile_url": profile_url(p.canonical),
        "tagline": clean(p.tagline),
        "description": clean(p.description),
        "city": strip_label(p.city, "Headquarter:"),
        "founded": strip_label(p.founded, "Foundation Date:"),
        "technology": [clean(x) for x in p.pill_groups.get("Technology", [])],
        "page_sectors": [clean(x) for x in p.pill_groups.get("Sectors", [])],
        "funding": funding,
        "company_linkedin": li_company,
        "person_linkedin": li_person,
        "emails": emails,
        **comment_fields(text, name),
        "file": file.name,
    }


def main() -> None:
    folder = Path(sys.argv[1])
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else folder / "companies.csv"
    rows, seen = [], set()
    for f in sorted(folder.iterdir()):
        if f.suffix.lower() not in (".htm", ".html"):
            continue
        r = extract(f)
        key = r["profile_url"] or r["company_name"].lower()
        if key in seen:  # the same profile saved twice
            continue
        seen.add(key)
        rows.append({k: v for k, v in r.items() if k in ("company_name", "website_url", "website_host",
                                                          "profile_url", "city", "file")})
    with out.open("w", newline="", encoding="utf-8-sig") as fh:
        w = csv.DictWriter(fh, fieldnames=list(rows[0]) if rows else ["company_name"])
        w.writeheader()
        w.writerows(rows)
    for r in rows:
        print(f"{r['company_name']} | {r['website_host'] or '-'} | {r['profile_url'] or '-'}")
    print(f"{len(rows)} page(s) -> {out}")


if __name__ == "__main__":
    main()
