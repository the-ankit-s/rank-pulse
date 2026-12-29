import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { load } from "../../apps/api/node_modules/cheerio/dist/esm/index.js";
import {
  type GeneratedSheetPayload,
  SSC_PART_META,
  SSC_PARTS,
  type SscPartNumber,
} from "./generator";

export const OFFICIAL_BASE_PATH = "/SicpoT12026kdsjbfkQchallengeieuhdncbcNov25";

export const DEFAULT_TEMPLATE_DIR =
  "C:\\Users\\ankit\\Downloads\\Compressed\\ssc cpo";

const templateCache = new Map<string, Map<SscPartNumber, string>>();

export function loadTemplateHtml(
  templateDir: string,
  part: SscPartNumber,
): string {
  let byPart = templateCache.get(templateDir);
  if (!byPart) {
    byPart = new Map<SscPartNumber, string>();
    templateCache.set(templateDir, byPart);
  }
  const cached = byPart.get(part);
  if (cached) return cached;

  const meta = SSC_PART_META[part];
  const fullPath = join(templateDir, meta.htmlFile);
  if (!existsSync(fullPath)) {
    throw new Error(
      `Official SSC CPO template not found at "${fullPath}". Set SSC_TEMPLATE_DIR.`,
    );
  }
  const raw = readFileSync(fullPath, "utf8");
  byPart.set(part, raw);
  return raw;
}

export function listLoadedTemplates(templateDir: string): SscPartNumber[] {
  return SSC_PARTS.filter((part) =>
    existsSync(join(templateDir, SSC_PART_META[part].htmlFile)),
  );
}

/**
 * Renders an authentic Eduquity SSC CPO HTML sheet for the given part & deterministic payload.
 * Strips ALL original student PII (metadata, watermarks, saved-from-url comment, __VIEWSTATE).
 */
