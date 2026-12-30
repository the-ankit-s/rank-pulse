import { createHash } from "node:crypto";
import { eq, getDb, schema } from "../../lib/infra/db";
import { SSC_EDUQUITY_PROFILE_V1 } from "../presets/ssc-eduquity";
import { invalidateParserProfileCache } from "../profile-cache";

const SSC_CPO_CYCLE_ID = "00000000-0000-4000-8000-000000000102";
const SSC_CPO_PROFILE_ID = "00000000-0000-4000-8000-000000000202";

async function seedSscCpoEduquity() {
  const db = getDb();
  if (!db) {
    throw new Error("DATABASE_URL is not configured");
  }

  const checksum = createHash("sha256")
    .update(JSON.stringify(SSC_EDUQUITY_PROFILE_V1))
    .digest("hex");

  await db.transaction(async (tx) => {
    const [existingCycle] = await tx
      .select()
      .from(schema.examCycles)
      .where(eq(schema.examCycles.slug, "ssc-cpo-tier-1-2026"))
      .limit(1);

    const cycleId = existingCycle?.id ?? SSC_CPO_CYCLE_ID;

    if (!existingCycle) {
      await tx.insert(schema.examCycles).values({
        id: cycleId,
        slug: "ssc-cpo-tier-1-2026",
        name: "SSC CPO Tier 1 (2026)",
        examBody: "SSC",
        regionType: "STATES_36",
        supportedLanguages: ["EN", "HI"],
        markingScheme: {
          rightMarks: "1.00000",
          wrongMarks: "0.25000",
          maxMarks: "100.00000",
          bonusPolicy: "INCLUDE_IN_TOTAL",
        },
        tieBreakerSequence: [
          { order: 1, rule: "NEGATIVE_MARKS" },
          { order: 2, rule: "DOB_OLDER_FIRST" },
          { order: 3, rule: "ALPHABETICAL_NAME" },
        ],
        extraFieldsSchema: [],
        allowedHosts: ["sscexams.cbexams.com"],
        challengeFeeInr: 100,
        parseFailureThresholdPct: "2.00000",
        objectionThresholds: {
          cohortTopPct: 10,
          minCohortAttempts: 30,
          minRivalSharePct: 60,
          minLeadMultiple: 3,
        },
        status: "ACTIVE",
      });
    }

    const [existingProfile] = await tx
      .select()
      .from(schema.parserProfiles)
      .where(eq(schema.parserProfiles.id, SSC_CPO_PROFILE_ID))
      .limit(1);

    if (!existingProfile) {
      await tx.insert(schema.parserProfiles).values({
        id: SSC_CPO_PROFILE_ID,
        examCycleId: cycleId,
        version: 1,
        profileJson: SSC_EDUQUITY_PROFILE_V1,
        checksum,
        fixturePassCount: 4,
        fixtureTotalCount: 4,
        notes:
          "Official SSC Eduquity (cbexams.com) declarative parser profile: 6 metadata fields (DOB optional), bgcolor color status decoder, structural 7-row/8-row option matching, auto multi-part PART-A..PART-D.",
        createdBy: "seed-ssc-cpo",
      });
    } else {
      // For local dev idempotency, insert a new immutable version only if checksum changed.
      if (existingProfile.checksum !== checksum) {
        const versions = await tx
          .select({ version: schema.parserProfiles.version })
          .from(schema.parserProfiles)
          .where(eq(schema.parserProfiles.examCycleId, cycleId));
        const nextVersion =
          versions.reduce((max, v) => Math.max(max, v.version), 0) + 1;
        const [inserted] = await tx
          .insert(schema.parserProfiles)
          .values({
            examCycleId: cycleId,
            version: nextVersion,
            profileJson: SSC_EDUQUITY_PROFILE_V1,
            checksum,
            fixturePassCount: 4,
            fixtureTotalCount: 4,
            notes: `Updated SSC Eduquity profile v${nextVersion}`,
            createdBy: "seed-ssc-cpo",
          })
          .returning();
        if (inserted) {
          await tx
            .update(schema.examCycles)
            .set({
              activeParserProfileId: inserted.id,
              updatedAt: new Date(),
            })
            .where(eq(schema.examCycles.id, cycleId));

          await tx.insert(schema.auditLogs).values({
            actorUserId: "seed-ssc-cpo",
            actorRole: "SUPER_ADMIN",
            action: "PARSER_PROFILE_PUBLISH",
            targetType: "exam_cycle",
            targetId: cycleId,
            beforeJson: {
              activeParserProfileId:
                existingCycle?.activeParserProfileId ?? null,
            },
            afterJson: {
              activeParserProfileId: inserted.id,
              version: inserted.version,
              checksum,
            },
          });
          console.log(
            `Published SSC CPO Eduquity parser profile v${inserted.version} (${inserted.id})`,
          );
          return;
        }
      }
    }

    await tx
      .update(schema.examCycles)
      .set({
        activeParserProfileId:
          existingCycle?.activeParserProfileId ?? SSC_CPO_PROFILE_ID,
        allowedHosts: ["sscexams.cbexams.com"],
        updatedAt: new Date(),
      })
      .where(eq(schema.examCycles.id, cycleId));

    await tx.insert(schema.auditLogs).values({
      actorUserId: "seed-ssc-cpo",
      actorRole: "SUPER_ADMIN",
      action: "EXAM_CYCLE_SEED_EDUQUITY",
      targetType: "exam_cycle",
      targetId: cycleId,
      beforeJson: existingCycle
        ? {
            activeParserProfileId: existingCycle.activeParserProfileId,
            allowedHosts: existingCycle.allowedHosts,
          }
        : null,
      afterJson: {
        slug: "ssc-cpo-tier-1-2026",
        activeParserProfileId:
          existingCycle?.activeParserProfileId ?? SSC_CPO_PROFILE_ID,
        allowedHosts: ["sscexams.cbexams.com"],
        checksum,
      },
    });
  });

  await invalidateParserProfileCache(SSC_CPO_CYCLE_ID);
  console.log(
    "Seeded dedicated SSC CPO Tier 1 (2026) cycle with Eduquity parser profile.",
  );
  process.exit(0);
}

seedSscCpoEduquity().catch((err) => {
  console.error("Failed to seed SSC CPO Eduquity cycle:", err);
  process.exit(1);
});
