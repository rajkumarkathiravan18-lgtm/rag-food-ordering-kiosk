"""Application exceptions rendered as {"detail": ..., "code": ...}."""


class AppException(Exception):
    def __init__(self, message: str, code: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code


class NotFoundError(AppException):
    def __init__(self, resource: str = "Resource") -> None:
        super().__init__(f"{resource} not found", "NOT_FOUND", 404)


class ConflictError(AppException):
    def __init__(self, message: str, code: str = "CONFLICT") -> None:
        super().__init__(message, code, 409)


class ForbiddenError(AppException):
    def __init__(self, message: str = "You do not have permission to do this") -> None:
        super().__init__(message, "FORBIDDEN", 403)


class UnauthorizedError(AppException):
    def __init__(self, message: str = "Not authenticated", code: str = "UNAUTHORIZED") -> None:
        super().__init__(message, code, 401)


class BadRequestError(AppException):
    def __init__(self, message: str, code: str = "BAD_REQUEST") -> None:
        super().__init__(message, code, 400)
