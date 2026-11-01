import { z } from "zod";
import { isHexColour } from "@/lib/brand/contrast";
import { optionalText, requiredText, timezoneField } from "./common";

export const updateProfileSchema = z.object({
  full_name: requiredText(120, "Name"),
  timezone: timezoneField,
});

export const updateBrandingSchema = z.object({
  business_name: optionalText(120),
  brand_colour: z.string().trim().refine(isHexColour, "Use a colour like #0f766e"),
});
