export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
    this.name = "HttpError";
  }
}

export const badRequest = (msg: string) => new HttpError(400, msg, "BAD_REQUEST");
export const blockedError = () =>
  new HttpError(
    502,
    "The site returned a bot/captcha wall for this request. Try again, or the URL/region may need a real session.",
    "BLOCKED"
  );
export const abortError = () =>
  new HttpError(499, "Scrape cancelled by client", "ABORTED");
