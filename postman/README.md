# Postman

`VerityQA.postman_collection.json` is the shared API collection.

## Current coverage

Phase 0 contains one foundation request:

- `GET {{baseUrl}}/api` - checks the API metadata response.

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
