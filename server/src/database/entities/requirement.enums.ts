/** Parts of an application that can be selected for testing. */
export enum ApplicationModule {
  AUTHENTICATION = 'Authentication',
  USER_MANAGEMENT = 'User Management',
  PROFILE_MANAGEMENT = 'Profile Management',
  PRODUCT_CATALOG = 'Product Catalog',
  SEARCH = 'Search',
  SHOPPING_CART = 'Shopping Cart',
  CHECKOUT = 'Checkout',
  PAYMENTS = 'Payments',
  ORDERS = 'Orders',
  ADMIN = 'Admin',
  SUPPORT = 'Support',
}

export enum TestType {
  FUNCTIONAL = 'FUNCTIONAL',
  API = 'API',
  NEGATIVE = 'NEGATIVE',
  EDGE_CASE = 'EDGE_CASE',
  INTEGRATION = 'INTEGRATION',
  REGRESSION = 'REGRESSION',
  BROWSER_UI = 'BROWSER_UI',
  ACCESSIBILITY = 'ACCESSIBILITY',
  LOAD = 'LOAD',
  STRESS = 'STRESS',
  SPIKE = 'SPIKE',
  SOAK = 'SOAK',
  CAPACITY = 'CAPACITY',
}

export enum RequirementSource {
  DEVELOPER = 'DEVELOPER',
}

export enum RequirementStatus {
  /** The scope still needs the developer's approval. */
  DRAFT = 'DRAFT',
  APPROVED = 'APPROVED',
  ARCHIVED = 'ARCHIVED',
}
