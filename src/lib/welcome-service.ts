/** Sends the welcome email and code to people who have just confirmed their subscription (FR-EM-11, FR-OF-10). */
import { welcomeEmail, type MarketingCtx } from './marketing-emails';
import type { SendEmail } from './resend';

export const WELCOME_PERCENT = 5; // launch value still to be confirmed with the artist (SRS §10.3)

export interface WelcomeRepo {
  /** creates a single-use code for each person and marks them welcomed */
  claim(
    limit: number,
    percent: number,
  ): Promise<{ subscriberId: string; email: string; code: string; endsAt: string }[]>;
  /** puts the person back in the queue and switches the unused code off */
  unclaim(subscriberId: string, code: string): Promise<void>;
}

export async function sendWelcomes(
  repo: WelcomeRepo,
  send: SendEmail,
  ctx: MarketingCtx & { artistStory: string },
  limit = 20,
): Promise<{ sent: number; failed: number }> {
  const people = await repo.claim(limit, WELCOME_PERCENT);
  let sent = 0;
  let failed = 0;
  for (const p of people) {
    try {
      await send(
        await welcomeEmail(
          { code: p.code, percent: WELCOME_PERCENT, endsAt: p.endsAt },
          { subscriberId: p.subscriberId, email: p.email },
          ctx,
        ),
      );
      sent++;
    } catch {
      failed++;
      await repo.unclaim(p.subscriberId, p.code); // try again on the next run
    }
  }
  return { sent, failed };
}
