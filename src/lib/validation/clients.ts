import { z } from "zod";
import { Constants } from "@/lib/db/types";
import { checkbox, emailField, optionalNumber, optionalText, optionalYmd, requiredText, tagList, uuidField, ymdField } from "./common";

const goalType = z.enum(Constants.public.Enums.goal_type);
const clientStatus = z.enum(Constants.public.Enums.client_status);

export const createClientSchema = z.object({
  full_name: requiredText(120, "Name"),
  email: emailField,
  goal_text: optionalText(500),
  goal_type: goalType.default("maintain"),
  start_date: optionalYmd,
  height_cm: optionalNumber(80, 250),
  tags: tagList.default([]),
});

export const updateClientSchema = z.object({
  id: uuidField,
  full_name: requiredText(120, "Name"),
  goal_text: optionalText(500),
  goal_type: goalType,
  start_date: ymdField,
  status: clientStatus,
  height_cm: optionalNumber(80, 250),
});

export const clientPrivateSchema = z.object({
  client_id: uuidField,
  notes: z.string().max(20000, "Notes are limited to 20,000 characters"),
  tags: tagList,
  renewal_date: optionalYmd,
  /** Ticked means AI must not be used for this client: no briefs, drafts, digests or answers. */
  ai_excluded: checkbox,
});

export const clientIdSchema = z.object({ client_id: uuidField });
