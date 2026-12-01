from __future__ import annotations

import csv
import json
import logging
import re
import sys
import time
from pathlib import Path
from urllib.parse import urljoin, urlparse, urldefrag

from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeoutError

# ------------------------------- CONFIG --------------------------------
START_URL = "https://www.startup.ch/startup-directory"
OUTPUT_DIR = Path("output")
HEADLESS = False                  # Visible browser lets you sign in manually.
DELAY_SECONDS = 2.0               # Be polite; increase if the site asks you to.
NAV_TIMEOUT_MS = 45_000
SAVE_PROFILE_HTML = True          # Also archive each visited profile as HTML.
MAX_DIRECTORY_PAGES = None        # None = follow all discovered pagination links.
# ------------------------------------------------------------------------

HOST = "www.startup.ch"
OUT_PROFILES = OUTPUT_DIR / "profiles_html"
CSV_PATH = OUTPUT_DIR / "companies.csv"
STATE_PATH = OUTPUT_DIR / "progress.json"

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
if SAVE_PROFILE_HTML:
    OUT_PROFILES.mkdir(parents=True, exist_ok=True)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(message)s",
    handlers=[
        logging.FileHandler(OUTPUT_DIR / "run.log", encoding="utf-8"),
        logging.StreamHandler(sys.stdout),
    ],
)
log = logging.getLogger("startup_ch")


def canonical(url: str) -> str:
    url, _ = urldefrag(url)
    p = urlparse(url)
    return f"https://{p.netloc.lower()}{p.path.rstrip('/') or '/'}" + (f"?{p.query}" if p.query else "")


def is_startup_host(url: str) -> bool:
    host = (urlparse(url).hostname or "").lower()
    return host == "startup.ch" or host.endswith(".startup.ch")


def is_access_gate(page) -> bool:
    try:
        text = page.locator("body").inner_text(timeout=5000).lower()
    except Exception:
        return False
    return (
        "limit of profile views reached" in text
        or "only registered users has access" in text
        or "please log in or register to continue" in text
    )


def page_links(page):
    return page.locator("a[href]").evaluate_all(
        """els => els.map(a => ({
            href: a.getAttribute('href'),
            text: (a.innerText || a.getAttribute('aria-label') || '').trim()
        }))"""
    )


def is_profile_url(url: str) -> bool:
    p = urlparse(url)
    if p.netloc.lower() != HOST or not p.path.startswith("/") or p.path == "/":
        return False
    path = p.path.strip("/")
    if path == "startup-directory" or path.startswith("startup-directory/"):
        return False
    # Startup profile pages use a single slug path, e.g. /dotted-space.
    if "/" in path:
        return False
    reserved = {
        "login", "register", "privacy", "terms", "about", "investors",
        "tools-for-startups", "newsletter", "contact", "search",
    }
    return path.lower() not in reserved and bool(re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9-]*", path))


def extract_profile_urls(page) -> list[str]:
    result = []
    for item in page_links(page):
        href = item.get("href")
        if not href:
            continue
        url = canonical(urljoin(page.url, href))
        if is_profile_url(url):
            result.append(url)
    return list(dict.fromkeys(result))


def extract_pagination_urls(page) -> list[str]:
    result = []
    for item in page_links(page):
        href = item.get("href")
        if not href:
            continue
        url = canonical(urljoin(page.url, href))
        p = urlparse(url)
        # Pagination links on the directory can be query-based or path-based.
        if p.netloc.lower() == HOST and (
            p.path.rstrip("/") == "/startup-directory"
            or p.path.startswith("/startup-directory/")
        ) and url != canonical(START_URL):
            result.append(url)
    return list(dict.fromkeys(result))


def get_company_name(page) -> str:
    for selector in ("h1", "main h1", "[itemprop='name']"):
        try:
            value = page.locator(selector).first.inner_text(timeout=2500).strip()
            if value:
                return re.sub(r"\s+", " ", value)
        except Exception:
            pass
    try:
        return page.title().split(" - startup.ch")[0].split("|")[0].strip()
    except Exception:
        return ""


SOCIAL_HOSTS = {
    "linkedin.com", "www.linkedin.com", "facebook.com", "www.facebook.com",
    "instagram.com", "www.instagram.com", "twitter.com", "x.com",
    "youtube.com", "www.youtube.com", "youtu.be", "tiktok.com",
    "crunchbase.com", "www.crunchbase.com", "startup.ch", "www.startup.ch",
}


