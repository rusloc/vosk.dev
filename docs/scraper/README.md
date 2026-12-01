# Startup.ch company website extractor

This version does exactly this:
- Starts at https://www.startup.ch/startup-directory
- Follows directory pagination links it can see
- Collects individual company profile URLs (e.g. /dotted-space)
- Visits each profile
- Extracts the company name and its external company website (e.g. https://renuevo.tech/)
- Writes `output/companies.csv`
- Optionally saves each visited profile as HTML in `output/profiles_html/`

## Windows quick start

Install Python 3.10+.

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
playwright install chromium
python extract_startup_ch.py
```

A Chromium window opens. Sign in manually if required, then return to the terminal and press Enter. The browser session is persisted under `output/browser_session`.

## Output CSV

Columns:
- `company_name`
- `website_url`
- `profile_url`
- `status`
- `html_file`

`status=ok` means the page was visited and the name or website was found. Empty website means no qualifying external website link was found on that profile; inspect that profile manually if needed.

## Resume

Run the same command again. The script reads `output/progress.json` and skips profiles already processed successfully. Keep the `output` folder between runs.

## Access restrictions and scope

Startup.ch may limit profile views to logged-in/registered users. The script does not bypass login, view limits, CAPTCHA, or other access controls. If it detects a gate, it stops and records the blocked profile. Sign in through the visible browser and comply with site terms. Directory pagination discovery is based on links exposed to the signed-in session; if the site uses an infinite-scroll or API-based listing that does not expose all links in the page DOM, the script may need adjustment.
