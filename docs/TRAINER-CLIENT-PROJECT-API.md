# Trainer Client Project CRUD API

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
      "projectName": "Social Media",
      "completionPercentage": 0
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

## Get one client project

`GET /api/client-project/:id`

Returns the requested client project, including its completion percentage. This endpoint can also retrieve a completed project that is hidden from the list.

## Edit client or project name

`PATCH /api/client-project/:id`

Send either or both fields:

```json
{
  "clientName": "Updated Client",
  "projectName": "Updated Project"
}
```

## Update completion percentage

`PATCH /api/client-project/:id/progress`

Request body:

```json
{
  "completionPercentage": 100
}
```

`completionPercentage` must be between 0 and 100. Projects marked 100% are excluded from `GET /api/client-project/list`. Set the percentage below 100 to make a project appear in the list again.

## Delete a client project

`DELETE /api/client-project/:id`

Deleting a client project also unlinks it from active-client records; those records themselves are retained.