def normalize_external_url(href: str, base: str) -> str | None:
    if not href:
        return None
    url = urljoin(base, href.strip())
    p = urlparse(url)
    if p.scheme not in ("http", "https") or not p.hostname:
        return None
    host = p.hostname.lower()
    if host in SOCIAL_HOSTS or any(host.endswith("." + h) for h in SOCIAL_HOSTS):
        return None
    if is_startup_host(url):
        return None
    return url


def extract_website(page) -> str:
    # startup.ch profiles put the company site in <p class="startup-webpage-link">Website: <a ...></p>. The label sits on
    # the <p>, not the <a>, so the scoring below never sees it and would fall back to the first external link
    # (a venturekick.ch news link on most profiles). Use the box first.
    try:
        box = page.locator("p.startup-webpage-link a[href]").first
        if box.count():
            url = normalize_external_url(box.get_attribute("href", timeout=2500) or "", page.url)
            if url:
                return url
    except Exception:
        pass
    # Otherwise prefer anchors whose visible label/metadata suggests the company's own website.
    anchors = page.locator("a[href]").evaluate_all(
        """els => els.map(a => ({
            href: a.href,
            text: (a.innerText || '').trim(),
            aria: a.getAttribute('aria-label') || '',
            title: a.getAttribute('title') || '',
            cls: typeof a.className === 'string' ? a.className : ''
        }))"""
    )
    candidates = []
    for a in anchors:
        url = normalize_external_url(a.get("href", ""), page.url)
        if not url:
            continue
        hint = " ".join([a.get("text", ""), a.get("aria", ""), a.get("title", ""), a.get("cls", "")]).lower()
        score = 0
        if any(word in hint for word in ("website", "webseite", "homepage", "visit website", "company site")):
            score += 10
        if a.get("text", "").strip().lower() in ("website", "web", "visit website", "homepage"):
            score += 5
        # Avoid mailto/social and common platform links; external links are otherwise candidates.
        candidates.append((score, url))

    if not candidates:
        return ""

    # Highest explicit website hint first; otherwise first external non-social HTTP link.
    candidates.sort(key=lambda x: x[0], reverse=True)
    return candidates[0][1]


def save_html(page, file_path: Path):
    html = page.content()
    file_path.write_text(html, encoding="utf-8")


def load_state():
    if STATE_PATH.exists():
        try:
            return json.loads(STATE_PATH.read_text(encoding="utf-8"))
        except Exception:
            log.warning("progress.json unreadable; starting a new state.")
    return {"directory_pages_seen": [], "profile_urls": [], "processed_profiles": []}


def save_state(state):
    STATE_PATH.write_text(json.dumps(state, indent=2, ensure_ascii=False), encoding="utf-8")


