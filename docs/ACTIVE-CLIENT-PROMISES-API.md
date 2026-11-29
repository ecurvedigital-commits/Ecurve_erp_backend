# Active Client Promises API

All endpoints require an authenticated admin.

## List active clients for the admin panel

`GET /api/active-clients/admin-list`

Returns active client projects with their IDs, names, month, and existing promises. Use each `_id` to manage promises for the selected client.

## Get promises for an active client

`GET /api/active-clients/:id/promises`

Returns the selected client's promises, including the admin who created each one.

## Create a promise for an active client

`POST /api/active-clients/:id/promises`

Request body:

```json
{
  "promise": "Deliver the revised landing page",
  "lastDate": "2026-12-15"
}
```

`lastDate` must be a real calendar date in `YYYY-MM-DD` format. A successful response returns the saved promise, including its ID, creation time, and the admin who created it. The promise is stored on the selected active client and is also included in the active-client list response.

## Edit a promise

`PATCH /api/active-clients/:id/promises/:promiseId`

Send either or both fields to update:

```json
{
  "promise": "Deliver the final landing page",
  "lastDate": "2026-12-20"
}
```

When supplied, `promise` must be non-empty and `lastDate` must be a valid `YYYY-MM-DD` date.

## Delete a promise

`DELETE /api/active-clients/:id/promises/:promiseId`
