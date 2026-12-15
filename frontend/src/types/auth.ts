export interface User {
  id: string;
  email: string;
  displayName: string;
  credits?: number;
  hasNotifiedOutOfCredits?: boolean;
  isEmailVerified?: boolean;
  hasPassword?: boolean;
  hasSubmittedLead?: boolean;
  phone?: string | null;
  phoneVerified?: boolean;
  createdAt: string;
  updatedAt?: string;
  [key: string]: any;
}

export interface AuthResponseData {
  user: User;
  accessToken: string;
  isProfileComplete?: boolean;
}

export interface LoginResponseData {
  requiresLoginOtp: boolean;
  email: string;
}

export interface ApiResponse<T = any> {
  success: boolean;
  message?: string;
  data?: T;
  error?: string;
}
