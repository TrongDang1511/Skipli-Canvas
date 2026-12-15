export interface User {
  id: string;
  email: string;
  passwordHash?: string | null;
  displayName: string;
  refreshTokenHash?: string | null;
  resetPasswordTokenHash?: string | null;
  resetPasswordExpiresAt?: string | null;
  passwordChangeOtpHash?: string | null;
  passwordChangeOtpExpiresAt?: string | null;

  isEmailVerified?: boolean;
  loginOtpHash?: string | null;
  loginOtpExpiresAt?: string | null;

  // Lead capture & Phone OTP verification
  hasSubmittedLead?: boolean;
  phone?: string | null;
  phoneVerified?: boolean;

  credits?: number;
  hasNotifiedOutOfCredits?: boolean;

  createdAt: string;
  updatedAt: string;
  [key: string]: any;
}
