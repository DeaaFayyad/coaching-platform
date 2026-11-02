import { localDate, addDays } from "../../src/lib/format/au";
import { PRIVACY_NOTICE_VERSION } from "../../src/lib/config";
import type { Enums } from "../../src/lib/db/types";
import type { SeedContext } from "./types";

export const DEMO_DOMAIN = "example.com";
const TZ = "Australia/Sydney";

export const COACH = {
  email: `coach.demo@${DEMO_DOMAIN}`,
  fullName: "Jordan Hayes",
  businessName: "Hayes Performance Coaching",
  brandColour: "#0f766e",
};

/**
 * Eight clients with distinct archetypes. Later phases key their history off `archetype`:
 *  - consistent: high adherence, steady progress
 *  - steady: normal wobble
 *  - new: joined recently, little history
 *  - plateau: adherent but weight flat
 *  - slipping: adherence falling, missed check-ins, going quiet (the churn-risk demo)
 */
export type Archetype = "consistent" | "steady" | "new" | "plateau" | "slipping";

interface DemoClient {
  slug: string;
  fullName: string;
  archetype: Archetype;
  goalType: Enums<"goal_type">;
  goalText: string;
  heightCm: number;
  startDaysAgo: number;
  tags: string[];
  notes: string;
  renewalInDays: number | null;
}

export const DEMO_CLIENTS: DemoClient[] = [
  { slug: "mia", fullName: "Mia Thompson", archetype: "consistent", goalType: "lose", goalText: "Lose 8 kg before a wedding in March", heightCm: 168, startDaysAgo: 98, tags: ["wedding", "4-day"], notes: "Very reliable. Responds well to a bit of structure. Loves Sunday meal prep.", renewalInDays: 12 },
  { slug: "liam", fullName: "Liam O'Connor", archetype: "consistent", goalType: "gain", goalText: "Add lean mass, get to 85 kg", heightCm: 181, startDaysAgo: 140, tags: ["hypertrophy"], notes: "Chasing a 200 kg deadlift. Sleeps well, eats a lot.", renewalInDays: 30 },
  { slug: "priya", fullName: "Priya Sharma", archetype: "steady", goalType: "maintain", goalText: "Stay strong and keep energy up through a busy job", heightCm: 162, startDaysAgo: 75, tags: ["busy", "shift-work"], notes: "Shift worker. Check-ins land on different days. Don't push volume.", renewalInDays: 5 },
  { slug: "jack", fullName: "Jack Wilson", archetype: "steady", goalType: "performance", goalText: "Run a sub-4 hour marathon in May", heightCm: 178, startDaysAgo: 60, tags: ["running", "knee"], notes: "Old left knee niggle. Watch single-leg volume.", renewalInDays: null },
  { slug: "chloe", fullName: "Chloe Nguyen", archetype: "new", goalType: "lose", goalText: "Build a consistent routine and drop a few kilos", heightCm: 165, startDaysAgo: 10, tags: ["new", "beginner"], notes: "First time with a coach. Keep it simple for the first month.", renewalInDays: 20 },
  { slug: "ben", fullName: "Ben Taylor", archetype: "plateau", goalType: "lose", goalText: "Get below 90 kg", heightCm: 185, startDaysAgo: 120, tags: ["plateau"], notes: "Does everything right but the scale hasn't moved in weeks. Review tracking accuracy before changing targets.", renewalInDays: 9 },
  { slug: "olivia", fullName: "Olivia Brown", archetype: "slipping", goalType: "lose", goalText: "Lose 6 kg and feel confident again", heightCm: 170, startDaysAgo: 105, tags: ["at-risk", "stress"], notes: "Great start, work got intense three weeks ago. Needs a check-in call, not more pressure.", renewalInDays: 3 },
  { slug: "noah", fullName: "Noah Kelly", archetype: "slipping", goalType: "gain", goalText: "Put on 5 kg of muscle", heightCm: 176, startDaysAgo: 88, tags: ["at-risk", "sleep"], notes: "Replies getting shorter. Skipped the last two check-ins.", renewalInDays: 16 },
];