def write_csv(records: dict[str, dict]):
    fields = ["company_name", "website_url", "profile_url", "status", "html_file"]
    with CSV_PATH.open("w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        for row in records.values():
            writer.writerow({k: row.get(k, "") for k in fields})


def safe_goto(page, url: str) -> bool:
    try:
        page.goto(url, wait_until="domcontentloaded", timeout=NAV_TIMEOUT_MS)
        try:
            page.wait_for_load_state("networkidle", timeout=7000)
        except PlaywrightTimeoutError:
            pass
        page.wait_for_timeout(700)
        return True
    except Exception as exc:
        log.warning("Could not open %s: %s", url, exc)
        return False


def main():
    state = load_state()
    directory_seen = set(state.get("directory_pages_seen", []))
    profile_urls = list(state.get("profile_urls", []))
    processed = set(state.get("processed_profiles", []))

    records: dict[str, dict] = {}
    if CSV_PATH.exists():
        with CSV_PATH.open("r", encoding="utf-8-sig", newline="") as f:
            for row in csv.DictReader(f):
                records[row["profile_url"]] = row

    with sync_playwright() as p:
        context = p.chromium.launch_persistent_context(
            user_data_dir=str(OUTPUT_DIR / "browser_session"),
            headless=HEADLESS,
            viewport={"width": 1440, "height": 1000},
            locale="en-US",
        )
        page = context.pages[0] if context.pages else context.new_page()
        page.set_default_timeout(15_000)

        if not safe_goto(page, START_URL):
            context.close()
            raise SystemExit("Could not open the Startup.ch directory.")

        print("\n1) If required, sign in to Startup.ch in the Chromium window.")
        print("2) Make sure the startup directory is visible.")
        input("3) Press ENTER here to start collecting directory pages and company profiles... ")

        # Collect directory pages and all profile links found on them.
        queue = [canonical(START_URL)]
        queued = set(queue)
        dir_count = 0

        while queue:
            directory_url = queue.pop(0)
            if directory_url in directory_seen:
                continue
            if MAX_DIRECTORY_PAGES is not None and dir_count >= MAX_DIRECTORY_PAGES:
                log.warning("Reached MAX_DIRECTORY_PAGES safety cap.")
                break

            log.info("Directory page %d: %s", dir_count + 1, directory_url)
            if not safe_goto(page, directory_url):
                continue
            if is_access_gate(page):
                log.error("Startup.ch profile-view/access gate detected. No bypass attempted.")
                break

            dir_count += 1
            directory_seen.add(directory_url)

            for profile_url in extract_profile_urls(page):
                if profile_url not in profile_urls:
                    profile_urls.append(profile_url)

            for next_url in extract_pagination_urls(page):
                if next_url not in queued and next_url not in directory_seen:
                    queue.append(next_url)
                    queued.add(next_url)

            state.update({
                "directory_pages_seen": sorted(directory_seen),
                "profile_urls": profile_urls,
                "processed_profiles": sorted(processed),
            })
            save_state(state)
            log.info("Discovered %d unique profile URLs so far.", len(profile_urls))
            time.sleep(DELAY_SECONDS)

        log.info("Directory discovery ended: %d directory pages, %d profiles.",
                 len(directory_seen), len(profile_urls))

        # Visit each individual company page and extract name + website.
        for n, profile_url in enumerate(profile_urls, start=1):
            existing = records.get(profile_url, {})
            if profile_url in processed and existing.get("status") == "ok":
                continue

            log.info("Profile %d/%d: %s", n, len(profile_urls), profile_url)
            if not safe_goto(page, profile_url):
                records[profile_url] = {
                    "company_name": "", "website_url": "", "profile_url": profile_url,
                    "status": "navigation_failed", "html_file": "",
                }
                continue

            if is_access_gate(page):
                log.error("Profile-view limit reached at %s; stopping.", profile_url)
                records[profile_url] = {
                    "company_name": "", "website_url": "", "profile_url": profile_url,
                    "status": "access_limited", "html_file": "",
                }
                write_csv(records)
                break

            company_name = get_company_name(page)
            website_url = extract_website(page)
            html_file = ""
            if SAVE_PROFILE_HTML:
                slug = urlparse(profile_url).path.strip("/").replace("/", "_")
                target = OUT_PROFILES / f"{slug or 'company'}.html"
                try:
                    save_html(page, target)
                    html_file = str(target)
                except Exception as exc:
                    log.warning("HTML snapshot failed for %s: %s", profile_url, exc)

            status = "ok" if company_name or website_url else "no_company_data_found"
            records[profile_url] = {
                "company_name": company_name,
                "website_url": website_url,
                "profile_url": profile_url,
                "status": status,
                "html_file": html_file,
            }
            processed.add(profile_url)

            state.update({
                "directory_pages_seen": sorted(directory_seen),
                "profile_urls": profile_urls,
                "processed_profiles": sorted(processed),
            })
            save_state(state)
            write_csv(records)
            log.info("Extracted: %s | %s", company_name or "(no name)", website_url or "(no website)")
            time.sleep(DELAY_SECONDS)

        write_csv(records)
        state.update({
            "directory_pages_seen": sorted(directory_seen),
            "profile_urls": profile_urls,
            "processed_profiles": sorted(processed),
            "updated_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        })
        save_state(state)
        context.close()

    print("\nDONE")
    print(f"Directory pages visited: {len(directory_seen)}")
    print(f"Company profile URLs found: {len(profile_urls)}")
    print(f"Profiles processed: {len(processed)}")
    print(f"CSV results: {CSV_PATH.resolve()}")
    if SAVE_PROFILE_HTML:
        print(f"HTML snapshots: {OUT_PROFILES.resolve()}")
    print("Review status column for access_limited / navigation_failed / no_company_data_found.")


if __name__ == "__main__":
    main()
