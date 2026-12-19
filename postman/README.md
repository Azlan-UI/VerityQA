# Postman

`VerityQA.postman_collection.json` is the shared API collection.

## Current coverage

- `GET {{baseUrl}}/api` - checks the API metadata response.
- Administration: the audit log is refused for a new developer (403) and open to
  an administrator (200). Set `adminEmail` and `adminPassword` in your own copy;
  never commit them.

The collection will grow to the required delivery suite (valid CRUD, invalid
DTO, missing/expired token, forbidden role and an end-to-end workflow) as those
modules are implemented. Do not add requests for unimplemented endpoints.

## Run

Import the collection into Postman and set `baseUrl` to
`http://localhost:3000` while the server is running. The collection can also be
run with Newman once it is installed:

```powershell
newman run VerityQA.postman_collection.json
```
