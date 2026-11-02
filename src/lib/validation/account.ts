import { z } from "zod";
import { isHexColour } from "@/lib/brand/contrast";
import { optionalText, passwordField, requiredText, timezoneField } from "./common";

export const updateProfileSchema = z.object({
  full_name: requiredText(120, "Name"),
  timezone: timezoneField,
  /** A checkbox: ticked sends "on", unticked sends nothing. */
  email_summary: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
});

export const updateBrandingSchema = z.object({
  business_name: optionalText(120),
  /** What a client sees in the app header when the business name is too long for a phone. */
  short_name: optionalText(30),
  brand_colour: z.string().trim().refine(isHexColour, "Use a colour like #0f766e"),
});

/** Deleting an account asks for the email address to be typed back, so it can't be done by a stray tap. */
export const deleteAccountSchema = z.object({
  confirm_email: z.string().trim().min(1, "Type your email address to confirm.").max(254),
});

export const setLogoSchema = z.object({ path: z.string().trim().min(1).max(200) });

export const changePasswordSchema = z
  .object({ password: passwordField, confirm: z.string() })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], message: "Passwords do not match" });
