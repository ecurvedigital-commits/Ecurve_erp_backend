# Admin Work Tasks API

These endpoints require an authenticated admin bearer token.

## List work tasks

`GET /api/admin/work-tasks`

Returns employee tasks and content-creator tasks with their linked video submissions.

## Permanently delete all work-task data

`DELETE /api/admin/work-tasks`

This permanently deletes all employee tasks (including embedded submissions), all content-creator tasks, and video submissions linked to those creator tasks. This does not delete unrelated projects, client-project uploads, notifications, or orphan video records.

The request must include this JSON confirmation:

```json
{
  "confirm": "DELETE_ALL_WORK_TASKS"
}
```

The response reports the number of records deleted from each collection.
