import { z } from "zod";
import { APP_LINK_IDS } from "./constants";
import { parseWebsite, MAX_WEBSITE } from "./website";

export const linkedAppIdSchema = z.enum(APP_LINK_IDS);
export type LinkedAppId = z.infer<typeof linkedAppIdSchema>;

export const linkedUrlSchema = z
    .string()
    .max(MAX_WEBSITE)
    .refine((value) => parseWebsite(value) === value, "Use a full https:// address");
