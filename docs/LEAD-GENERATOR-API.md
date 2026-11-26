# Lead Generator Admin API

## Create a Lead Generator account

`POST /api/admin/create-lead-generator`

Requires an authenticated admin token. Send the request as `multipart/form-data`
if uploading a profile photo, or as JSON if not.

Required fields: `name`, `email`, and `password`.
Optional fields: `phone`, `designation`, `department`, and `profilePhoto`
(URL, or the `profilePhoto` file field for an upload).

Example request:

```json
{
  "name": "Aarav Sharma",
  "email": "aarav@example.com",
  "password": "your-password",
  "phone": "9876543210",
  "designation": "Lead Generator",
  "department": "Sales"
}
```

Success response (`201`):

```json
{
  "success": true,
  "message": "lead_generator account created successfully",
  "data": {
    "id": "<user-id>",
    "name": "Aarav Sharma",
    "email": "aarav@example.com",
    "role": "lead_generator",
    "phone": "9876543210",
    "designation": "Lead Generator",
    "department": "Sales",
    "profilePhoto": "",
    "isActive": true
  }
}
```

Missing required fields return `400`; an already-registered email returns
`400`. The created account password is stored hashed and is not included in
the response.