export function renderPatchedSscHtml(options: {
  templateDir: string;
  payload: GeneratedSheetPayload;
  part: SscPartNumber;
  basePath?: string;
  xssInject?: boolean;
  dropPartLinks?: boolean;
}): string {
  const { templateDir, payload, part } = options;
  const basePath = options.basePath ?? OFFICIAL_BASE_PATH;
  const meta = SSC_PART_META[part];
  const rawTemplate = loadTemplateHtml(templateDir, part);

  // Strip the Chrome "saved from url=..." comment so the original EncKey is never leaked.
  const withoutSavedComment = rawTemplate.replace(
    /<!--\s*saved from url=[\s\S]*?-->\s*/gi,
    "",
  );

  const $ = load(withoutSavedComment);

  // Strip right-click/print blocker scripts so local dev inspection & Ctrl+S work cleanly.
  $("script").each((_, el) => {
    const src = $(el).attr("src") ?? "";
    const text = $(el).text();
    if (
      src.includes("disable_rightclick") ||
      /Block Ctrl\+P|contextmenu/i.test(text)
    ) {
      $(el).remove();
    }
  });

  // Neutralize ASP.NET hidden state blobs (which embed the original student's watermark roll number).
  $("#__VIEWSTATE").attr("value", "");
  $("#__VIEWSTATEGENERATOR").attr("value", "");
  $("#__EVENTVALIDATION").attr("value", "");

  // Update form action URL to point to this mock server's matching part URL.
  const currentPartUrl = `${basePath}/${meta.urlFile}?enckey=${encodeURIComponent(payload.profile.enckey)}`;
  $("#form1").attr("action", currentPartUrl);

  // Rewrite asset paths (./ViewCandResponse*_files/...) to /assets/<part>/...
  const assetPrefixRegex = new RegExp(`^\\.?/?${meta.assetsDir}/`, "i");
  $("img[src], link[href]").each((_, el) => {
    const node = $(el);
    const src = node.attr("src");
    if (src && assetPrefixRegex.test(src)) {
      node.attr("src", src.replace(assetPrefixRegex, `/assets/${part}/`));
    }
    const href = node.attr("href");
    if (href && assetPrefixRegex.test(href)) {
      node.attr("href", href.replace(assetPrefixRegex, `/assets/${part}/`));
    }
  });

  // Replace every watermark div with the randomized candidate roll number.
  $(".watermark-text").text(payload.profile.rollNumber);

  // Rewrite the 6 metadata rows in the candidate details table (leaving <select id="ddltest"> intact).
  const metaTable = $("table")
    .filter((_, t) => {
      const txt = $(t).text();
      return (
        txt.includes("Roll No.") &&
        txt.includes("Candidate Name") &&
        $(t).find("table").length === 0
      );
    })
    .first();

  metaTable.find("> tbody > tr, > tr").each((_, tr) => {
    const cells = $(tr).find("> td");
    if (cells.length < 2) return;
    const label = $(cells[0]).text().replace(/\s+/g, " ").trim().toLowerCase();
    const valCell = $(cells[1]);

    if (label.startsWith("roll no")) {
      valCell.html(`:&nbsp;&nbsp;&nbsp;${payload.profile.rollNumber}`);
    } else if (label.startsWith("candidate name")) {
      const injectedName = options.xssInject
        ? `${payload.profile.candidateName} <script>window.__xss=1</script><img src=x onerror="alert(1)">`
        : payload.profile.candidateName;
      valCell.html(`:&nbsp;&nbsp;&nbsp;${injectedName}`);
    } else if (label.startsWith("test date")) {
      valCell.html(`:&nbsp;&nbsp;&nbsp;${payload.profile.testDate}`);
    } else if (label.startsWith("test time")) {
      valCell.html(`:&nbsp;&nbsp;&nbsp;${payload.profile.testTimeAndShift}`);
    } else if (label.startsWith("centre name")) {
      valCell.html(`:&nbsp;&nbsp;&nbsp;${payload.profile.centreName}`);
    }
  });

  // Rewrite PART-A..PART-D navigation buttons into direct GET links preserving enckey.
  for (const p of SSC_PARTS) {
    const pMeta = SSC_PART_META[p];
    const btn = $(`#P${p}`);
    if (btn.length === 0) continue;
    if (options.dropPartLinks && p !== part) {
      btn.remove();
      continue;
    }
    const targetUrl = `${basePath}/${pMeta.urlFile}?enckey=${encodeURIComponent(payload.profile.enckey)}`;
    const isCurrent = p === part;
    const style = isCurrent
      ? "display:inline-block;color:White;background-color:#0056b3;border:none;font-family:Arial;font-size:12pt;height:35px;line-height:23px;width:230px;border-radius:6px;padding:6px 12px;cursor:default;font-weight:bold;text-align:center;text-decoration:none;opacity:0.75;margin:4px;"
      : "display:inline-block;color:White;background-color:#007BFF;border:none;font-family:Arial;font-size:12pt;height:35px;line-height:23px;width:230px;border-radius:6px;padding:6px 12px;cursor:pointer;font-weight:bold;text-align:center;text-decoration:none;margin:4px;";
    btn.replaceWith(
      `<a id="P${p}" href="${targetUrl}" style="${style}"${isCurrent ? ' aria-current="page"' : ""}>Click Here for ${pMeta.label}</a>`,
    );
  }

  // Rewrite every question table's option indicator colors (green / red / yellow / gray).
  const questionTables = $("table").filter((_, t) => {
    const txt = $(t).text();
    return (
      /Q\.No:/i.test(txt) &&
      $(t).find("> tbody > tr, > tr").length >= 7 &&
      $(t).find("table").length === 0
    );
  });

  questionTables.each((idx, tbl) => {
    const qResult = payload.part.questions[idx];
    if (!qResult) return;

    const rows = $(tbl).find("> tbody > tr, > tr");
    // Neutralize external challenge link URLs so they don't carry the original itemcode/ht/ency.
    $(rows[1])
      .find("a")
      .attr(
        "href",
        `${basePath}/Challenge_Item.aspx?qno=${qResult.questionNo}&enckey=${encodeURIComponent(payload.profile.enckey)}`,
      );

    // Clear all previous option colors on rows 3..6 and apply the deterministic status colors.
    for (let opt = 1; opt <= 4; opt++) {
      const optRow = rows[2 + opt];
      if (!optRow) continue;
      const indicatorTd = $(optRow).find("> td").first();
      indicatorTd.removeAttr("bgcolor");

      if (qResult.status === "RIGHT" && opt === qResult.officialOption) {
        indicatorTd.attr("bgcolor", "green");
      } else if (qResult.status === "BONUS" && opt === qResult.officialOption) {
        indicatorTd.attr("bgcolor", "yellow");
      } else if (qResult.status === "WRONG") {
        if (opt === qResult.chosenOption) {
          indicatorTd.attr("bgcolor", "red");
        } else if (opt === qResult.officialOption) {
          indicatorTd.attr("bgcolor", "yellow");
        }
      } else if (
        qResult.status === "UNATTEMPTED" &&
        opt === qResult.officialOption
      ) {
        indicatorTd.attr("bgcolor", "yellow");
      }
    }

    // Update or toggle row[7] ("Not Answered" / "BONUS" / "DROPPED" banner)
    const statusRow = rows[7];
    if (statusRow) {
      const statusCell = $(statusRow).find("> td").first();
      if (qResult.status === "UNATTEMPTED") {
        statusCell.attr("bgcolor", "gray");
        statusCell.html('<font class="bld">Not Answered</font>');
        $(statusRow).removeAttr("style");
      } else if (qResult.status === "BONUS") {
        statusCell.attr("bgcolor", "orange");
        statusCell.html('<font class="bld">BONUS (Marks to All)</font>');
        $(statusRow).removeAttr("style");
      } else if (qResult.status === "DROPPED") {
        statusCell.attr("bgcolor", "lightgray");
        statusCell.html(
          '<font class="bld">DROPPED (Question Cancelled)</font>',
        );
        $(statusRow).removeAttr("style");
      } else {
        statusCell.removeAttr("bgcolor");
        statusCell.html("");
        $(statusRow).attr("style", "display:none");
      }
    }
  });

  // Update <title> so multiple tabs/parts are easy to distinguish.
  $("title").text(
    `SSC CPO 2026 ${meta.label} — ${payload.profile.rollNumber} (${payload.profile.enckey})`,
  );

  return $.html();
}
