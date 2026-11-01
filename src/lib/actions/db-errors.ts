import { UserError } from "./safe-action";

interface DbError {
  code?: string;
  message?: string;
}

/**
 * Turn the Postgres error codes our RLS policies and RPCs raise into safe user messages;
 * anything unrecognised is rethrown so the action wrapper logs it generically.
 */
export function rethrowDb(error: DbError, notFound = "That item wasn't found."): never {
  if (error.code === "42501") throw new UserError(notFound);
  if (error.code === "23505") throw new UserError("That already exists.");
  if (error.code === "23503") throw new UserError("That's still in use, so it can't be removed.");
  if (error.code === "22023") throw new UserError("Some of those details aren't valid. Please check and try again.");
  if (error.code === "23514") throw new UserError("One of the values is out of range.");
  throw error;
}
