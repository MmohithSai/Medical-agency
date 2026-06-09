// Domain error with a stable code. Services throw these; IPC handlers convert to IpcResult.
export class AppError extends Error {
  code: string
  constructor(message: string, code = 'APP_ERROR') {
    super(message)
    this.name = 'AppError'
    this.code = code
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super(message, 'VALIDATION')
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super(message, 'NOT_FOUND')
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(message, 'CONFLICT')
  }
}

/** Raised when a stock operation would violate an inventory invariant (e.g. negative stock). */
export class InventoryError extends AppError {
  constructor(message: string) {
    super(message, 'INVENTORY')
  }
}
