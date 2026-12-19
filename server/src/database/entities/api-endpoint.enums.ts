export enum HttpMethod {
  GET = 'GET',
  POST = 'POST',
  PUT = 'PUT',
  PATCH = 'PATCH',
  DELETE = 'DELETE',
}

/** Where an endpoint was most recently described. */
export enum ApiEndpointSource {
  POSTMAN = 'POSTMAN',
  OPENAPI = 'OPENAPI',
  OBSERVED = 'OBSERVED',
}
