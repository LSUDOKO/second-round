import type { ErrorEvent, EventHint, ExhaustiveDataCollection } from "@sentry/core";
import { UserError } from "./errors";
import { TableError } from "./file";

/** A failure we have already explained to the person. It is not a bug, so it is not reported. */
export const isExpected = (error: unknown) =>
  error instanceof UserError || error instanceof TableError;

/**
 * Forty or more base32 characters are a Stellar key or address, even when cut short. Sixty-four
 * or more base64 characters are a signature, a hash or a transaction, plain or in a URL. Other
 * chains write an address as 0x and forty digits.
 */
const PRIVATE =
  /0x[0-9a-fA-F]{40,}|[A-Z2-7]{40,}|(?:[A-Za-z0-9+/]|%2[BbFf]){64,}(?:=|%3[Dd]){0,2}|[A-Za-z0-9_-]{64,}/g;
const HOME = /(?:\/home|\/Users|C:\\Users)[\\/][^\\/\s:]+/g;

export function scrub<T>(value: T): T {
  if (typeof value === "string") {
    return value.replace(HOME, "~").replace(PRIVATE, "[redacted]") as T;
  }
  if (Array.isArray(value)) return value.map(scrub) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [scrub(k), scrub(v)])) as T;
  }
  return value;
}

function beforeSend(event: ErrorEvent, hint: EventHint): ErrorEvent | null {
  if (isExpected(hint.originalException)) return null;
  // sdkProcessingMetadata stays on this machine, and it can contain itself.
  const { sdkProcessingMetadata, server_name, ...rest } = event;
  // Sentry adds a city worked out from the connection, unless there is a place already.
  const user = { geo: { region: "not recorded" } };
  return { ...scrub(rest), user, sdkProcessingMetadata };
}

const off = { inputs: false, outputs: false };

/** Shared by the commands and the site. Each starts Sentry only when it is given a DSN. */
export const options = {
  beforeSend,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: { request: false, response: false },
    httpBodies: [],
    urlQueryParams: false,
    graphQL: { document: false, variables: false },
    genAI: off,
    mcp: off,
    databaseQueryData: false,
    queues: false,
    stackFrameVariables: false,
    frameContextLines: 5,
    // A kind of data that Sentry adds later fails the type check until someone decides on it.
  } satisfies ExhaustiveDataCollection,
};
