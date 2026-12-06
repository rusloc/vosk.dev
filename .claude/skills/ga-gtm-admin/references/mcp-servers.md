# GA and GTM MCP servers: tool map, setup, auth

Tool names are what to expect, not a guarantee - look at the tools actually connected in this session and read their schemas before relying on a name.

## Google Analytics MCP (official, `googleanalytics/google-analytics-mcp`)

Local server, usually registered as `analytics-mcp` (`pipx run analytics-mcp`).
It wraps the Admin API (read side) and the Data API.

| Tool                                                                                          | Use                                                                                                                    |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `get_account_summaries`                                                                       | Accounts and properties the user can see. Start here to resolve a property ID.                                         |
| `get_property_details`                                                                        | Time zone, currency, industry, create time for one property.                                                           |
| `get_custom_dimensions_and_metrics`                                                           | What is already registered - check before proposing new ones.                                                          |
| `list_google_ads_links`                                                                       | Ads links on a property.                                                                                               |
| `list_property_annotations` / `create_property_annotation`                                    | Annotations. Create works only if the server was started with `--allow-write` and the credential has `analytics.edit`. |
| `run_report`, `run_realtime_report`, `run_funnel_report` (sometimes `run_conversions_report`) | Data API reports. Realtime is how you verify a new event arrived.                                                      |

**It is read-only for configuration.** It cannot create or change properties,
streams, custom definitions or key events. For those, use the Admin API (`ga4-admin-api.md`),
or a third-party GA MCP server if one with write tools is connected. Say this
plainly to the user rather than implying the MCP did the write.

Google also documents a remote Data API MCP endpoint
(`https://analyticsdata.googleapis.com/mcp/v1`). It is reporting only.

## Google Tag Manager MCP (Stape, `stape-io/google-tag-manager-mcp-server`)

There is no official Google GTM MCP server; Stape's is the widely used one.
Remote endpoint `https://gtm-mcp.stape.ai/mcp`, normally bridged with
`npx -y mcp-remote <url>` and Google OAuth in the browser. Full read/write.

One tool per GTM resource, each taking an `action` argument (typically `list`,
`get`, `create`, `update`, `remove`, plus resource-specific ones) and the ids of
the parent resources:

- Structure: `gtm_account`, `gtm_container`, `gtm_workspace`, `gtm_environment`, `gtm_user_permission`
- Tagging: `gtm_tag`, `gtm_trigger`, `gtm_variable`, `gtm_built_in_variable`, `gtm_folder`, `gtm_template`, `gtm_gtag_config`
- Release: `gtm_version`, `gtm_version_header`
- Server-side containers: `gtm_client`, `gtm_transformation`, `gtm_zone`
- Helpers: `gtm_auth_status`, `gtm_guide`, `gtag_destination`

If `gtm_guide` exists, call it once at the start - it describes the server's own
conventions and beats anything written here. If auth looks stale (permission
errors on resources the user can open in the UI), the cached session under
`~/.mcp-auth` is the usual cause; ask the user to clear it and reconnect.

Other GTM servers (`gtm-mcp`, `mcp-for-gtm`, ...) expose flat names such as
`get_containers` / `create_tag`. The concepts in `SKILL.md` are the same because they
all wrap Tag Manager API v2.

## Neither server connected

Don't guess at IDs or pretend. Tell the user which server is missing and give the
setup line:

```bash
# Google Analytics (needs Admin API + Data API enabled in a Google Cloud project)
claude mcp add analytics-mcp --scope project \
  -e GOOGLE_APPLICATION_CREDENTIALS=/path/to/credentials.json \
  -e GOOGLE_PROJECT_ID=your-gcp-project -- pipx run analytics-mcp

# Google Tag Manager (Stape, OAuth in browser on first use)
claude mcp add gtm-mcp-server --scope project -- npx -y mcp-remote https://gtm-mcp.stape.ai/mcp
```

You can still produce a complete, reviewable change plan without a connection.
