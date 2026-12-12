// Erreur « métier » avec code HTTP (400, 404…), renvoyée telle quelle au front.
export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
