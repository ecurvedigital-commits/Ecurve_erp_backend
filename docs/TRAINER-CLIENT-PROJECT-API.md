# Trainer Client Project API

These endpoints require an authenticated trainer bearer token. They use the same client-project list as the rest of the application.

## Get existing client projects

`GET /api/client-project/list`

Returns the existing client and project pairs:

```json
{
  "success": true,
  "data": [
    {
      "_id": "<clientProjectId>",
      "clientName": "Taxi Maxi",
      "projectName": "Social Media"
    }
  ]
}
```

## Add a client project

`POST /api/client-project/add`

Request body:

```json
{
  "clientName": "New Client",
  "projectName": "Website SEO"
}
```

Both names are required and trimmed before saving. The created record is stored in the shared client-project collection and will be returned by `GET /api/client-project/list`.