export const clientEmail = (slug: string) => `${slug}.demo@${DEMO_DOMAIN}`;

export interface IdentityResult {
  coachId: string;
  coachEmail: string;
  clientEmails: string[];
  /** slug -> { clients.id, auth/profile id } for later seed modules. */
  clients: Record<string, { clientId: string; profileId: string; archetype: Archetype; startDate: string }>;
}

async function userIdsByEmail({ admin }: SeedContext): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    for (const u of data.users) if (u.email) map.set(u.email.toLowerCase(), u.id);
    if (data.users.length < 200) break;
  }
  return map;
}

/** Create the auth user if missing, otherwise set the password so reruns always match SEED_PASSWORD. */
async function ensureAuthUser(ctx: SeedContext, existing: Map<string, string>, email: string): Promise<string> {
  const known = existing.get(email);
  if (known) {
    const { error } = await ctx.admin.auth.admin.updateUserById(known, { password: ctx.password, email_confirm: true });
    if (error) throw error;
    return known;
  }
  const { data, error } = await ctx.admin.auth.admin.createUser({ email, password: ctx.password, email_confirm: true });
  if (error || !data.user) throw error ?? new Error(`Could not create ${email}`);
  existing.set(email, data.user.id);
  return data.user.id;
}

export async function seedIdentity(ctx: SeedContext): Promise<IdentityResult> {
  const { admin } = ctx;
  const today = localDate(new Date(), TZ);
  const existing = await userIdsByEmail(ctx);

  // --- coach -------------------------------------------------------------------------------------
  const coachId = await ensureAuthUser(ctx, existing, COACH.email);
  {
    const { error } = await admin
      .from("profiles")
      .upsert({ id: coachId, role: "coach", full_name: COACH.fullName, email: COACH.email, timezone: TZ }, { onConflict: "id" });
    if (error) throw error;
    const { error: coachError } = await admin
      .from("coaches")
      .upsert({ id: coachId, business_name: COACH.businessName, brand_colour: COACH.brandColour }, { onConflict: "id" });
    if (coachError) throw coachError;
  }

  // --- clients -----------------------------------------------------------------------------------
  const clients: IdentityResult["clients"] = {};
  const consentedAt = new Date().toISOString();
  for (const c of DEMO_CLIENTS) {
    const email = clientEmail(c.slug);
    const profileId = await ensureAuthUser(ctx, existing, email);
    const startDate = addDays(today, -c.startDaysAgo);

    const { error: profileError } = await admin.from("profiles").upsert(
      { id: profileId, role: "client", full_name: c.fullName, email, timezone: TZ, consented_at: consentedAt, privacy_notice_version: PRIVACY_NOTICE_VERSION },
      { onConflict: "id" },
    );
    if (profileError) throw profileError;

    const { data: found, error: findError } = await admin.from("clients").select("id").eq("coach_id", coachId).eq("email", email).maybeSingle();
    if (findError) throw findError;

    const row = {
      coach_id: coachId,
      profile_id: profileId,
      full_name: c.fullName,
      email,
      status: "active" as const,
      goal_text: c.goalText,
      goal_type: c.goalType,
      start_date: startDate,
      height_cm: c.heightCm,
    };
    let clientId = found?.id;
    if (clientId) {
      const { error } = await admin.from("clients").update(row).eq("id", clientId);
      if (error) throw error;
    } else {
      const { data, error } = await admin.from("clients").insert(row).select("id").single();
      if (error) throw error;
      clientId = data.id;
    }

    const { error: privateError } = await admin
      .from("client_private")
      .update({
        notes: c.notes,
        tags: c.tags,
        renewal_date: c.renewalInDays === null ? null : addDays(today, c.renewalInDays),
        ai_excluded: false,
      })
      .eq("client_id", clientId);
    if (privateError) throw privateError;

    clients[c.slug] = { clientId, profileId, archetype: c.archetype, startDate };
    console.log(`  ✓ ${c.fullName} (${c.archetype})`);
  }

  return { coachId, coachEmail: COACH.email, clientEmails: DEMO_CLIENTS.map((c) => clientEmail(c.slug)), clients };
}
