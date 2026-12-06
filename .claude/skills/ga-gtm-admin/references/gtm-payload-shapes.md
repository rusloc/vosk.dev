# Tag Manager API payload shapes

Tag Manager API payload shapes, for servers that take raw objects:

```json
{
  "name": "CE - generate_lead",
  "type": "customEvent",
  "customEventFilter": [
    {
      "type": "equals",
      "parameter": [
        { "type": "template", "key": "arg0", "value": "{{_event}}" },
        { "type": "template", "key": "arg1", "value": "generate_lead" }
      ]
    }
  ]
}
```

```json
{
  "name": "DLV - form_id",
  "type": "v",
  "parameter": [
    { "type": "integer", "key": "dataLayerVersion", "value": "2" },
    { "type": "template", "key": "name", "value": "form_id" }
  ]
}
```

```json
{
  "name": "GA4 - Event - generate_lead",
  "type": "gaawe",
  "firingTriggerId": ["<trigger id>"],
  "parameter": [
    { "type": "template", "key": "eventName", "value": "generate_lead" },
    {
      "type": "template",
      "key": "measurementIdOverride",
      "value": "G-XXXXXXX"
    },
    {
      "type": "list",
      "key": "eventSettingsTable",
      "list": [
        {
          "type": "map",
          "map": [
            { "type": "template", "key": "parameter", "value": "form_id" },
            {
              "type": "template",
              "key": "parameterValue",
              "value": "{{DLV - form_id}}"
            }
          ]
        }
      ]
    }
  ]
}
```

From `SKILL.md` section 3, step 4: custom event trigger, data layer variable, GA4 event tag.
