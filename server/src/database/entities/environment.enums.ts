export enum EnvironmentType {
  DEVELOPMENT = 'DEVELOPMENT',
  STAGING = 'STAGING',
  TESTING = 'TESTING',
  PRODUCTION = 'PRODUCTION',
}

export enum EnvironmentStatus {
  ENABLED = 'ENABLED',
  DISABLED = 'DISABLED',
}

/** Target-ownership verification. Checked before performance runs only. */
export enum VerificationStatus {
  UNVERIFIED = 'UNVERIFIED',
  VERIFIED = 'VERIFIED',
  FAILED = 'FAILED',
}
