import { UserRole } from '../database/entities/user-role.enum';
import { UserStatus } from '../database/entities/user-status.enum';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: string;
  user: AuthUser;
}

/** The address must be confirmed before there is an account. */
export interface PendingRegistrationResponse {
  registrationId: string;
  message: string;
}

/** What the sign-in pages may offer. */
export interface SignInOptions {
  googleClientId: string | null;
}

export interface AuthMessageResponse {
  message: string;
}
