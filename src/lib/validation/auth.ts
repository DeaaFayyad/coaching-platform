import { z } from "zod";
import { checkbox, emailField, optionalText, passwordField, requiredText } from "./common";

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, "Enter your password"),
  next: z.string().max(300).optional(),
});

export const signupSchema = z.object({
  full_name: requiredText(120, "Your name"),
  business_name: optionalText(120),
  email: emailField,
  password: passwordField,
});

export const onboardingSchema = z.object({
  full_name: requiredText(120, "Your name"),
  business_name: optionalText(120),
});

export const forgotPasswordSchema = z.object({ email: emailField });

export const resetPasswordSchema = z
  .object({ password: passwordField, confirm: z.string() })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], message: "Passwords do not match" });

export const acceptInviteSchema = z.object({
  token: z.string().min(20).max(100),
  password: passwordField,
  consent: checkbox.refine((v) => v === true, "Please confirm to continue"),
});
