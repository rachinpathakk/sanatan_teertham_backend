/**
 * Stable, machine-readable error codes returned in every error response as
 * `errorCode`. Clients should branch on these, never on `message`.
 * Never rename an existing code; add new ones instead.
 */
export enum ErrorCode {
  // Generic HTTP
  BadRequest = 'BAD_REQUEST',
  ValidationError = 'VALIDATION_ERROR',
  Unauthorized = 'UNAUTHORIZED',
  Forbidden = 'FORBIDDEN',
  NotFound = 'NOT_FOUND',
  MethodNotAllowed = 'METHOD_NOT_ALLOWED',
  Conflict = 'CONFLICT',
  PayloadTooLarge = 'PAYLOAD_TOO_LARGE',
  UnsupportedMediaType = 'UNSUPPORTED_MEDIA_TYPE',
  RequestTimeout = 'REQUEST_TIMEOUT',
  RateLimitExceeded = 'RATE_LIMIT_EXCEEDED',
  ServiceUnavailable = 'SERVICE_UNAVAILABLE',
  InternalServerError = 'INTERNAL_SERVER_ERROR',

  // Authentication
  InvalidCredentials = 'INVALID_CREDENTIALS',
  TokenMissing = 'TOKEN_MISSING',
  TokenInvalid = 'TOKEN_INVALID',
  TokenExpired = 'TOKEN_EXPIRED',
  RefreshTokenInvalid = 'REFRESH_TOKEN_INVALID',
  RefreshTokenReused = 'REFRESH_TOKEN_REUSED',
  AccountDisabled = 'ACCOUNT_DISABLED',

  // Authorization (RBAC)
  InsufficientRole = 'INSUFFICIENT_ROLE',
  InsufficientPermissions = 'INSUFFICIENT_PERMISSIONS',
  CannotModifyOwnAccount = 'CANNOT_MODIFY_OWN_ACCOUNT',
  SuperAdminRequired = 'SUPER_ADMIN_REQUIRED',
  SystemRoleProtected = 'SYSTEM_ROLE_PROTECTED',
  RoleInUse = 'ROLE_IN_USE',
  UnknownRole = 'UNKNOWN_ROLE',
  UnknownPermission = 'UNKNOWN_PERMISSION',

  // Users
  UserNotFound = 'USER_NOT_FOUND',
  EmailAlreadyRegistered = 'EMAIL_ALREADY_REGISTERED',

  // Generic domain rules
  SlugAlreadyExists = 'SLUG_ALREADY_EXISTS',
  CodeAlreadyExists = 'CODE_ALREADY_EXISTS',
  InvalidStateTransition = 'INVALID_STATE_TRANSITION',
  ResourceInUse = 'RESOURCE_IN_USE',
  RecordImmutable = 'RECORD_IMMUTABLE',
  BusinessRuleViolation = 'BUSINESS_RULE_VIOLATION',

  // Media and files
  FileRequired = 'FILE_REQUIRED',
  MediaNotUsable = 'MEDIA_NOT_USABLE',

  // Projects

  // Payments
  PaymentsNotConfigured = 'PAYMENTS_NOT_CONFIGURED',
  PaymentGatewayError = 'PAYMENT_GATEWAY_ERROR',
  PaymentSignatureInvalid = 'PAYMENT_SIGNATURE_INVALID',
  PaymentVerificationFailed = 'PAYMENT_VERIFICATION_FAILED',
  WebhookSignatureInvalid = 'WEBHOOK_SIGNATURE_INVALID',
  CurrencyNotSupported = 'CURRENCY_NOT_SUPPORTED',

  // Finance

  // Events
  RegistrationNotOpen = 'REGISTRATION_NOT_OPEN',
  RegistrationNotAccepted = 'REGISTRATION_NOT_ACCEPTED',
  EventFull = 'EVENT_FULL',
  TicketTypeRequired = 'TICKET_TYPE_REQUIRED',
  TicketTypeNotAllowed = 'TICKET_TYPE_NOT_ALLOWED',
  TicketTypeUnavailable = 'TICKET_TYPE_UNAVAILABLE',
  TicketSoldOut = 'TICKET_SOLD_OUT',
  AlreadyRegistered = 'ALREADY_REGISTERED',
  PaymentRequired = 'PAYMENT_REQUIRED',

  // Database
  UniqueConstraintViolation = 'UNIQUE_CONSTRAINT_VIOLATION',
  ForeignKeyViolation = 'FOREIGN_KEY_VIOLATION',
  NotNullViolation = 'NOT_NULL_VIOLATION',
  CheckConstraintViolation = 'CHECK_CONSTRAINT_VIOLATION',
  InvalidDataFormat = 'INVALID_DATA_FORMAT',
  DatabaseValidationError = 'DATABASE_VALIDATION_ERROR',
  ConcurrencyConflict = 'CONCURRENCY_CONFLICT',
  DatabaseUnavailable = 'DATABASE_UNAVAILABLE',
  DatabaseTimeout = 'DATABASE_TIMEOUT',
  DatabaseError = 'DATABASE_ERROR',
}
