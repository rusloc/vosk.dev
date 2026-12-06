# GA4 property administration (Admin API)

```
Account
└── Property (numeric id, e.g. 123456789)
    ├── Data streams (web → measurement ID G-..., iOS, Android)
    ├── Custom dimensions / custom metrics
    ├── Key events (formerly conversions)
    ├── Data retention, Google Ads links, Measurement Protocol secrets
    └── Access bindings (users and roles)
```

The property id (numeric) and the measurement id (`G-...`) are different things;
APIs want `properties/<numeric id>`. Read with the MCP tools. Write with the
Admin API, since the official MCP cannot:

```bash
BASE=https://analyticsadmin.googleapis.com/v1beta
AUTH=(-H "Authorization: Bearer $(gcloud auth application-default print-access-token)"
      -H "x-goog-user-project: $GOOGLE_PROJECT_ID" -H "Content-Type: application/json")
curl -sS "${AUTH[@]}" "$BASE/properties/123456789/keyEvents"        # read first
```

The credential needs the `https://www.googleapis.com/auth/analytics.edit` scope
(`gcloud auth application-default login --scopes=...analytics.edit,...cloud-platform`)
and the Editor role on the property. If the token is read-only you get 403 -
report that instead of retrying.

| Task                     | Call                                                                                                                                                                          |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Create property          | `POST /properties` `{"parent":"accounts/<id>","displayName":"...","timeZone":"Europe/Moscow","currencyCode":"EUR","industryCategory":"TECHNOLOGY"}`                           |
| Create web stream        | `POST /properties/<id>/dataStreams` `{"type":"WEB_DATA_STREAM","displayName":"...","webStreamData":{"defaultUri":"https://example.com"}}` → response has `measurementId`      |
| Custom dimension         | `POST /properties/<id>/customDimensions` `{"parameterName":"form_id","displayName":"Form ID","scope":"EVENT"}` (scope `USER` for user properties, `ITEM` for ecommerce items) |
| Custom metric            | `POST /properties/<id>/customMetrics` `{"parameterName":"...","displayName":"...","measurementUnit":"STANDARD","scope":"EVENT"}`                                              |
| Key event                | `POST /properties/<id>/keyEvents` `{"eventName":"generate_lead","countingMethod":"ONCE_PER_EVENT"}` (`ONCE_PER_SESSION` for lead-type goals where repeats inflate counts)     |
| Retention                | `PATCH /properties/<id>/dataRetentionSettings?updateMask=eventDataRetention` `{"eventDataRetention":"FOURTEEN_MONTHS"}`                                                       |
| Rename / change property | `PATCH /properties/<id>?updateMask=displayName`                                                                                                                               |
| Retire a dimension       | `POST /properties/<id>/customDimensions/<cd>:archive` (they can't be deleted, and `parameterName` and `scope` can't be edited)                                                |

Things to tell the user before they bite:

- New properties default to **2 months** of event retention; most people want 14.
- Time zone and currency changes are not retroactive, so get them right at creation.
- Standard properties cap at 50 event-scoped and 25 user-scoped custom dimensions,
  50 custom metrics and 30 key events. Don't register high-cardinality values
  (ids, full URLs, timestamps) as dimensions - they collapse into `(other)`.
- `DELETE /properties/<id>` moves the property to trash for 35 days, then it is gone
  with its data. Needs the user to name the property explicitly.
- User access lives under `accessBindings` (v1alpha, `analytics.manage.users`
  scope). Treat any grant or removal like a publish: explicit yes, exact email and role.
- Limits and enum names shift over time. On a 400, read the error body and check
  the Admin API reference rather than guessing variations.
